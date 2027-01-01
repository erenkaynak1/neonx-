import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { shape, decide } from './intent.mjs';
import { sprintLane, weightPass, usefulProgress } from './transition.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

const [home, away] = fixture();
const runner = (x, y, pac = 85) => ({ x, y, vx: 0, vy: 0, s: 0, a: { pac, vis: 85, dri: 84 }, age: 0 });

test('A switch stretches pressing support but the back line stays between ball and goal', () => {
  const w = start({ home, away, tacticAway: planTaktik('dengeli') });
  w.ball.x = w.owner.x = 16;
  w.ball.y = w.owner.y = 32;
  const mid = shape(w, 1);
  w.tactics[1].press = 'high';
  const high = shape(w, 1);
  const support = w.teams[1].find(
    (p) =>
      p.role !== 'CB' &&
      mid[p.i].job === 'screen' &&
      high[p.i].job === 'screen' &&
      high[p.i].x > 16 &&
      !high[p.i].mark,
  );
  assert.ok(support);
  const i = support.i;
  assert.ok(high[i].x < mid[i].x && high[i].y < mid[i].y);
  assert.ok(w.teams[1].filter((p) => p.role === 'CB').some((p) => high[p.i].y > high[i].y));
});

test('Pace matters in an open lane but cannot run through a nearby defender', () => {
  const slow = runner(34, 48, 60),
    fast = runner(34, 48, 93);
  const rival = runner(43, 52, 68);
  assert.ok(sprintLane(fast, [rival]) > sprintLane(slow, [rival]));
  assert.equal(sprintLane(fast, [rival, runner(34, 51)]), 0);
  assert.equal(sprintLane(fast, [{ ...rival, age: 1 }]), 0);
});

test('A skilled passer weights the ball for the run and does not slow it into a marker', () => {
  const p = runner(34, 36),
    q = runner(34, 46),
    target = { x: 34, y: 55 };
  const speed = 20;
  const pass = (skill, rivals = []) => weightPass(p, q, target, rivals, speed, skill);
  assert.ok(pass(90) < pass(60));
  assert.equal(pass(90, [runner(33, 55)]), speed);
  q.age = 1.1;
  assert.equal(pass(90), speed);
});

test('A counter outlet stays up when the ball is on the other flank', () => {
  const w = start({ home, away, tacticAway: planTaktik('dengeli') });
  w.ball.x = w.owner.x = 6;
  w.ball.y = w.owner.y = 86;
  const settled = shape(w, 1);
  w.tactics[1].onWin = 'counter';
  const counter = shape(w, 1);
  assert.ok(w.teams[1].some((p) => p.base.y > 74 && settled[p.i].y - counter[p.i].y > 8));
});

test('The same counter instruction cannot leave the pressing front high after the press breaks', () => {
  const t = planTaktik('kontra');
  const w = start({ home, away, tacticAway: t });
  w.ball.x = w.owner.x = 6;
  w.ball.y = w.owner.y = 86;
  const block = shape(w, 1);
  w.tactics[1].press = 'high';
  const press = shape(w, 1);
  assert.ok(w.teams[1].some((p) => p.base.y > 74 && press[p.i].y - block[p.i].y > 8));
});

test('The same pass is released earlier under pressure only after a good read', () => {
  function strike(skill, distance) {
    const w = start({ home, away, seed: 11, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('pres') });
    const p = w.owner;
    p.a.sp = p.a.lp = skill;
    Object.assign(w.players[18], { x: p.x + 1, y: p.y + distance });
    w.next = 1;
    while (w.tick < 50 && !w.events.length) step(w);
    const e = w.events[0];
    assert.equal(e.kind, 'pass');
    return e;
  }
  const low = strike(65, 2.2), high = strike(90, 2.2);
  assert.equal(low.to, high.to);
  assert.equal(low.pressure, high.pressure);
  assert.ok(high.tick < low.tick);
  assert.ok(Math.abs(high.error) < Math.abs(low.error));
  assert.equal(strike(65, 12).tick, strike(90, 12).tick);
});

