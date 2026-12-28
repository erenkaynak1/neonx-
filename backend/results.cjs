// A match ticket is issued by the matcher or a party launch trigger, never by the result submitter.
// Agreement prevents a single participant from declaring a win. It cannot detect colluding players.
const TTL=6*60*60*1000;
const modes=new Set(['xox','twin','imposter','draftxi','auction','en11','fethet','reverse']);
const outcomes=new Set(['wins','losses','draws']);
const safe=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s)&&!Object.hasOwn(Object.prototype,s);
async function issue(db,id,mode,members,at){
  if(!safe(id)||!modes.has(mode)||!Array.isArray(members)||!members.every(safe)||
    new Set(members).size!==members.length||!Number.isFinite(at))return false;
  const n=members.length;
  if(mode==='imposter'?n<3||n>12:mode==='fethet'?n<2||n>4:n!==2)return false;
  const ticket=db.ref('scoreTickets/'+id);
  return (await ticket.transaction(old=>old?undefined:{mode,members,at,expires:at+TTL})).committed;
}
function agree(ticket,votes){
  const results=ticket.members.map(uid=>votes[uid]);
  if(!results.every(x=>outcomes.has(x)))return false;
  const wins=results.filter(x=>x==='wins').length,losses=results.filter(x=>x==='losses').length;
  if(ticket.mode==='imposter')return Math.min(wins,losses)===1&&wins+losses===results.length;
  return (!wins&&!losses)||(wins===1&&losses===results.length-1);
}
function vote(t,uid,round,result,now){
  if(!t||t.mode==='xox'||now>=t.expires||now<t.at||!t.members.includes(uid)||!outcomes.has(result))return;
  if(round==='forfeit'&&(t.members.length!==2||result==='draws'))return;
  if(round!=='main'&&round!=='forfeit'&&!['xox','twin','imposter'].includes(t.mode))return;
  const rounds=t.rounds||{},entry=rounds[round]||{},votes=entry.votes||{};
  if(votes[uid]||entry.final||t.closed||Object.keys(rounds).length>=100&&!rounds[round])return;
  const next={...votes,[uid]:result};
  const final=agree(t,next);
  if(final&&Object.entries(rounds).some(([k,r])=>k!==round&&r.final&&
    (now-r.final<3000||round==='forfeit'||k==='forfeit')))return;
  return {...t,closed:final&&round==='forfeit',rounds:{...rounds,[round]:{
    votes:next,...(final?{final:now}:{})
  }}};
}
function monday(at){
  const date=new Date(at);
  date.setUTCDate(date.getUTCDate()-(date.getUTCDay()||7)+1);
  return date.toISOString().slice(0,10);
}
async function applyResult(db,id,round,entry,ticket,uid,now){
  const social=db.ref('social'), result=entry.votes[uid], at=entry.final;
  const name=(await social.child('profiles/'+uid+'/username').get()).val();
  if(!name)return;
  const key=id+':'+round,week=monday(at);
  async function increment(path,board){
    const tx=await social.child(path).transaction(cur=>{
      const value={wins:0,losses:0,draws:0,games:0,...cur};
      if(value.applied?.[key])return;
      const applied=Object.fromEntries(Object.entries(value.applied||{}).filter(([,end])=>end>now));
      applied[key]=ticket.expires+TTL;
      return {...value,[result]:value[result]+1,games:value.games+1,updatedAt:at,applied};
    });
    if(board){
      const {wins,losses,draws,games}=tx.snapshot.val();
      await social.child(board).transaction(old=>{
        if(old?.games>games)return;
        return {...old,username:name,wins,losses,draws,games,winRate:Math.round(100*wins/games),updatedAt:at};
      });
    }
  }
  await Promise.all([
    increment('stats/'+uid,'leaderboards/allTime/'+uid),
    increment('weeklyStats/'+week+'/'+uid,'leaderboards/weekly/'+week+'/'+uid),
    social.child('resultReceipts/'+uid+'/'+key).set({at,mode:ticket.mode,result}),
    ...(ticket.members.length===2?[increment('headToHead/'+uid+'/'+ticket.members.find(x=>x!==uid))]:[])
  ]);
}
async function settle(db,id,round,now=Date.now()){
  const ticket=(await db.ref('scoreTickets/'+id).get()).val();
  const entry=ticket?.rounds?.[round];
  if(!entry?.final||now>=ticket.expires+TTL||!agree(ticket,entry.votes))return;
  await Promise.all(ticket.members.map(uid=>applyResult(db,id,round,entry,ticket,uid,now)));
}
async function submit(db,uid,data,now=Date.now()){
  if(!safe(uid)||typeof data?.matchId!=='string'||data.matchId.length>180||!outcomes.has(data.result))return null;
  const [id,round='main',...rest]=data.matchId.split(':');
  if(rest.length||!safe(id)||!safe(round))return null;
  const ref=db.ref('scoreTickets/'+id);
  const snap=await ref.get();
  if(snap.val()?.mode==='xox'||!snap.val()?.members?.includes(uid))return null;
  const read=async path=>(await db.ref(path).get()).val();
  const [ban,maintenance,name,rename]=await Promise.all([read('moderation/suspensions/'+uid),
    read('gameControl/settings/maintenance'),read('social/profiles/'+uid+'/username'),read('moderation/renameRequests/'+uid)]);
  if(!name||maintenance===true||rename?.active&&rename.oldName===name||
    ban&&ban.durationMs!==0&&!(ban.durationMs>0&&ban.at+ban.durationMs<=now))return null;
  const tx=await ref.transaction(t=>t?vote(t,uid,round,data.result,now):null);
  const entry=tx.snapshot.val()?.rounds?.[round];
  if(entry?.votes?.[uid]!==data.result)return null;
  return {status:entry.final?'confirmed':'pending'};
}
module.exports={issue,submit,settle,TTL};
