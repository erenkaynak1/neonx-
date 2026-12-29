import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, reboundStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { secondBall } from './second-ball.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { roll, HZ } from './physics.mjs';
const [home, away] = fixture();
function setup(wide) {
  return reboundStart(
    start({ home, away, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
    wide,
  );
}
test('same strike and parry, three metres change who gets the second ball', () => {
  const a = setup(false),
    b = setup(true);
  while (a.tick < 100 && !a.ended && !b.ended && a.reboundAt == null) {
    step(a);
    step(b);
    assert.deepEqual(a.ball, b.ball);
  }
  for (const w of [a, b]) {
    assert.equal(w.events.at(-1).kind, 'parry');
    step(w);
    for (const team of w.teams) assert.equal(team.filter((p) => p.goal.job === 'race').length, 1);
    while (!w.owner && !w.ended && w.tick < 170) step(w);
    assert.equal(w.reboundAt, null);
  }
  assert.equal(a.owner.id, 8);
  assert.equal(b.owner.id, 14);
});
test('forecast respects height, offside and recovery without changing the ball', () => {
  const w = setup(false),
    team = w.teams[0];
  Object.assign(w.ball, { x: 25, y: 88, z: 1.5, vz: 3, vx: 4 });
  w.offside = [team[8]];
  team[9].ready = 500;
  const b = { ...w.ball },
    r = secondBall(w, team);
  assert.deepEqual(w.ball, b);
  assert.ok(![0, 8, 9].includes(r.p.i));
  for (let i = 0; i < Math.round(r.time * HZ); i++) roll(b);
  assert.ok(b.z <= 1.02);
  assert.equal(b.x, r.x);
});
test('a forecast ends at the goal frame or the touchline', () => {
  const w = setup(false);
  Object.assign(w.ball, { x: 30.34, y: 104.7, vy: 12 });
  assert.equal(secondBall(w, w.teams[0]), null);
  Object.assign(w.ball, { x: 0, y: 33, vx: -15 });
  assert.equal(secondBall(w, w.teams[0]), null);
});