function breakShape({ age = 0, blocked = false, side = 0, wide = false, right = false, outside = false, cover = true } = {}) {
  const w = start({ home, away });
  const team = w.teams[side];
  const other = w.teams[1 - side];
  if (wide) w.tactics[side] = planTaktik('kanat');
  const wingIndex = right !== Boolean(side) ? 10 : 8;
  const winger = team[wingIndex];
  const x = (v) => right ? 68 - v : v;
  const y = (d) => side ? 105 - d : d;
  w.side = side;
  w.owner = team[5];
  if (!cover) for (const p of team) if (!p.gk) p.y = y(50);
  Object.assign(w.ball, { x: 34, y: y(50) });
  Object.assign(w.owner, { x: 34, y: y(50) });
  for (const p of other) Object.assign(p, { x: 34, y: y(p.gk ? 99 : 66) });
  Object.assign(team[9], { x: 34, y: y(64) });
  Object.assign(winger, { x: x(wide ? 15 : 18), y: y(wide ? 63 : 55) });
  Object.assign(team[wingIndex === 8 ? 10 : 8], { x: x(65), y: y(29) });
  winger.a.pac = 92;
  const remember = (p, r, x, d, ticks) => {
    p.memory[r.id] = { ...runner(x, y(d)), s: 1 - side, id: r.id, tick: w.tick - ticks };
  };
  remember(w.owner, other[7], 35, 46, age);
  remember(winger, other[3], blocked ? x(18) : 34, 63.5, 0);
  if (blocked) remember(winger, other[2], x(26), 63.5, 0);
  if (outside) {
    remember(winger, other[4], x(7), 63.5, 0);
    remember(winger, other[5], x(14), 63.5, 0);
  }
  return shape(w, side).filter((g) => g.job === 'run');
}

test('a beaten presser opens a second onside run only when a channel is free', () => {
  for (const side of [0, 1]) {
    const runs = breakShape({ side });
    assert.equal(runs.length, 2);
    assert.ok(Math.abs(runs[0].x - runs[1].x) >= 12);
    assert.ok(runs.every((g) => (side ? 105 - g.y : g.y) < 66));
    assert.equal(breakShape({ side, blocked: true }).length, 1);
    assert.equal(breakShape({ side, age: 50 }).length, 1);
  }
});

test('a free striker closes in, but shoots when the keeper rushes or a marker closes', () => {
  const w = start({ home, away });
  const p = w.owner = w.players[9];
  Object.assign(p, { x: 34, y: 86, vy: 5 });
  Object.assign(w.ball, { x: 34, y: 86.5 });
  const keeper = { ...runner(34, 103), gk: true, tick: 0, id: 11, s: 1 };
  p.memory[11] = keeper;
  assert.equal(decide(w, p).kind, 'carry');
  keeper.y = 97;
  assert.equal(decide(w, p).kind, 'shot');
  keeper.y = 103;
  p.memory[12] = { ...runner(37, 87), tick: 0, id: 12, s: 1 };
  assert.equal(decide(w, p).kind, 'shot');
  p.memory = [];
  assert.equal(decide(w, p).kind, 'shot');
  p.memory[11] = keeper;
  p.y = 90;
  assert.equal(decide(w, p).kind, 'shot');
});

test('wide second runs stretch either flank and respect a closed channel', () => {
  for (const side of [0, 1]) for (const right of [false, true]) {
    const opts = { side, right, wide: true, blocked: true };
    const runs = breakShape(opts);
    assert.equal(runs.length, 2);
    assert.ok(runs.some((g) => right ? g.x >= 54 : g.x <= 14));
    assert.equal(breakShape({ ...opts, outside: true }).length, 1);
    assert.equal(breakShape({ ...opts, cover: false }).length, 1);
    const inside = breakShape({ ...opts, outside: true, blocked: false });
    assert.equal(inside.length, 2);
    assert.ok(inside.every((g) => Math.abs(g.x - 34) <= 16));
  }
});

