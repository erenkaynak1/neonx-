import test from 'node:test';
import assert from 'node:assert/strict';
import { FORMATIONS } from '../formations.mjs';
import { formationSquad } from './formation-report.mjs';
import { start,step } from './play.mjs';
import { draftWorld } from './draft.mjs';
import { shape } from './intent.mjs';
import { buildShape,pairStrikers,structure,defensiveAnchor } from './structure.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { dist } from './physics.mjs';
const create=(f,plan='dengeli')=>start({home:formationSquad(f,0),away:formationSquad(f,1),tacticHome:planTaktik(plan),tacticAway:planTaktik(plan)});
const y=(s,d)=>s?105-d:d;
const x=(s,v)=>s?68-v:v;
const setup=(w,s,d=65,px=52)=>{
  w.side=s;const team=w.teams[s];
  w.owner=team.find(p=>p.role==='CM')??team.find(p=>p.role==='DM');
  Object.assign(w.owner,{x:x(s,px),y:y(s,d)});
  Object.assign(w.ball,{x:w.owner.x,y:w.owner.y,vx:0,vy:0});
  for(const p of team)if(p!==w.owner)Object.assign(p,{x:p.base.x,y:y(s,Math.min(91,d+(p.base.y-54)*.65))});
  for(const p of w.teams[1-s])Object.assign(p,{x:p.def.x,y:y(s,p.gk?99:87)});
  return team;
};
const goals=(team,s)=>team.map(p=>({x:p.base.x,y:y(s,Math.min(89,p.base.y)),job:p.gk?'guard':'support',pace:.72}));

test('all 17 formations keep mirrored left and right slots in both phases and kickoff',()=>{
  assert.equal(Object.keys(FORMATIONS).length,17);
  for(const f of Object.keys(FORMATIONS)) {
    const w=create(f);
    for(const p of w.teams[0]) {
      const q=w.teams[1][p.i];
      assert.ok(Math.abs(p.base.x+q.base.x-68)<1e-8,f);
      assert.ok(Math.abs(p.def.x+q.def.x-68)<1e-8,f);
      assert.equal(p.def.y,q.def.y);
    }
    const kick=draftWorld({home:formationSquad(f,0),away:formationSquad(f,1)});
    const lb=kick.teams[1].find(p=>['LB','LWB'].includes(p.role));
    assert.ok(lb.x>34);
    for(const [plan] of PLANLAR) for(const s of [0,1]) {
      w.tactics=[planTaktik(plan),planTaktik(plan)];
      setup(w,s);
      const attacking=shape(w,s),defending=shape(w,1-s);
      for(const target of [...attacking,...defending])
        assert.ok(Number.isFinite(target.x+target.y)&&target.x>=0&&target.x<=68&&target.y>=0&&target.y<=105,f+' '+plan);
      assert.ok(defending.filter(g=>g.job==='press').length<=1);
      assert.ok(defending.filter(g=>g.job==='cover').length<=1);
    }
  }
});
test('double pivot chooses one supporting anchor, while two strikers can stagger in separate lanes',()=>{
  for(const s of [0,1]) {
    const w=create('4-2-2-2'),team=setup(w,s);
    // Use the AM as carrier to keep both pivots available.
    w.owner=team.find(p=>p.role==='AM');
    const g=goals(team,s);
    buildShape(w,s,g,86);
    const pivots=team.filter(p=>p.role==='DM');
    assert.equal(pivots.filter(p=>g[p.i].job==='balance').length,1);
    const [a,b]=team.filter(p=>p.role==='ST');
    g[a.i]={x:x(s,26),y:y(s,85),job:'run'};
    Object.assign(b,{x:x(s,48),y:y(s,75)});
    pairStrikers(w,s,g,86);
    assert.equal(g[b.i].job,'outlet');
    assert.ok(dist(g[a.i],g[b.i])>=8);
    assert.ok((s?105-g[b.i].y:g[b.i].y)<85);
    g[b.i].job='run'; pairStrikers(w,s,g,86);assert.equal(g[b.i].job,'run');
  }
});
test('narrow formation creates a fullback outlet while the opposite fullback and pivot hold',()=>{
  for(const s of [0,1]) {
    const w=create('4-1-2-1-2'),team=setup(w,s);
    const rb=team.find(p=>p.role==='RB'),lb=team.find(p=>p.role==='LB');
    Object.assign(rb,{x:x(s,58),y:y(s,59)});
    const g=goals(team,s);buildShape(w,s,g,86);
    assert.equal(g[rb.i].job,'overlap');assert.equal(g[lb.i].job,'balance');
    assert.equal(g[team.find(p=>p.role==='DM').i].job,'balance');
    assert.ok((g[rb.i].x-34)*(s?-1:1)>20);
    const q=w.teams[1-s][2];rb.memory[q.id]={...q,x:g[rb.i].x,y:g[rb.i].y,tick:w.tick};
    const closed=goals(team,s);buildShape(w,s,closed,86);assert.notEqual(closed[rb.i].job,'overlap');
  }
});
test('back three keeps a build-up triangle, back five keeps the far wingback lower',()=>{
  for(const s of [0,1]) {
    const a=create('3-4-3'),b=create('5-2-3');
    const ga=goals(setup(a,s),s),gb=goals(setup(b,s),s);
    buildShape(a,s,ga,87);buildShape(b,s,gb,87);
    const cbs=structure(a,s).cbs;
    assert.ok(cbs.every(p=>ga[p.i].job==='balance'));
    assert.ok(Math.abs(ga[cbs[0].i].x-ga[cbs[2].i].x)>28);
    const far=structure(b,s).backs.find(p=>(p.base.x-34)*(s?-1:1)<0);
    assert.equal(gb[far.i].job,'balance');
    const nearA=structure(a,s).backs.find(p=>p.role==='RWB'),nearB=structure(b,s).backs.find(p=>p.role==='RWB');
    const da=defensiveAnchor(a,s,nearA,structure(a,s),50,42,.8,54,30);
    const db=defensiveAnchor(b,s,nearB,structure(b,s),50,42,.8,54,30);
    assert.ok(db.y<da.y);
  }
});
test('shape changes move players through physics and preserve reduced-team vacancy assignments',()=>{
  const w=create('3-5-2');setup(w,0);
  const p=w.teams[0].find(p=>p.role==='LWB'),prev={x:p.x,y:p.y};
  step(w);assert.ok(dist(p,prev)<.3);
  const g=goals(w.teams[0],0);
  w.teams[0].pop();const before=JSON.stringify(g);buildShape(w,0,g,86);assert.equal(JSON.stringify(g),before);
});
