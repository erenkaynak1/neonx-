import { decide } from './intent.mjs';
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
import { respond, saveContact, shotPlan, shotSpread, watchShot, frameHit, rebound, inArea, guard, save } from './finishing.mjs';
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
    assert.equal(plan(90, 0, { ...keeper, age: 0.5 }).style, 'driven');
    assert.equal(plan(90, 0, { ...keeper, y: s ? 1 : 104 }).style, 'driven');
  }
});

test('a driven strike trades precision for pace only in an open central lane', () => {
  for (const s of [0, 1]) {
    const p = { s, x: 34, y: s ? 18 : 87, face: s ? -Math.PI / 2 : Math.PI / 2,
      vx: 0, vy: 0, a: { str: 85 } };
    const keeper = { x: 32, y: s ? 2 : 103, vx: 0, vy: 0, age: 0, gk: true };
    const plan = shotPlan(p, [keeper], 90, 0);
    assert.equal(plan.style, 'driven');
    assert.ok(plan.x > 34);
    const placed = shotPlan(p, [keeper], 90, 0.6);
    assert.equal(placed.style, 'placed');
    assert.ok(plan.speed > placed.speed);
    const error = (style, pressure = 0) => shotSpread(p, { ...plan, style, pressure, skill: 90 });
    assert.ok(error('driven') > error('placed'));
    p.x = 45;
    assert.equal(shotPlan(p, [keeper], 90, 0).style, 'placed');
    p.x = 34;
    p.y = s ? 10 : 95;
    assert.ok(error('placed') < error('placed', 0.6));
    assert.equal(shotPlan(p, [keeper], 90, 0).style, 'placed');
  }
});

test('a set keeper steers a hard shot wide, a stretched keeper follows contact', () => {
  for (const s of [0, 1]) for (const side of [-1, 1]) {
    const w = game(1, 80, 85), p = w.teams[s][0];
    const dir = s ? -1 : 1;
    Object.assign(p, { x: 34 + side * 2, y: s ? 102 : 3, vx: 0, vy: 0 });
    const deflect = (gpos, stretch) => {
      p.a.gpos = gpos;
      Object.assign(w.ball, { x: p.x - side * stretch, y: p.y, z: 1, vx: 0, vy: -dir * 32, vz: 0 });
      assert.equal(save(w, p), 'parry');
      assert.ok(w.ball.vy * dir > 0);
      return { x: side * w.ball.vx, y: dir * w.ball.vy };
    };
    const set = deflect(90, 0.25);
    assert.ok(set.x > 0 && set.y < deflect(50, 0.25).y);
    assert.ok(deflect(90, 1.35).x < 0);
  }
});

test('relative impact speed distinguishes cushioning from meeting the same shot head on', () => {
  const w = game(1, 80, 85), p = w.players[11];
  Object.assign(w.ball, { x: p.x, y: p.y, z: 1, vx: 0, vy: 26, vz: 0 });
  p.vy = 3;
  assert.equal(save(w, p), 'keeper');
  p.vy = -3;
  assert.equal(save(w, p), 'parry');
});

test('keeper anticipates a lateral touch only from a recent view of an unmarked attacker', () => {
  const w = game(1, 80, 85, 34), p = w.players[11];
  w.tick = 60;
  w.owner.vx = 5;
  scan(w, p);
  const right = guard(w, p);
  assert.ok(right.x > 34);
  w.owner.vx = -5;
  assert.deepEqual(guard(w, p), right);
  scan(w, p);
  assert.ok(guard(w, p).x < 34);
  w.tick += 30;
  assert.equal(guard(w, p).x, 34);
});


test('an open central striker shoots but the same player out wide feeds the centre', () => {
  function choose(x, ft) {
    const w = game(1, 80, 85, x, 89);
    Object.assign(w.players[8], { x: x - 12, y: 92 });
    w.players[8].a.ft = ft;
    Object.assign(w.players[12], { x: 55, y: 99 });
    w.owner.face = Math.PI / 2;
    scan(w, w.owner);
    return decide(w, w.owner);
  }
  assert.equal(choose(34, 90).kind, 'shot');
  const strong = choose(46, 90);
  const weak = choose(46, 35);
  for (const action of [strong, weak]) {
    assert.equal(action.kind, 'pass');
    assert.equal(action.to, 8);
  }
  assert.ok(strong.speed > weak.speed);
});

test('a keeper can reach up or across but cannot use both full spans together', () => {
  const p = { x: 34, y: 2, prevX: 34, prevY: 2 };
  const w = { tick: 21, shot: { react: 10 } };
  for (const side of [-1, 1]) {
    const hit = (dx, z) => {
      const b = { x: 34 + side * dx, y: 1, z };
      return saveContact(w, p, b, { ...b, y: 3 }) <= 1;
    };
    assert.ok(hit(1.48, 0.8));
    assert.ok(hit(0, 2.15));
    assert.ok(!hit(1.48, 2.15));
    assert.ok(!hit(0, 2.6));
  }
});

test('reflexes and initial momentum affect the push in either direction', () => {
  for (const sign of [-1, 1]) {
    const push = (ref, vx) => {
      const p = { x: 34, y: 2, vx: sign * vx, vy: 0, a: { ref } };
      const w = { players: [p], ball: { x: 34, y: 10, vx: sign * 8, vy: -20 },
        tick: 20, shot: { id: 0, react: 20 } };
      respond(w);
      const initial = p.vx;
      respond(w);
      assert.equal(p.vx, initial);
      return initial * sign;
    };
    assert.ok(push(90, 0) > push(55, 0));
    assert.ok(push(90, 0) > push(90, -3));
  }
});

