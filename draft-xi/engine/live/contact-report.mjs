// Paired pressure receptions: same ball, opponents, geometry, seed and
// tactics; only the intended receiver's FT rating changes. No added data.
import { fixture, comboStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
export function reception(seed, rating, side=0) {
  const w = comboStart(start({home, away, seed, tacticHome:planTaktik('dengeli'),tacticAway:planTaktik('dengeli')}),false);
  const p = w.teams[0][6], q = w.teams[1][6];
  // A midfield pass from behind. An approaching rival can challenge after contact.
  Object.assign(p,{x:34,y:60,vx:0,vy:0,face:Math.PI/2});
  Object.assign(q,{x:34+((seed*137)%17-8)*0.12,y:61.4+((seed*53)%13)*0.10,vx:0,vy:-1.5});
  p.a.ft=rating;
  const speed=11+((seed*61)%17)*0.45;
  Object.assign(w.ball,{x:p.x,y:p.y-2.4,vx:0,vy:speed,z:0,vz:0});
  w.owner=null;w.receiver=p;w.previous=w.lastTouch=w.players[7];
  w.groundPassAt=0;w.tick=20;
  // Mirror both teams and ball, then use the away-side counterpart if desired.
  if(side) {
    for(const a of w.players){a.y=105-a.y;a.x=68-a.x;a.vy=-a.vy;a.vx=-a.vx;a.face+=Math.PI;a.base.x=68-a.base.x;a.def.x=68-a.def.x;a.s=1-a.s;}
    w.teams.reverse(); w.formations.reverse(); w.active=w.teams.flat();
    w.ball.x=68-w.ball.x;w.ball.y=105-w.ball.y;w.ball.vx=-w.ball.vx;w.ball.vy=-w.ball.vy;
    w.side=1;
  }
  const max=w.tick+90;
  while(w.tick<max&&!w.ended&&!w.restart&&!w.events.length)step(w);
  const contact=w.events[0];
  if(contact?.kind==='receive'&&contact.player===p.id) {
    const until=w.tick+22;
    while(w.tick<until&&!w.ended&&!w.restart)step(w);
  }
  return {contact:contact?.player===p.id?contact.kind:'other',held:w.owner===p};
}
export function trial(rating,n=96) {
  const totals={trials:0,receive:0,heavy:0,other:0,held:0};
  for(let seed=1;seed<=n;seed++)for(const side of [0,1]) {
    const r=reception(seed,rating,side);
    totals.trials++;totals[r.contact]??=0;totals[r.contact]++;
    if(r.contact==='receive'&&r.held)totals.held++;
  }
  return totals;
}
if(process.argv[1]?.endsWith('/contact-report.mjs')) {
  for(const score of [55,75,95])console.log(score,trial(score));
}