test('midfielders support the projected reception before a press-breaking pass arrives', () => {
  for (const s of [0, 1]) {
    const w = start({ home, away });
    const y = (d) => s ? 105 - d : d;
    w.side = s;
    w.tactics[s] = planTaktik('kontra');
    w.tick = 90;
    w.owner = null;
    w.groundPassAt = 72;
    const team = w.teams[s], opponents = w.teams[1 - s];
    w.receiver = team[9];
    Object.assign(w.ball, { x: 34, y: y(46), vx: 0, vy: s ? -14 : 14 });
    Object.assign(w.receiver, { x: 34, y: y(58) });
    for (const p of opponents) p.y = y(p.gk ? 100 : 76);
    for (const i of [5, 6, 7]) Object.assign(team[i], { x: 22 + 12 * (i - 5), y: y(49) });
    const marker = opponents[6];
    const sight = { ...runner(36, y(42)), s: 1 - s, id: marker.id, tick: w.tick };
    w.receiver.memory[marker.id] = sight;
    const goals = shape(w, s);
    const meet = goals[9];
    assert.equal(meet.job, 'race');
    const support = goals.filter((g) => g.job === 'outlet');
    assert.equal(support.length, 1);
    assert.ok(support.some((g) => y(g.y) > y(meet.y)));
    assert.notEqual(goals[5].job, 'outlet');
    w.tactics[s] = planTaktik('dengeli');
    assert.ok(!shape(w, s).some((g) => g.job === 'outlet'));
    w.tactics[s] = planTaktik('kontra');
    sight.tick -= 40;
    const stale = shape(w, s);
    assert.deepEqual(stale[9], meet);
    assert.ok(!stale.some((g) => g.job === 'outlet'));
    sight.tick = w.tick;
    for (const p of opponents) if (!p.gk) p.y = y(91);
    assert.ok(!shape(w, s).some((g) => g.job === 'outlet'));
    for (const p of opponents) if (!p.gk) p.y = y(76);
    w.ball.vy *= -1;
    assert.ok(!shape(w, s).some((g) => g.job === 'outlet'));
  }
});

function chance(s, keeperY, age = 0) {
  const w = start({ home, away, tacticHome: planTaktik('kontra'), tacticAway: planTaktik('kontra') });
  const p = w.owner = w.teams[s][7];
  const y = (d) => s ? 105 - d : d;
  Object.assign(p, { x: 30, y: y(68), memory: [] });
  Object.assign(w.ball, { x: p.x, y: p.y });
  const q = w.teams[s][9];
  p.memory[q.id] = {
    ...runner(34, y(83)), id: q.id, s, running: true, vy: s ? -4 : 4,
    tick: -age, a: { pac: 85, ft: 85 },
  };
  const k = w.teams[1 - s][0];
  p.memory[k.id] = { ...runner(34, y(keeperY)), id: k.id, s: 1 - s, gk: true, tick: 0 };
  return decide(w, p);
}

test('a keeper coming out shortens the through ball until the lane closes', () => {
  for (const s of [0, 1]) {
    const deep = chance(s, 103);
    const closer = chance(s, 98);
    for (const pass of [deep, closer]) {
      assert.equal(pass.kind, 'pass');
      assert.ok(pass.through);
      assert.ok(pass.space.window > 0 && pass.space.gap > 0);
      assert.equal(pass.space.risk, 0);
    }
    assert.ok(Math.abs(closer.runLead) < Math.abs(deep.runLead));
    assert.equal(chance(s, 98, 30).kind, 'carry');
    assert.equal(chance(s, 95).kind, 'carry');
  }
});

test('a long forward pass keeps its value when both the route and the reception are safe', () => {
  const clear = { ready: 1.5, flight: 1.8, gap: 0.3, window: 0.45 };
  const late = { ...clear, ready: 2.6 };
  const blocked = { ...clear, gap: -0.5 };
  assert.equal(usefulProgress(32, 36, clear, 1), 32);
  assert.ok(usefulProgress(32, 36, late, 1) < usefulProgress(32, 36, late, 0.5));
  assert.ok(usefulProgress(32, 36, blocked, 1) < 32);
  assert.equal(usefulProgress(15, 18, blocked, 1), 15);
  assert.equal(usefulProgress(-5, 36, late, 1), -5);
  assert.equal(usefulProgress(3, 40, late, 1), 0);
});

