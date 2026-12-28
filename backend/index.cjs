const {initializeApp}=require('firebase-admin/app');
const {getDatabase}=require('firebase-admin/database');
const {onValueWritten}=require('firebase-functions/v2/database');
const {pair}=require('./match.cjs');
initializeApp();
const instance=process.env.NEON_RTDB_INSTANCE || (process.env.GCLOUD_PROJECT || 'neonxi')+'-default-rtdb';
function matcher(queue){
  return onValueWritten({ref:'/social/'+queue+'/{mode}/{uid}',region:'europe-west1',instance},async event=>{
    const t=event.data.after.val();
    if(t?.status==='matched'&&t.hostUid===event.params.uid){
      await results.issue(getDatabase(),t.matchId,t.gameMode,t.members,t.matchedAt);
      return;
    }
    if(t?.status==='matched')return;
    const {mode}=event.params;
    const q=event.data.after.ref.parent;
    // Admin transactions may initially receive null from the local cache.
    if(t?.status==='waiting')await q.transaction(current=>current===null?null:pair(current,mode,Date.now()));
    // Publish only a headcount. Never expose player names, IDs, matches or room codes.
    const at=Date.now();
    const snapshot=await q.get();
    const count=Object.values(snapshot.val()||{}).filter(x=>x?.status==='waiting'&&
      Number.isFinite(x.seenAt)&&Math.abs(at-x.seenAt)<30000).length;
    const summary=getDatabase().ref('social/queueCounts/'+queue+'/'+mode);
    await summary.transaction(old=>old?.at>at?undefined:{at,count});
  });
}
exports.matchPlayers=matcher('matchQueues');
exports.matchGroups=matcher('universalQueuesV2');

const functions=require('firebase-functions/v1');
const {cleanup}=require('./cleanup.cjs');
exports.removePlayer=functions.region('europe-west1').runWith({failurePolicy:true,timeoutSeconds:540})
  .auth.user().onDelete(user=>cleanup(getDatabase(),user.uid));

const {onSchedule}=require('firebase-functions/v2/scheduler');
const {expireReports}=require('./cleanup.cjs');
exports.expireReports=onSchedule({schedule:'every 60 minutes',region:'europe-west1'},async()=>{
  const db=getDatabase();
  await expireReports(db,Date.now());
  const tickets=db.ref('scoreTickets');
  const old=await tickets.orderByChild('expires').endAt(Date.now()-results.TTL).limitToFirst(500).get();
  if(old.exists())await tickets.update(Object.fromEntries(Object.keys(old.val()).map(id=>[id,null])));
});

const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {turn}=require('./higher-lower.cjs');
exports.higherLowerTurn=onCall({region:'europe-west1',maxInstances:5},async request=>{
  if(!request.auth)throw new HttpsError('unauthenticated','Oturum gerekli.');
  const result=await turn(getDatabase(),request.auth.uid,request.data);
  if(!result)throw new HttpsError('failed-precondition','Seri doğrulanamadı.');
  return result;
});

const {onValueCreated}=require('firebase-functions/v2/database');
const results=require('./results.cjs');
exports.partyTicket=onValueWritten({ref:'/social/parties/{party}/launch',region:'europe-west1',instance},async event=>{
  const launch=event.data.after.val();
  if(!launch||launch.tournament||!launch.roles||!launch.nonce)return;
  const party=event.params.party;
  if(!['p_','pb_'].some(prefix=>launch.matchId===prefix+party+'_'+launch.nonce))return;
  const members=Object.keys(launch.roles);
  if(launch.mode==='xox')members.sort((a,b)=>Number(launch.roles[b]==='host')-Number(launch.roles[a]==='host'));
  const group=(await event.data.after.ref.parent.get()).val();
  if(!group||group.launch?.matchId!==launch.matchId||!members.every(uid=>group.members?.[uid]))return;
  await results.issue(getDatabase(),launch.matchId,launch.mode,members,Date.parse(event.time));
});
exports.submitMatchResult=onCall({region:'europe-west1',maxInstances:5},async request=>{
  if(!request.auth)throw new HttpsError('unauthenticated','Oturum gerekli.');
  const response=await results.submit(getDatabase(),request.auth.uid,request.data);
  if(!response)throw new HttpsError('failed-precondition','Sonuç doğrulanamadı.');
  return response;
});
exports.applyMatchResult=onValueCreated({
  ref:'/scoreTickets/{match}/rounds/{round}/final',region:'europe-west1',instance,retry:true
},event=>results.settle(getDatabase(),event.params.match,event.params.round));

// The Worker sends only an App Check token. Firebase verifies the signature and project.
exports.verifyJudgeApp=onCall({region:'europe-west1',maxInstances:3,enforceAppCheck:true},request=>{
  if(!request.app?.appId||request.app.appId!==process.env.NEON_WEB_APP_ID)
    throw new HttpsError('permission-denied','Uygulama doğrulanamadı.');
  return {allowed:true};
});

exports.xoxTurn=onCall({region:'europe-west1',memory:'512MiB',maxInstances:5},async request=>{
  if(!request.auth)throw new HttpsError('unauthenticated','Oturum gerekli.');
  const result=await require('./xox.cjs').turn(getDatabase(),request.auth.uid,request.data);
  if(!result)throw new HttpsError('failed-precondition','Tahta veya hamle geçersiz.');
  return result;
});
