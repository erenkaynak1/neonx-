import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, aerialStart } from './squads.mjs';
import { start, step, play } from './play.mjs';
import { aerialPressure, redirect, aerialRuns, headContact, readCross, jumpHeight } from './aerial.mjs';
import { separate } from './physics.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

const [home, away] = fixture();
const setup = (x, seed = 19) =>
  aerialStart(
    start({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
    x,
  );
test('same cross, centre back position changes the first touch and direction', () => {
  const a = setup(41),
    b = setup(36);
  while (a.tick < 130 && a.events.length < 2 && b.events.length < 2) {
    assert.deepEqual(a.ball, b.ball);
    step(a);
    step(b);
  }
  for (const w of [a, b]) {
    while (w.tick < 130 && w.events.length < 2) step(w);
    assert.ok(w.events[1].height > 1.5);
    assert.equal(w.owner, null);
    assert.equal(w.crossRuns, null);
    assert.equal(w.receiver, null);
    assert.ok(jumpHeight(w.previous, w.tick) > 0.2);
  }
  assert.equal(a.events[1].kind, 'header');
  assert.equal(a.previous.id, 9);
  assert.equal(a.shot.id, 11);
  assert.equal(b.events[1].kind, 'clearance');
  assert.equal(b.previous.id, 14);
  assert.equal(b.side, 1);
  assert.ok(a.ball.vy > 0 && b.ball.vy < 0);
  assert.equal(play(a, 2).ended, 'goal');
  assert.equal(play(b, 1).players[14].jump, null);
});
test('keeper can save a header and hold it after landing', () => {
  const w = play(setup(41, 10), 3.2);
  assert.deepEqual(
    w.events.map((e) => e.kind),
    ['pass', 'header', 'keeper'],
  );
  assert.equal(w.owner.id, 11);
  assert.ok(w.held);
});
test('no aerial run for offside players or low deliveries', () => {
  const w = setup(36);
  step(w);
  assert.ok(w.crossRuns.some((r) => r.id === 9));
  w.offside = [w.players[9]];
  assert.ok(!readCross(w).some((r) => r.id === 9));
  w.ball.vz = 1;
  assert.equal(readCross(w), null);
});
test('swept head contact requires jump timing and matching height', () => {
  const w = setup(36),
    p = w.players[9];
  w.tick = 20;
  w.crossRuns = [{ id: 9 }];
  p.prevX = p.x;
  p.prevY = p.y;
  const old = { x: p.x - 1, y: p.y, z: 2 };
  Object.assign(w.ball, { ...old, x: p.x + 1 });
  assert.equal(headContact(w, p, old), Infinity);
  p.jump = { start: 1, rise: 0.31 };
  assert.ok(headContact(w, p, old) < 0.5);
  old.z = w.ball.z = 3;
  assert.equal(headContact(w, p, old), Infinity);
});
test('stronger player concedes less ground only during the contest', () => {
  const w = setup(36),
    a = w.players[9],
    b = w.players[14];
  a.a.str = 95;
  b.a.str = 45;
  Object.assign(b, { x: a.x + 0.4, y: a.y });
  const x = a.x;
  separate([a, b], [{ id: 9 }, { id: 14 }]);
  assert.ok(x - a.x < 0.2);
  assert.ok(Math.abs(b.x - a.x - 0.8) < 1e-8);
});

test('wing play can select and deliver a cross without prescribing a kick', () => {
  for (const [x, outcome] of [[35, 'header'], [41, 'clearance']]) {
    const w = setup(x, 43);
    w.tactics[0] = planTaktik('kanat');
    w.owner.y = w.ball.y = 84;
    w.action = null;
    w.next = 1;
    play(w, 6);
    assert.ok(w.events[0].cross);
    assert.equal(w.events[1].kind, outcome);
    assert.equal(w.players[w.events[1].player].s, outcome === 'header' ? 0 : 1);
  }
});

test('the intended runner reads drag and bend, then corrects as the ball arrives', () => {
  for (const dir of [-1, 1]) {
    const w = setup(41);
    const p = w.receiver = w.players[9];
    const r = { id: p.id, at: 60, readAt: 0, x: 34, y: 94 };
    w.crossRuns = [r];
    Object.assign(w.ball, { x: 34 - dir * 16, y: 90, vx: dir * 19, vy: 5 });
    const miss = (value) => {
      p.a.posn = value;
      aerialRuns(w);
      return Math.hypot(p.goal.x - r.x, p.goal.y - r.y);
    };
    const low = miss(60);
    assert.ok(low > miss(75) && low <= 1.5);
    assert.equal(miss(90), 0);
    w.tick = 59;
    Object.assign(w.ball, { x: 34 - dir * 0.23, y: 93.95, vx: dir * 14, vy: 3 });
    assert.ok(miss(60) < 0.01);
  }
});

test('at equal distance marking and jump timing change pressure at contact', () => {
  const p = { x: 34, y: 94, jump: { start: 0, rise: 0.32 } };
  const q = { ...p, x: 35, a: { mar: 90 } };
  const full = aerialPressure(p, q, 19);
  assert.ok(full > aerialPressure(p, { ...q, a: { mar: 60 } }, 19));
  assert.ok(full > aerialPressure(p, { ...q, jump: { start: 17, rise: 0.32 } }, 19));
  assert.ok(aerialPressure(p, { ...q, jump: null }, 19) > 0);
  assert.equal(aerialPressure(p, { ...q, x: 37 }, 19), 0);
  assert.equal(aerialPressure(p, null, 19), 0);
});

test('a skilled header can use a fresh sighting of the keeper on either side', () => {
  function head(x, age, hed) {
    const w = setup(41);
    const p = w.players[9];
    w.tick = 60;
    w.crossRuns = [{ id: p.id }];
    p.a.hed = hed;
    p.memory[11] = { ...w.players[11], x, vx: 0, tick: w.tick - age };
    Object.assign(w.ball, { x: 34, y: 94, z: 2, vx: -15, vy: 3 });
    w.rng.roll = () => 5000;
    redirect(w, p);
    return Math.sign(w.ball.vx);
  }
  assert.equal(head(36, 0, 90), -1);
  assert.equal(head(32, 0, 90), 1);
  assert.equal(head(36, 30, 90), head(32, 30, 90));
  assert.equal(head(36, 0, 60), head(32, 0, 60));
});
