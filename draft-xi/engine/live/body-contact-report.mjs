// Paired first tackling attempts with a reachable ball. No forced success.
// Only defender technique and starting body orientation vary.
import { fixture, duelStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
export function tackleTrial(seed,tac,turned) {
  const w=duelStart(start({home,away,seed,tacticHome:planTaktik('dengeli'),tacticAway:planTaktik('dengeli')}));
  const p=w.owner,q=w.players[12];
  const angle=(seed%7-3)*0.13;
  Object.assign(p,{vx:0,vy:1.5});
  Object.assign(p.a,{dri:75,str:75,ft:75});
  Object.assign(q.a,{tac,str:75,mar:75,ft:75});
  Object.assign(q,{x:p.x+Math.sin(angle)*0.85,y:p.y+0.48+Math.cos(angle)*0.85,vx:0,vy:0});
  // Set facing from the final defender position.
  q.face=Math.atan2(w.ball.y-q.y,w.ball.x-q.x)+(turned?Math.PI:0);
  step(w);
  const kind=w.events[0]?.kind??'none';
  return {kind,recovery:kind==='evade'?q.ready-w.tick:null};
}
export function trial(tac,turned,n=240) {
  const out={attempts:0,tackle:0,deflect:0,evade:0,foul:0,none:0,recovery:0};
  for(let seed=1;seed<=n;seed++) {
    const r=tackleTrial(seed,tac,turned);
    out[r.kind]??=0;out[r.kind]++;
    if(r.kind!=='none')out.attempts++;
    if(r.kind==='evade')out.recovery+=r.recovery;
  }
  out.meanRecovery=out.recovery/(out.evade||1);
  delete out.recovery;
  return out;
}
if(process.argv[1]?.endsWith('/body-contact-report.mjs'))for(const tac of [60,75,90])for(const turned of [false,true])console.log(tac,turned?'back':'front',trial(tac,turned));
