import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, aerialStart } from './squads.mjs';
import { start, step, play } from './play.mjs';
import { headContact, readCross, jumpHeight } from './aerial.mjs';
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
  const w = play(setup(41, 4), 3.2);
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
  const w = setup(35, 43);
  w.tactics[0] = planTaktik('kanat');
  w.owner.y = w.ball.y = 84;
  w.action = null;
  w.next = 1;
  play(w, 6);
  assert.ok(w.events[0].cross);
  assert.equal(w.events[1].kind, 'clearance');
});
