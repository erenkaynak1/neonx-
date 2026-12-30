import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, switchStart } from './squads.mjs';
import { start, play } from './play.mjs';
import { controlAt, field, roomAhead, grid, switchValue, farOutlet } from './control-map.mjs';
import { scan, known } from './perception.mjs';
import { decide } from './intent.mjs';
const [home, away] = fixture();
const setup = (closed = false) => switchStart(start({ home, away }), closed);
test('all 135 cells agree with the local arrival query, including stale observations', () => {
  const w = setup();
  const team = w.teams[0],
    rivals = w.teams[1];
  team[8].vx = -6;
  rivals[3].vy = 7;
  rivals[2].age = 0.5;
  const map = field(team, rivals);
  assert.equal(map.length, 135);
  for (const [i, cell] of grid.entries()) {
    assert.ok(Math.abs(map[i] - controlAt(cell, team, rivals).advantage) < 1e-9);
  }
  assert.ok(field(team, []).every((x) => x === 0));
});
test('opposite ends value the same mirrored forward space', () => {
  const w = setup();
  const mirror = (p) => ({ ...p, x: 68 - p.x, y: 105 - p.y, vx: -p.vx, vy: -p.vy });
  const map = field(...w.teams),
    reverse = field(...w.teams.map((t) => t.map(mirror)));
  for (const p of w.players)
    assert.ok(Math.abs(roomAhead(map, p, p.s) - roomAhead(reverse, mirror(p), 1 - p.s)) < 1e-8);
});
test('one changed defender switches an actual 40 m delivery to a short inside pass', () => {
  const open = setup(),
    closed = setup(true);
  assert.deepEqual(
    open.players
      .filter((p, i) => p.x !== closed.players[i].x || p.y !== closed.players[i].y)
      .map((p) => p.id),
    [15],
  );
  for (const [w, id] of [
    [open, 8],
    [closed, 7],
  ]) {
    play(w, 4);
    const [pass, receive] = w.events;
    assert.equal(pass.to, id);
    assert.equal(receive.kind, 'receive');
    assert.equal(receive.player, id);
    assert.equal(pass.switchBonus > 0, id === 8);
    assert.ok(id === 8 ? pass.length > 35 : pass.length < 16);
  }
});
test('the carrier cannot see an unobserved change in coverage', () => {
  const w = setup(),
    p = w.owner;
  scan(w, p);
  const before = decide(w, p);
  Object.assign(w.players[15], { x: 13, y: 71 });
  assert.deepEqual(decide(w, p), before);
  assert.ok(known(w, p, 1).every((q) => q.x !== 13));
});
test('a switch requires pressure, a free lane, a recent observation and a safe reception', () => {
  const w = setup(),
    p = w.owner,
    q = { ...w.players[8], age: 0 };
  const map = field(...w.teams),
    space = { gap: 0.5, window: 1, risk: 0 };
  const value = (rivals = w.teams[1], patch = {}, age = 0, t = {}) =>
    switchValue(p, { ...q, age }, q, rivals, map, { ...space, ...patch }, t);
  assert.ok(value() > 0);
  assert.equal(value([]), 0);
  assert.equal(value(undefined, { gap: -0.4 }), 0);
  assert.equal(value(undefined, { window: 0 }), 0);
  assert.equal(value(undefined, {}, 1), 0);
  assert.ok(value(undefined, {}, 0, { passing: 'short' }) < value());
});
test('weak-side movement keeps width, respects the offside limit and cannot use unseen cover', () => {
  const w = setup(),
    p = w.players[8];
  const goal = { x: 13, y: 69, job: 'support' };
  assert.equal(farOutlet(w.ball, p, goal, 76, [], w.teams[0]), goal);
  const g = farOutlet(w.ball, p, goal, 76, w.teams[1], w.teams[0]);
  assert.equal(g.job, 'wideOutlet');
  assert.ok(g.x < 19 && g.y <= 76);
});
