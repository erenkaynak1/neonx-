import test from 'node:test';
import assert from 'node:assert/strict';
import { familiar, fit, installCoordination, pairLink, roleFit, runDelay } from './chemistry.mjs';
import { draftWorld } from './draft.mjs';
import { kickTiming } from './matchup.mjs';
import { applyRuns } from './combinations.mjs';
import { assignMarks } from './movement.mjs';
import { top, accel } from './physics.mjs';
import { fixture } from './squads.mjs';

const [home, away] = fixture();
const pair = { club: 'Club', nation: 'Nation', league: 'League', former: ['Former'] };
test('existing squad links are symmetric, missing fields never invent familiarity', () => {
  assert.equal(pairLink(pair, pair), 1);
  assert.equal(pairLink(pair, { nation: pair.nation }), 0.3);
  assert.equal(pairLink(pair, { club: pair.club, league: pair.league }), 0.5);
  assert.equal(pairLink(pair, { club: 'Former' }), 0.2);
  assert.equal(pairLink({}, {}), 0);
  assert.equal(pairLink(pair, { former: ['Club'] }), pairLink({ former: ['Club'] }, pair));
});
test('existing natural and draft-compatible roles use different adaptation levels', () => {
  assert.equal(roleFit({ positions: ['LB', 'CB'] }, 'CB'), 1);
  assert.equal(roleFit({ positions: ['LB'] }, 'LWB'), 0.85);
  assert.equal(roleFit({ positions: ['ST'] }, 'CB'), 0.45);
  assert.equal(roleFit({}, 'GK'), 0.45);
});
test('live draft preserves every underlying player rating, no speed or strength bonus', () => {
  const allLinked = { ...home, players: Object.fromEntries(Object.entries(home.players).map(([s,p]) => [s, {...p, ...pair}])) };
  const w = draftWorld({home: allLinked, away});
  for (const p of w.teams[0]) {
    assert.deepEqual(p.a, home.players[p.slot].attrs);
    assert.equal(top(p.a), top(home.players[p.slot].attrs));
    assert.equal(accel(p.a), accel(home.players[p.slot].attrs));
    assert.equal(fit(p), 1);
    for (const q of w.teams[0]) assert.equal(familiar(p,q), p === q ? 0 : 1);
    for (const q of w.teams[1]) assert.equal(familiar(p,q), 0);
  }
});
test('familiar moving receiver shortens actual kick preparation only with fresh sight and pressure', () => {
  const w = draftWorld({home,away}), p = w.players[6], q = w.players[7];
  const a = {kind:'pass', to:q.id, x:p.x+8, y:p.y+6, seenAgo:0, pressure:0.85, skill:80, receiverSpeed:4};
  p.links[q.id] = 0;
  const base = kickTiming(p,a).ticks;
  p.links[q.id] = 1;
  assert.equal(kickTiming(p,a).ticks, Math.max(5,base-4));
  for (const change of [{pressure:0}, {seenAgo:0.5}, {receiverSpeed:0}, {cross:true}, {kind:'shot'}]) {
    const option = {...a,...change};
    const linked = kickTiming(p, option);
    p.links[q.id] = 0;
    assert.deepEqual(kickTiming(p,option),linked);
    p.links[q.id] = 1;
  }
  p.links[q.id] = 0; p.fit = .45;
  assert.equal(kickTiming(p,a).ticks,base+4);
});
test('third-man runner moves sooner with familiar pivot but never before legal line', () => {
  const w = draftWorld({home,away}), p = w.players[9], pivot = w.players[7];
  w.side=0; w.tick=8;
  w.link={pivot:pivot.id,start:0,runs:[{id:p.id,point:{x:34,y:p.y+15},job:'thirdMan'}]};
  const targets = () => w.teams[0].map(q => ({x:q.x,y:q.y,job:'support'}));
  p.links[pivot.id]=0;
  let goals=targets(); applyRuns(w,0,goals,p.y+8);
  assert.equal(goals[p.i].job,'support');
  p.links[pivot.id]=1;
  assert.equal(runDelay(p,pivot.id,'thirdMan'),5);
  goals=targets(); applyRuns(w,0,goals,p.y+8);
  assert.equal(goals[p.i].job,'thirdMan');
  assert.equal(goals[p.i].y,p.y+8);
  p.fit=.45;
  goals=targets(); applyRuns(w,0,goals,p.y+8);
  assert.equal(goals[p.i].job,'support');
});
test('out-of-position defender tracks a sensed run less decisively without reducing tackling skill', () => {
  const w = draftWorld({home,away}), p=w.players[2], q=w.players[20];
  w.owner=w.players[19]; w.side=1; w.tick=60;
  Object.assign(p,{x:34,y:22});
  p.memory[q.id]={id:q.id,s:1,x:37,y:20,vx:0,vy:-3,gk:false,running:true,tick:60,a:{pac:80,ft:80}};
  const goals=()=>w.teams[0].map(m=>({x:m.x,y:m.y,job:m===p?'screen':'hold'}));
  const a=assignMarks(w,0,goals())[p.i];
  const tac=p.a.tac;
  p.fit=.45;
  const b=assignMarks(w,0,goals())[p.i];
  assert.equal(a.mark,q.id); assert.equal(b.mark,q.id);
  assert.ok(a.x>b.x); assert.equal(p.a.tac,tac);
});
