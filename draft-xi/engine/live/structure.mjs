// Shape rules are derived from actual role counts and template lines, not
// a formation's win probability. All returned targets still use normal physics.
import { clamp, dist } from './physics.mjs';
import { known } from './perception.mjs';
const depth = (s,y) => s ? 105-y : y;
const isBack = p => ['LB','RB','LWB','RWB'].includes(p.role);
const isWing = p => ['LM','RM','LW','RW'].includes(p.role);
export function structure(w,s) {
  const team=w.teams[s], nominal=Number(w.formations?.[s]?.split('-')[0]??4);
  return { nominal, cbs:team.filter(p=>p.role==='CB'), backs:team.filter(isBack),
    wings:team.filter(isWing), pivots:team.filter(p=>p.role==='DM'), strikers:team.filter(p=>p.role==='ST') };
}
const support = (p,goals) => goals[p.i].job==='support';
function set(p,goals,s,x,d,limit,job='balance',pace=.83) {
  goals[p.i]={x:clamp(x,2,66),y:depth(s,clamp(d,3,limit)),pace,job};
}
function best(list,score) {
  return list.reduce((a,b)=>a==null||score(b)>score(a)+1e-6?b:a,null);
}

// In possession: ensure a double pivot is staggered, create a back-three
// build-up triangle, and supply width when the formation has no wide attacker.
export function buildShape(w,s,goals,limit) {
  if(w.teams[s].length!==11||w.owner?.s!==s)return;
  const st=structure(w,s), d=depth(s,w.ball.y), flank=Math.sign(w.ball.x-34),t=w.tactics[s];
  if(d<27||d>94)return;
  const open=p=>support(p,goals);
  const far=p=>(p.base.x-34)*flank<0;
  const same=p=>(p.base.x-34)*flank>0;
  if(st.pivots.length===2&&d>=36) {
    // Keep one available behind the ball, not both on the same attack line.
    const hold=best(st.pivots.filter(open),p=>-depth(s,p.y)-.14*Math.abs(p.x-34)+(p.goal.job==='balance'?3:0));
    if(hold) set(hold,goals,s,34+(hold.base.x-34)*.58+(w.ball.x-34)*.12,
      Math.min(depth(s,goals[hold.i].y),d-7),limit);
  }
  if(st.cbs.length===3&&d<76) {
    for(const p of st.cbs.filter(open)) {
      const central=Math.abs(p.base.x-34)<5;
      const y=Math.min(d-8,depth(s,goals[p.i].y)-(central?2:0));
      const x=34+(p.base.x-34)*1.17+(w.ball.x-34)*(central?.12:.18);
      set(p,goals,s,x,y,limit,'balance',.78);
    }
  }
  // Five nominal defenders always retain the weak-side wingback until
  // an actual attacking instruction or on-ball opportunity commits him.
  if(st.nominal===5&&flank&&d>=37&&d<88) {
    const hold=st.backs.find(p=>far(p)&&open(p));
    if(hold)set(hold,goals,s,34+(hold.base.x-34)*.72,
      Math.min(depth(s,goals[hold.i].y),d-14),limit);
  }
  // A narrow diamond or Christmas tree needs its fullback for width.
  // A natural winger already provides that option in other formations.
  if(st.wings.length||!flank||Math.abs(w.ball.x-34)<8||d<40||d>86||
      t.direction==='wings'||(flank*(s?-1:1)>0?t.direction==='right':t.direction==='left'))return;
  const back=st.backs.find(p=>same(p)&&open(p));
  const opposite=st.backs.find(p=>far(p)&&open(p));
  if(!back||dist(back,w.ball)>24)return;
  const target={x:34+28*flank,y:depth(s,Math.min(limit,d+(st.nominal===5?5:10)))};
  if(dist(back,target)>25)return;
  const seen=known(w,back,1-s).filter(q=>q.age<.55&&!q.gk);
  if(seen.some(q=>dist(target,q)<3.5))return;
  // Back four retains the far fullback once the other one offers width.
  set(back,goals,s,target.x,depth(s,target.y),limit,'overlap',.94);
  if(opposite)set(opposite,goals,s,34+(opposite.base.x-34)*.63,d-15,limit);
  if(st.pivots.length===1) {
    const hold=st.pivots.find(open);
    if(hold)set(hold,goals,s,34+flank*7,d-10,limit);
  } else if(!st.pivots.length) {
    const hold=best(w.teams[s].filter(p=>p.role==='CM'&&open(p)),p=>-depth(s,p.y));
    if(hold)set(hold,goals,s,34+flank*7,d-10,limit);
  }
}

// If one striker attacks depth, the other may check into an open channel.
// Never remove a second genuine run or a planned combination.
export function pairStrikers(w,s,goals,limit) {
  if(w.teams[s].length!==11||w.owner?.s!==s)return;
  const d=depth(s,w.ball.y), {strikers}=structure(w,s);
  if(strikers.length!==2||d<49||d>86)return;
  const runner=strikers.find(p=>goals[p.i].job==='run');
  const mate=strikers.find(p=>p!==runner&&support(p,goals));
  if(!runner||!mate)return;
  const high=goals[runner.i], highDepth=depth(s,high.y);
  if(highDepth-d<6)return;
  const y=Math.min(limit,Math.max(d+2,highDepth-9),highDepth-4);
  const flank=Math.sign(mate.base.x-34)||-Math.sign(high.x-34)||1;
  const seen=known(w,mate,1-s).filter(q=>q.age<.55&&!q.gk);
  const points=[8,14,20].map(x=>({x:34+flank*x,y:depth(s,y)}))
    .filter(q=>dist(q,high)>=8&&dist(q,mate)<20&&!seen.some(r=>dist(q,r)<3));
  const point=best(points,q=>Math.min(8,...seen.map(r=>dist(q,r)))-.22*dist(q,mate));
  if(point)set(mate,goals,s,point.x,y,limit,'outlet',.89);
}

// A five-back block retains wingbacks on the last line. In a three-back
// shape only the far wingback reduces an aggressive pressing step.
// Outer centre backs cover vacated wide channels leaving the middle CB inside.
export function defensiveAnchor(w,s,p,st,x,y,stepUp,d,base) {
  if(w.teams[s].length!==11||st.cbs.length!==3)return {x,y};
  const flank=Math.sign(w.ball.x-34);
  if(isBack(p)&&stepUp>0) {
    const far=(p.def.x-34)*flank<0;
    const hold=st.nominal===5?.68:far?.42:0;
    y-=hold*stepUp*Math.max(0,d-base-2)*.9;
  }
  if(p.role==='CB'&&Math.abs(w.ball.x-34)>15&&d<42) {
    const central=Math.abs(p.def.x-34)<5;
    if(central)x=clamp(x,29,39);
    else if((p.def.x-34)*flank>0&&st.backs.some(q=>(q.def.x-34)*flank>0&&depth(s,q.y)>d+4)) {
      x+=flank*clamp((Math.abs(w.ball.x-34)-15)*.34,0,4.5);
    }
  }
  return {x,y};
}
