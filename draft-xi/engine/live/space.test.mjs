import { planTaktik } from '../../ui/ortak.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, spaceStart } from './squads.mjs';
import { start, play } from './play.mjs';
import { decide, shape } from './intent.mjs';
import { opportunity, threat, runValue } from './space.mjs';
const [home, away] = fixture();
const at = (x, y, id = 0, s = 0) => ({
  x,
  y,
  vx: 0,
  vy: 0,
  id,
  s,
  a: { pac: 82, ft: 82, posn: 82 },
  tick: 0,
});
function choice(marker) {
  const w = start({ home, away }),
    p = w.owner;
  Object.assign(p, { x: 44, y: 69 });
  Object.assign(w.ball, { x: 44, y: 69 });
  const centre = at(34, 86, 9),
    wing = at(54, 86, 10);
  const keeper = { ...at(34, 103, 11, 1), gk: true };
  for (const q of [centre, wing, keeper, marker, at(7, 97, 13, 1)]) p.memory[q.id] = q;
  return decide(w, p);
}
test('equal service distance: prefer the open central shot, switch if that receiver is closed', () => {
  const central = choice(at(11, 95, 12, 1));
  const wide = choice(at(34, 88, 12, 1));
  assert.equal(central.to, 9);
  assert.equal(wide.to, 10);
  assert.ok(central.space.danger > wide.space.danger);
});
test('a defender cuts the lane despite an unmarked receiver at the endpoint', () => {
  const blocked = choice(at(39, 77.5, 12, 1));
  assert.equal(blocked.to, 10);
});
test('a runner chooses a different pocket when the marker closes the original lane', () => {
  const ball = at(34, 68),
    runner = at(34, 82);
  const left = at(27, 86),
    right = at(41, 86);
  const lhs = [at(27, 86, 12, 1)],
    rhs = [at(41, 86, 12, 1)];
  assert.ok(runValue(ball, runner, left, lhs) < runValue(ball, runner, right, lhs));
  assert.ok(runValue(ball, runner, left, rhs) > runValue(ball, runner, right, rhs));
});
test('the striker changes his actual run target in response to the observed marker', () => {
  function target(x) {
    const w = start({ home, away });
    Object.assign(w.ball, { x: 34, y: 69 });
    Object.assign(w.owner, { x: 34, y: 69 });
    const striker = w.players[9];
    Object.assign(striker, { x: 34, y: 79 });
    striker.memory[12] = at(x, 84, 12, 1);
    const g = shape(w, 0)[9];
    assert.equal(g.job, 'run');
    return g.x;
  }
  console.log('striker targets (m), marker left/right', target(29), target(39));
  assert.ok(target(29) > 34 && target(39) < 34);
});
test('space closes before the ball arrives when the defender is moving toward the target', () => {
  const b = at(34, 67),
    q = at(34, 86),
    r = at(44, 86, 12, 1);
  const toward = opportunity(b, q, q, [{ ...r, vx: -7 }], 15);
  const away = opportunity(b, q, q, [{ ...r, vx: 7 }], 15);
  assert.ok(toward.window < 0 && away.window > 0);
  assert.ok(toward.value < away.value);
});
test('a runner who cannot reach the lead pass loses its advantage', () => {
  const origin = at(34, 72),
    point = at(34, 88);
  assert.ok(
    opportunity(origin, at(34, 87), point, [], 17).value >
      opportunity(origin, at(34, 74), point, [], 17).value,
  );
});
test('shot blockers reduce value, goal geometry is symmetric, byline has a narrow angle', () => {
  const p = at(34, 91);
  assert.ok(threat(0, p, []) > threat(0, p, [at(34, 95, 12, 1)]));
  assert.ok(threat(0, p, []) > threat(0, at(49, 104), []));
  assert.equal(threat(0, p, []), threat(1, at(34, 14), []));
});
test('full 11v11: one marker changes both the selected pass and the physical receiver', () => {
  const open = spaceStart(start({ home, away }), false);
  const closed = spaceStart(start({ home, away }), true);
  assert.deepEqual(
    open.players
      .filter((p, i) => p.x !== closed.players[i].x || p.y !== closed.players[i].y)
      .map((p) => p.id),
    [14],
  );
  for (const [w, target] of [
    [open, 9],
    [closed, 10],
  ]) {
    play(w, 3);
    const [pass, receive] = w.events;
    assert.equal(pass.kind, 'pass');
    assert.equal(pass.player, 5);
    assert.equal(pass.to, target);
    assert.ok(pass.space.window > 0);
    assert.equal(receive.kind, 'receive');
    assert.equal(receive.player, target);
  }
});

function bylineChoice({ side = 0, wing = 1, blocked = false, age = 0, cross = true } = {}) {
  const w = start({ home, away });
  const p = w.teams[side][7];
  const pos = (x, y) => [34 + wing * x, side ? 105 - y : y];
  w.owner = p;
  w.side = side;
  w.tactics[side] = { ...w.tactics[side], finishing: cross ? 'cross' : 'through' };
  [p.x, p.y] = pos(18, 101);
  Object.assign(w.ball, { x: p.x, y: p.y });
  const target = at(...pos(0, 94), w.teams[side][9].id, side);
  target.tick -= age;
  target.running = false;
  const keeper = { ...at(...pos(0, 103), w.teams[1 - side][0].id, 1 - side), gk: true };
  const defender = at(...(blocked ? pos(9, 97.5) : pos(-12, 91)), w.teams[1 - side][3].id, 1 - side);
  p.memory = [];
  for (const q of [target, keeper, defender]) p.memory[q.id] = q;
  return decide(w, p);
}

test('a free penalty spot invites a low cutback from either wing at either end', () => {
  for (const side of [0, 1])
    for (const wing of [-1, 1])
      for (const cross of [true, false]) {
        const choice = bylineChoice({ side, wing, cross });
        assert.equal(choice.kind, 'pass');
        assert.equal(choice.pattern, 'cutback');
        assert.equal(choice.cross, false);
        assert.equal(choice.through, false);
        assert.equal(choice.x, 34);
        assert.equal(choice.y, side ? 11 : 94);
      }
});

test('a defender in the lane or a stale sighting removes the low cutback', () => {
  assert.notEqual(bylineChoice({ blocked: true }).pattern, 'cutback');
  assert.notEqual(bylineChoice({ age: 45 }).pattern, 'cutback');
});

test('11v11: the same winger plays low for a shot or lifts over a closing defender', () => {
  for (const blocked of [false, true]) {
    const w = start({ home, away, tacticHome: planTaktik('kanat') });
    const winger = w.players[10];
    w.owner = winger;
    Object.assign(winger, { x: 52, y: 101, face: Math.atan2(-7, -18) });
    Object.assign(w.players[9], { x: 34, y: 94 });
    Object.assign(w.players[11], { x: 34, y: 103 });
    if (blocked) Object.assign(w.players[14], { x: 43, y: 97.5 });
    Object.assign(w.ball, { x: 51.6, y: 100.8 });
    play(w, 3);
    const [pass, reception, finish] = w.events;
    assert.equal(pass.kind, 'pass');
    assert.equal(pass.to, 9);
    assert.equal(pass.cross, blocked);
    if (blocked) {
      assert.ok(pass.vz > 0);
    } else {
      assert.equal(pass.pattern, 'cutback');
      assert.equal(reception.kind, 'receive');
      assert.equal(reception.player, pass.to);
      assert.equal(finish.kind, 'shot');
      assert.equal(finish.player, pass.to);
    }
  }
});
