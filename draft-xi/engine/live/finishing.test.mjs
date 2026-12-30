import { fixture, finishStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
function game(seed, ref, fin, x = 36, y = 89, d = 3) {
  const w = finishStart(
    start({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
    x,
    y,
    d,
  );
  w.players[11].a.ref = ref;
  w.owner.a.fin = fin;
  return w;
}
function run(w) {
  while (!w.ended && w.tick < 150) {
    step(w);
    if (['parry', 'keeper'].includes(w.events.at(-1)?.kind)) break;
  }
  return w.events.map((e) => e.kind).join(' ');
}
import test from 'node:test';
import assert from 'node:assert/strict';
import { shotPlan, shotSpread, watchShot, frameHit, rebound, inArea, guard, save } from './finishing.mjs';
import { scan } from './perception.mjs';

test('same physical strike, different reaction time: goal or live rebound', () => {
  const slow = game(1, 45, 85, 34),
    fast = game(1, 95, 85, 34);
  for (let i = 0; i < 38; i++) {
    step(slow);
    step(fast);
    assert.deepEqual(slow.ball, fast.ball);
    assert.equal(slow.players[11].x, fast.players[11].x);
  }
  assert.equal(slow.events[0].react - fast.events[0].react, 6);
  assert.equal(run(slow), 'shot goal');
  assert.equal(run(fast), 'shot parry');
  assert.equal(fast.owner, null);
  assert.ok(fast.ball.vy < 0);
  const before = fast.ball.y;
  step(fast);
  assert.ok(fast.ball.y < before);
  assert.equal(fast.shot, null);
});

test('a screen delays the read without changing keeper attributes', () => {
  const w = game(1, 85, 85, 34),
    p = w.owner;
  const clear = watchShot(w, p);
  Object.assign(w.players[12], { x: 34, y: 95 });
  const blocked = watchShot(w, p);
  assert.ok(blocked.screened && !clear.screened);
  assert.equal(blocked.react - clear.react, 5);
});

test('a confident free striker chips an observed advanced keeper, pressure removes the option', () => {
  const w = game(1, 80, 90, 34, 89, 8);
  const keeper = { ...w.players[11], age: 0 };
  assert.equal(shotPlan(w.owner, [keeper], 90, 0).style, 'chip');
  assert.notEqual(shotPlan(w.owner, [keeper], 90, 0.8).style, 'chip');
  assert.notEqual(shotPlan(w.owner, [{ ...keeper, age: 0.6 }], 90, 0).style, 'chip');
  run(w);
  assert.equal(w.events[0].style, 'chip');
  assert.equal(w.ended, 'goal');
});

test('a stronger one-on-one rating closes the distance only when the attacker is clear', () => {
  const w = game(1, 70, 85, 34),
    k = w.players[11];
  w.tick = 5;
  scan(w, k);
  k.a.one = 40;
  const low = guard(w, k);
  k.a.one = 95;
  const high = guard(w, k);
  assert.ok(high.y < low.y);
  Object.assign(w.players[12], { x: 35, y: 91 });
  scan(w, k);
  assert.ok(guard(w, k).y > high.y);
});

test('rushed and weaker finishes have larger dispersion at the same launch point', () => {
  const p = game(1, 80, 90).owner;
  const a = { x: p.x, y: 105, skill: 90, pressure: 0 };
  const base = shotSpread(p, a);
  assert.ok(shotSpread(p, { ...a, skill: 55 }) > base);
  assert.ok(shotSpread(p, { ...a, pressure: 0.6 }) > base);
  assert.ok(shotSpread({ ...p, vx: 5 }, a) > base);
  assert.ok(shotSpread({ ...p, face: 0 }, a) > base);
});

test('swept posts and crossbars redirect high speed shots at both ends', () => {
  for (const dir of [-1, 1]) {
    const line = dir === 1 ? 105 : 0;
    for (const [x, z, axis] of [
      [30.34, 0.4, 'x'],
      [37.66, 0.4, 'x'],
      [34, 2.33, 'z'],
    ]) {
      const b = { x, y: line + 0.2 * dir, z, vx: 0, vy: 30 * dir, vz: 0 };
      const hit = frameHit({ x, y: line - 0.29 * dir, z }, b);
      assert.equal(hit.axis, axis);
      assert.ok(hit.t > 0 && hit.t < 1);
      rebound(b, hit);
      assert.ok(b.vy * dir < 0 && Math.abs(b.vy) < 30);
    }
    assert.equal(
      frameHit({ x: 34, y: line - 0.29 * dir, z: 0.6 }, { x: 34, y: line + 0.2 * dir, z: 0.6 }),
      undefined,
    );
  }
});

test('handling depends on the contact point and speed', () => {
  const w = game(1, 80, 85),
    p = w.players[11];
  assert.ok(!inArea(p, { x: 34, y: 88.4 }) && !inArea(p, { x: 55, y: 94 }));
  assert.ok(inArea(p, { x: 34, y: 88.5 }));
  Object.assign(w.ball, { x: p.x, y: p.y - 0.2, vy: 12 });
  assert.equal(save(w, p), 'keeper');
  w.ball.vy = 31;
  assert.equal(save(w, p), 'parry');
});

test('a distant shooter needs a recent view and time to lift over an advanced keeper', () => {
  for (const s of [0, 1]) {
    const p = { s, x: 34, y: s ? 24 : 81, a: { str: 80 } };
    const keeper = { x: 34, y: s ? 3 : 102, vx: 0, vy: 0, age: 0, gk: true };
    const plan = (skill, pressure = 0, q = keeper) => shotPlan(p, [q], skill, pressure);
    const high = plan(90);
    assert.equal(high.style, 'dip');
    assert.ok(high.height > plan(75).height && plan(75).height > plan(55).height);
    assert.ok(high.speed < plan(90, 0.5).speed);
    assert.equal(plan(90, 0.5).style, 'placed');
    assert.equal(plan(90, 0, { ...keeper, age: 0.5 }).style, 'placed');
    assert.equal(plan(90, 0, { ...keeper, y: s ? 1 : 104 }).style, 'placed');
  }
});
