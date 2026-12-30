import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { shape, decide } from './intent.mjs';
import { sprintLane, weightPass } from './transition.mjs';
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
  const winger = team[right ? 10 : 8];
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
  Object.assign(team[right ? 8 : 10], { x: x(65), y: y(29) });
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
