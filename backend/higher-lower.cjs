const {randomUUID}=require('node:crypto');
const {QUESTIONS,valueOf,pairing}=require('./hl-assets/hl-rules.js');
const players=require('./hl-assets/players.json');
const active=require('./hl-assets/meta.json').active_metrics;
const byId=new Map(players.map(p=>[p.id,p]));
const games=new Map(QUESTIONS.filter(q=>active.includes(q.key)).map(q=>[q.id,{
  q,pool:players.filter(p=>valueOf(q,p)!=null&&(!q.positive||valueOf(q,p)>0)).sort((a,b)=>b.r-a.r)
}]));

function step(prev,input,now){
  const start=input.action==='start';
  if(start){
    if(prev && now-prev.at<1000)return;
  }else if(input.action!=='pick'||!prev||prev.done||prev.session!==input.session||
    prev.score!==input.round||now-prev.at<750||now-prev.at>1800000||
    ![prev.stay,prev.chal].includes(input.pick))return;
  const game=games.get(start?input.question:prev.question);
  if(!game)return;
  const {q,pool}=game;
  const state={q,pool,streak:start?0:prev.score,used:new Set(start?[]:prev.used)};
  const {freshPair,pickChallenger,MAX_STAYS}=pairing(state);
  let pair,runs=0;
  if(!start){
    const a=byId.get(prev.stay), b=byId.get(prev.chal);
    if(!a||!b)return;
    const winner=valueOf(q,a)>=valueOf(q,b)?a:b;
    if(input.pick!==winner.id)return {...prev,at:now,done:true,correct:false};
    state.streak++;
    runs=winner===a?prev.runs+1:1;
    const chal=runs<MAX_STAYS && pickChallenger(q,winner);
    if(chal){pair={stay:winner,chal};state.used.add(chal.id)}
  }
  if(!pair){runs=0;pair=freshPair()}
  if(!pair)return start?undefined:{...prev,at:now,score:state.streak,done:true,correct:true};
  return {question:q.id,session:start?randomUUID():prev.session,at:now,score:state.streak,
    used:[...state.used],stay:pair.stay.id,chal:pair.chal.id,runs,done:false,correct:!start};
}

async function turn(db,uid,input,now=Date.now()){
  if(!uid||!input||!['start','pick'].includes(input.action))return null;
  const keys=input.action==='start'?['action','question']:['action','session','round','pick'];
  if(Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)))return null;
  const read=async path=>(await db.ref(path).get()).val();
  const [username,ban,rename,maintenance]=await Promise.all([
    read('social/profiles/'+uid+'/username'),read('moderation/suspensions/'+uid),
    read('moderation/renameRequests/'+uid),read('gameControl/settings/maintenance')
  ]);
  if(!username||maintenance===true||(rename?.active&&rename.oldName===username)||
    (ban&&ban.durationMs!==0&&!(ban.durationMs>0&&ban.at+ban.durationMs<=now)))return null;
  const session=db.ref('social/hlSessions/'+uid);
  // A transaction may start with an empty local cache. Seed it before rejecting stale rounds.
  const snapshot=await session.get();
  if(input.action==='pick'&&!snapshot.exists())return null;
  const tx=await session.transaction(old=>{
    if(!old && input.action==='pick')return null;
    return step(old,input,now);
  });
  const result=tx.snapshot.val();
  if(!tx.committed||!result)return null;
  if(result.done&&result.score>0){
    const date=new Date(now);
    date.setUTCDate(date.getUTCDate()-(date.getUTCDay()||7)+1);
    const week=date.toISOString().slice(0,10);
    const entry={username,best:result.score,at:now,question:result.question,
      questionLabel:games.get(result.question).q.q,verified:true};
    await Promise.all(['allTime','weekly/'+week].map(path=>
      db.ref('social/higherLower/'+path+'/'+uid).transaction(old=>old?.best>=entry.best?undefined:entry)));
  }
  const {used,at,...visible}=result;
  return visible;
}
module.exports={step,turn};