test('after a long lateral dive the keeper stays low while a set keeper can reach up', () => {
  const p = { x: 34, y: 2, prevX: 34, prevY: 2 };
  const hit = (pushX, z) => {
    const w = { tick: 40, shot: { react: 10, pushX } };
    const b = { x: 34, y: 1, z };
    return saveContact(w, p, b, { ...b, y: 3 }) <= 1;
  };
  assert.ok(hit(34, 2));
  for (const x of [32, 36]) {
    assert.ok(hit(x, 1));
    assert.ok(!hit(x, 2));
  }
});

test('a clean drive from distance uses both strength and shooting skill for height', () => {
  const plan = (str, skill) => shotPlan({ x: 34, y: 81, s: 0, a: { str } }, [], skill, 0);
  assert.equal(plan(90, 90).style, 'driven');
  assert.ok(plan(90, 90).height > plan(70, 90).height);
  assert.ok(plan(90, 90).height > plan(90, 60).height);
});

test('a fresh lateral commitment can reverse placement, but a stale one cannot', () => {
  for (const side of [-1, 1]) {
    const p = { x: 34, y: 93, s: 0, a: { str: 80 } };
    const k = { x: 34 - side * 1.1, y: 102, vx: side * 3, vy: 0, gk: true, age: 0 };
    const aim = (age) => (shotPlan(p, [{ ...k, age }], 90, 0).x - 34) * side;
    assert.ok(aim(0) < 0);
    assert.ok(aim(0.6) > 0);
  }
});

test('an advanced keeper outside the shooting lane or retreating does not invite a chip', () => {
  const w = game(1, 80, 90, 34, 89, 8);
  const keeper = { ...w.players[11], age: 0 };
  for (const change of [{ x: 40 }, { vy: 3 }, { y: 87 }]) {
    assert.notEqual(shotPlan(w.owner, [{ ...keeper, ...change }], 90, 0).style, 'chip');
  }
});

function keeperScene(wide, age = 0, cover = false, dri = 96) {
  const w = game(1, 80, 90, wide ? 41 : 34, wide ? 93 : 90, wide ? 9 : 12);
  const p = w.owner;
  Object.assign(p, { vy: 4, face: Math.PI / 2 });
  Object.assign(p.a, { dri, ft: 94, vis: 92 });
  p.memory[11] = { ...w.players[11], x: p.x, vy: -3, vx: 0, tick: -age };
  if (wide) p.memory[8] = { ...w.players[8], x: 32, y: 92, tick: 0 };
  if (cover) p.memory[12] = { ...w.players[12], x: 36, y: 92, tick: 0 };
  return w;
}

function closingKeeper(...args) {
  const w = keeperScene(...args);
  return decide(w, w.owner);
}

test('rounding a rushing keeper requires a fresh read and close control', () => {
  const a = closingKeeper(false);
  assert.equal(a.kind, 'takeOn');
  assert.equal(a.opponent, 11);
  assert.notEqual(closingKeeper(false, 20).kind, 'takeOn');
  assert.notEqual(closingKeeper(false, 0, false, 60).kind, 'takeOn');
});

test('a drawn keeper invites a square pass unless cover closes the lane', () => {
  const a = closingKeeper(true);
  assert.equal(a.pattern, 'square');
  assert.equal(a.to, 8);
  assert.notEqual(closingKeeper(true, 30).pattern, 'square');
  assert.notEqual(closingKeeper(true, 0, true).pattern, 'square');
});

test('the same square ball can be intercepted or reach the free finisher', () => {
  for (const y of [96, 98]) {
    const w = keeperScene(true);
    Object.assign(w.players[11], { x: w.owner.x, y, vy: -3, vx: 0 });
    Object.assign(w.players[8], { x: 32, y: 92 });
    w.next = 0;
    while (!w.ended && w.tick < 180) step(w);
    assert.equal(w.events[0].pattern, 'square');
    if (y === 96) assert.equal(w.events[1].kind, 'keeper');
    else {
      assert.equal(w.events[1].kind, 'receive');
      assert.equal(w.events[1].player, 8);
      assert.equal(w.events[2].kind, 'shot');
      assert.equal(w.events[2].player, 8);
    }
  }
});

test('committing to a cut around the keeper does not guarantee beating him', () => {
  const w = keeperScene(false);
  Object.assign(w.players[11], { x: w.owner.x, vy: -3, vx: 0 });
  w.next = 0;
  while (!w.ended && w.tick < 100) step(w);
  assert.equal(w.events[0].kind, 'takeOn');
  assert.equal(w.events[1].kind, 'contained');
  assert.equal(w.events[1].opponent, 11);
});

test('a diving keeper keeps body contact but cannot stretch both ways', () => {
  for (const side of [-1, 1]) {
    const p = { x: 34 + side, y: 2, prevX: 34 + side, prevY: 2 };
    const w = { tick: 21, shot: { react: 10, pushX: 34, target: { x: 34 + 3 * side } } };
    const hit = offset => {
      const b = { x: p.x + offset * side, y: 1, z: 0.8 };
      return saveContact(w, p, b, { ...b, y: 3 }) <= 1;
    };
    assert.ok(hit(1.4));
    assert.ok(hit(-0.45));
    assert.ok(!hit(-1.4));
    w.shot.target.x = 34;
    assert.ok(hit(-1.4));
  }
});
