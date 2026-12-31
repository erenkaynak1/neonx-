import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start } from './play.mjs';
import { touchDirection } from './touch.mjs';
import { challengeRecovery,tackleEdge } from './technique.mjs';
import { trial as receptions } from './contact-report.mjs';
import { trial as challenges } from './body-contact-report.mjs';
const [home,away]=fixture();
test('a technical first touch uses the open side under close, recent pressure',()=>{
  for(const side of [0,1]) {
    const w=start({home,away}),p=w.teams[side][6],dir=side?-1:1;
    Object.assign(p,{x:34,y:50,vx:0,vy:0});
    Object.assign(w.ball,{x:34,y:50});
    const rivals=[{x:34,y:50+dir*1.1,vx:0,vy:0,age:0},{x:33.2,y:50+dir*.4,vx:0,vy:0,age:0}];
    const base=dir*Math.PI/2;
    const a=touchDirection(w,p,rivals,base,1.8,0.95);
    assert.ok(Math.cos(a)>0.5);
    assert.equal(touchDirection(w,p,rivals,base,1.8,0),base);
    assert.equal(touchDirection(w,p,rivals.map(q=>({...q,age:.5})),base,1.8,0.95),base);
    assert.equal(touchDirection(w,p,rivals.map(q=>({...q,y:q.y+dir*10})),base,1.8,0.95),base);
    // Near the boundary a technically possible touch still cannot aim out.
    p.x=w.ball.x=67.75;
    const marker={x:67.1,y:50+dir*.4,vx:0,vy:0,age:0};
    const inward=touchDirection(w,p,[marker],0,1.8,0.95);
    // A reachable safe alternative exists here, so the ball remains in bounds.
    assert.ok(w.ball.x + 1.8 * Math.cos(inward) * 0.22 <= 67.84);
  }
});
test('turning away matters at a stretched tackle but not with the ball already at the feet',()=>{
  const w=start({home,away}),p=w.players[9],q=w.players[14];
  Object.assign(p,{x:35.35,y:50});Object.assign(q,{x:34,y:50,vx:0,vy:0,face:0});
  Object.assign(p.a,{str:75,dri:75,ft:75});Object.assign(q.a,{str:75,tac:75,mar:75});
  const b={x:34.9,y:50,vx:0,vy:0},front=tackleEdge(p,q,b);
  q.face=Math.PI;
  assert.ok(tackleEdge(p,q,b)<front-3);
  b.x=34.5;const back=tackleEdge(p,q,b);q.face=0;
  assert.equal(tackleEdge(p,q,b),back);
  const recover=tac=>challengeRecovery({a:{tac,mar:75}},false);
  assert.ok(recover(60)>recover(90));
  assert.equal(challengeRecovery({a:{tac:75,mar:75}},false),36);
});
test('matched live pressure receptions distinguish first touch from later possession',()=>{
  const low=receptions(55,24),mid=receptions(75,24),high=receptions(95,24);
  assert.ok(low.heavy>mid.heavy&&mid.heavy>high.heavy);
  assert.ok(low.held<mid.held&&mid.held<high.held);
  assert.ok(high.held<high.trials);
});
test('tackle posture and ability change actual outcomes without guaranteeing a win',()=>{
  const weak=challenges(60,false,120),front=challenges(75,false,120),back=challenges(75,true,120),strong=challenges(90,false,120);
  assert.ok(weak.tackle<front.tackle&&front.tackle<strong.tackle);
  assert.ok(back.tackle<front.tackle);
  assert.ok(weak.tackle>0&&strong.evade>0);
  assert.ok(weak.meanRecovery>strong.meanRecovery);
});
