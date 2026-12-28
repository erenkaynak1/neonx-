const {initializeApp}=require('firebase-admin/app');
const {getDatabase}=require('firebase-admin/database');
const {onValueWritten}=require('firebase-functions/v2/database');
const {pair}=require('./match.cjs');
initializeApp();
const instance=process.env.NEON_RTDB_INSTANCE || (process.env.GCLOUD_PROJECT || 'neonxi')+'-default-rtdb';
function matcher(queue){
  return onValueWritten({ref:'/social/'+queue+'/{mode}/{uid}',region:'europe-west1',instance},async event=>{
    if(event.data.after.val()?.status!=='waiting')return;
    const {mode}=event.params;
    const q=event.data.after.ref.parent;
    // Admin transactions may initially receive null from the local cache.
    await q.transaction(current=>current===null?null:pair(current,mode,Date.now()));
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
  await expireReports(getDatabase(),Date.now());
});

const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {turn}=require('./higher-lower.cjs');
exports.higherLowerTurn=onCall({region:'europe-west1',maxInstances:5},async request=>{
  if(!request.auth)throw new HttpsError('unauthenticated','Oturum gerekli.');
  const result=await turn(getDatabase(),request.auth.uid,request.data);
  if(!result)throw new HttpsError('failed-precondition','Seri doğrulanamadı.');
  return result;
});