import { diagonalExit } from './transition.mjs';
test('after breaking pressure a runner reads lateral cover, speed and a second marker', () => {
  for (const s of [0,1]) for (const sign of [-1,1]) {
    const dir=s?-1:1;
    const p={...runner(30,50,95),s,vy:dir*6};
    const chase={...runner(30,50-dir*4,70),vy:dir*4};
    const cover={...runner(30,50+dir*8,70),vx:sign*5};
    const fast=diagonalExit(p,[chase,cover]);
    assert.equal(fast.x,30-sign*6);
    assert.equal(fast.y,50+dir*8);
    assert.ok(fast.pace>diagonalExit({...p,a:{...p.a,pac:60}},[chase,cover]).pace);
    assert.equal(diagonalExit(p,[chase,cover,runner(fast.x,fast.y)]),null);
    assert.equal(diagonalExit(p,[chase,{...cover,age:.6}]),null);
    assert.equal(diagonalExit(p,[cover]),null);
  }
});

test('the live carrier steers into the observed escape route without moving instantly',()=>{
  for(const s of [0,1]){
    const w=start({home,away});
    const dir=s?-1:1;
    w.side=s;
    const p=w.owner=w.teams[s][6];
    Object.assign(p,{x:30,y:50,vx:0,vy:dir*6});
    Object.assign(p.a,{pac:95,dri:90});
    Object.assign(w.ball,{x:30,y:50});
    for(const r of w.teams[1-s]) r.y=50+dir*(r.gk?45:12);
    const remember=(i,x,d,vx,vy)=>{
      const r=w.teams[1-s][i];
      p.memory[r.id]={...runner(x,50+dir*d,70),id:r.id,s:1-s,tick:0,vx,vy:vy*dir};
    };
    remember(6,30,-4,0,4);
    remember(3,30,8,-5,0);
    const open=shape(w,s)[p.i];
    assert.equal(open.x,36);
    assert.equal(p.x,30);
    remember(4,36,8,0,0);
    const guarded=shape(w,s)[p.i];
    assert.ok(guarded.pace<open.pace);
    assert.ok(guarded.x<open.x);
  }
});

function timedRun(s, blocked = false, wait = 20) {
  const w = start({ home, away, tacticHome: planTaktik('kontra'), tacticAway: planTaktik('kontra') });
  const p = w.teams[s][7], q = w.teams[s][9];
  const y = d => s ? 105 - d : d;
  const tick = 25 - p.id % 5;
  Object.assign(w, { tick, owner: p, side: s, next: tick + wait, carrySince: 1 });
  for (const r of w.players) Object.assign(r, { x: 6 + r.i * 5, y: y(20), memory: [] });
  Object.assign(p, { x: 34, y: y(49), face: s ? -Math.PI / 2 : Math.PI / 2 });
  Object.assign(w.ball, { x: p.x, y: p.y });
  Object.assign(q, { x: 34, y: y(64), vy: s ? -5 : 5, goal: { x: 34, y: y(68), job: 'run', pace: 1 } });
  for (const i of [2, 3]) Object.assign(w.teams[1-s][i], { x: i === 2 ? 18 : 50, y: y(65.6) });
  if (blocked) Object.assign(w.teams[1-s][5], { x: 34, y: y(56) });
  step(w);
  return w;
}

test('a fresh run interrupts a carry only if waiting would miss a clear onside release', () => {
  for (const s of [0, 1]) {
    const w = timedRun(s);
    const a = w.action;
    assert.ok(a.through && a.at > w.tick && a.at - w.tick < a.lineTicks);
    assert.equal(a.to, w.teams[s][9].id);
    while (w.tick < a.at) step(w);
    assert.equal(w.events.at(-1).kind, 'pass');
    assert.ok(!w.offside.includes(w.teams[s][9]));
    assert.equal(timedRun(s, true).action, null);
    assert.equal(timedRun(s, false, 3).action, null);
  }
});
