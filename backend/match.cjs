const {randomInt,randomUUID}=require('node:crypto');
const randomGames=['draftxi','xox','twin','en11','fethet','auction'];
const allowed=new Set([...randomGames,'random','reverse','imposter','draft']);
function code(mode){
  if(!['reverse','imposter'].includes(mode)) return String(randomInt(1000,10000));
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({length:mode==='reverse'?6:5},()=>alphabet[randomInt(alphabet.length)]).join('');
}
// Runs inside a server transaction. A cancelled ticket or a competing match
// causes a retry with the current queue, never a blind write of a stale group.
function pair(queue,mode,now){
  if(!allowed.has(mode)||!queue)return;
  const size=mode==='imposter'?3:2;
  const group=Object.entries(queue).filter(([id,t])=>t?.status==='waiting'&&t.uid===id&&
    Number.isFinite(t.seenAt)&&Math.abs(now-t.seenAt)<30000)
    .sort((a,b)=>a[1].joinedAt-b[1].joinedAt).slice(0,size);
  if(group.length!==size)return;
  const gameMode=mode==='random'?randomGames[randomInt(randomGames.length)]:mode;
  const members=group.map(([id])=>id),hostUid=members[0],roomCode=code(gameMode),matchId=randomUUID();
  const next={...queue};
  for(const [id,t] of group) next[id]={...t,status:'matched',matchedAt:now,gameMode,matchId,roomCode,hostUid,
    members,partySize:size,role:id===hostUid?'host':'guest',opponentUid:members.find(x=>x!==id)};
  return next;
}
module.exports={pair};
