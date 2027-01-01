import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, restartStart } from './squads.mjs';
import { start, step, play } from './play.mjs';
import { award, resume as chooseRestart } from './restarts.mjs';
import { dist, HZ } from './physics.mjs';
import { inArea } from './finishing.mjs';
const [home, away] = fixture();
const setup = () => start({ home, away, continuous: true, seed: 5 });
function resume(w) {
  const r = w.restart;
  assert.ok(r);
  while (w.restart && w.tick - r.start < 15 * HZ) step(w);
  assert.equal(w.restart, null);
  assert.equal(w.events.at(-1).restart, r.kind);
  assert.ok(dist(r.taker, w.ball) < 0.91);
  return r;
}
test('both ends and either side use the last touch to select the restart', () => {
  for (const s of [0, 1])
    for (const x of [8, 60]) {
      const b = { x, y: s ? 105.11 : -0.11 },
        e = { kind: 'out', line: 'y' };
      const corner = award(e, b, s),
        kick = award(e, b, 1 - s);
      assert.equal(corner.kind, 'corner');
      assert.equal(corner.side, 1 - s);
      assert.equal(corner.spot.x, x < 34 ? 0.35 : 67.65);
      assert.equal(kick.kind, 'goalKick');
      assert.equal(kick.side, s);
      assert.equal(kick.spot.y, s ? 99.5 : 5.5);
    }
});
test('identical exit after different touches: corner cross vs keeper outlet', () => {
  for (const attackLast of [true, false]) {
    const w = restartStart(start({ home, away, continuous: true, seed: 1 }), attackLast);
    play(w, 1);
    assert.equal(w.events[0].kind, 'out');
    assert.equal(w.events[0].player, attackLast ? 10 : 12);
    const r = resume(w);
    assert.equal(r.kind, attackLast ? 'goalKick' : 'corner');
    assert.equal(r.taker.gk, attackLast);
    assert.equal(w.events.at(-1).cross, !attackLast);
    assert.deepEqual(w.offside, []);
    if (attackLast) assert.ok(w.teams[0].every((p) => !inArea(r.taker, p)));
    else assert.ok(w.teams[1].every((p) => dist(p, w.ball) >= 9.15));
    play(w, 2);
    assert.equal(w.events[3].kind, attackLast ? 'receive' : 'clearance');
  }
});
test('a throw is released above the head, infield and without a direct offside', () => {
  for (const side of [0, 1]) {
    const w = setup();
    w.owner = null;
    w.lastTouch = w.players[side ? 14 : 3];
    Object.assign(w.ball, { x: side ? 67.99 : 0.01, y: 52, z: 0, vx: side ? 10 : -10 });
    step(w);
    const r = resume(w);
    assert.equal(r.kind, 'throwIn');
    assert.equal(r.side, 1 - side);
    assert.equal(w.ball.z, 1.85);
    assert.ok(side ? w.ball.vx < 0 : w.ball.vx > 0);
    assert.deepEqual(w.offside, []);
    assert.ok(w.teams[side].every((p) => dist(p, w.ball) >= 2));
  }
});
test('a goal is counted once and the conceding side kicks off from centre', () => {
  const w = setup();
  w.owner = null;
  Object.assign(w.ball, { x: 34, y: 104.98, vy: 12 });
  step(w);
  assert.deepEqual(w.score, [1, 0]);
  const r = resume(w);
  assert.equal(r.kind, 'kickoff');
  assert.equal(r.side, 1);
  assert.equal(w.ball.y, 52.5);
  assert.ok(w.active.every((p) => p === r.taker || (p.s ? p.y >= 52.5 : p.y <= 52.5)));
  assert.deepEqual(w.score, [1, 0]);
});
test('a throw directly into goal does not count', () => {
  const w = setup();
  w.owner = null;
  w.directRestart = 'throwIn';
  Object.assign(w.ball, { x: 34, y: 104.98, vy: 12 });
  step(w);
  assert.equal(w.restart.kind, 'goalKick');
  assert.deepEqual(w.score, [0, 0]);
});
test('offside awards possession at the involvement point', () => {
  const w = setup();
  const p = w.players[9];
  w.owner = null;
  w.offside = [p];
  Object.assign(w.ball, { x: p.x, y: p.y });
  step(w);
  assert.equal(w.events[0].kind, 'offside');
  assert.equal(w.restart.side, 1);
  assert.equal(resume(w).kind, 'indirect');
});
test('same live sequence continues through successive goal kicks and a throw-in', () => {
  const w = play(restartStart(start({ home, away, continuous: true, seed: 3 }), true), 45);
  assert.equal(w.ended, null);
  assert.equal(w.tick, 45 * HZ);
  assert.deepEqual(
    w.events.filter((e) => e.restart).map((e) => e.restart),
    ['goalKick', 'throwIn', 'goalKick'],
  );
});

test('a second touch by the taker before another player gives an indirect restart', () => {
  const w = setup(),
    p = w.owner;
  w.owner = null;
  w.directRestart = 'throwIn';
  w.previous = p;
  Object.assign(w.ball, { x: p.x, y: p.y });
  step(w);
  assert.equal(w.events[0].kind, 'doubleTouch');
  assert.equal(w.restart.kind, 'indirect');
  assert.equal(w.restart.side, 1 - p.s);
});

test('corner keeps a second-ball outlet and adapts delivery to a newly open runner', () => {
  const w = restartStart(setup());
  while (!w.restart && w.tick < HZ) step(w);
  const r = w.restart;
  assert.equal(r.kind, 'corner');
  assert.equal(r.runners.length, 3);
  const edge = r.options.find(p => p.goal.job === 'edge');
  assert.ok(edge && Math.abs(edge.goal.y - r.goalY) > 16.5);
  const markers = w.teams[1].filter(p => p.goal.job === 'mark');
  assert.equal(markers.length, 4);
  for (const p of w.active) Object.assign(p, { x: p.goal.x, y: p.goal.y });
  for (const p of r.runners) Object.assign(p.a, { hed: 80, posn: 80 });
  for (const open of [0, 2]) {
    for (const [i, p] of r.runners.entries())
      Object.assign(markers[i], { x: p.x, y: p.y + (i === open ? 4 : 1) });
    const action = chooseRestart(w, r);
    assert.equal(action.to, r.runners[open].id);
    assert.ok(action.cross);
  }
});

test('a headed clearance triggers a new race on both sides, without setting an owner', () => {
  const w = restartStart(start({ home, away, continuous: true, seed: 1 }));
  while (w.tick < 14 * HZ && w.events.at(-1)?.kind !== 'clearance') step(w);
  assert.equal(w.events.at(-1).kind, 'clearance');
  assert.equal(w.reboundAt, w.tick);
  assert.equal(w.owner, null);
  step(w);
  for (const team of w.teams) assert.equal(team.filter(p => p.goal.job === 'race').length, 1);
});
