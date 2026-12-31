import test from 'node:test';
import assert from 'node:assert/strict';
import { session } from './session.mjs';
import { fixture } from './squads.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const options = { home, away, seed: 1, tacticHome: planTaktik('pres'), tacticAway: planTaktik('kontra') };
for (const [seed, expected] of [[1, [0, 1]], [2, [0, 1]], [4, [1, 1]], [9, [1, 0]], [10, [0, 1]], [13, [1, 0]]]) {
  test(`Live playback and skip agree through the final whistle (seed ${seed})`, () => {
    const before = JSON.stringify(home);
    const live = session({ ...options, seed }),
      skip = session({ ...options, seed });
    const log = [];
    const notify = (e) => log.push(e.kind);
    while (!live.advance(2, notify)) {}
    assert.ok(skip.advance(skip.end));
    assert.equal(live.w.tick, live.end);
    assert.equal(log[0], 'kickoff');
    assert.equal(log.length, live.w.events.length);
    assert.deepEqual(live.w.events, skip.w.events);
    assert.deepEqual(live.T, skip.T);
    assert.deepEqual(live.w.score, skip.w.score);
    assert.deepEqual(live.w.score, expected);
    assert.equal(JSON.stringify(home), before);
    assert.ok(live.T.every((t) => t.passes >= t.passesOk && t.shots >= t.onTarget && t.possession > 0));
  });
}
test('Keeper and tackle poses expire, stable body slots survive a dismissal', () => {
  const { w, W, advance } = session(options);
  const p = w.players[0];
  p.poseKind = 'diveR';
  p.poseUntil = 4;
  advance(0);
  const body = W.bodies[0][0];
  assert.equal(body.state, 'diveR');
  advance(5);
  assert.equal(body.state, '');
  assert.equal(body, W.bodies[0][0]);
  w.players[8].sentOff = true;
  advance(0);
  assert.equal(W.bodies[0][8], null);
  assert.ok(W.bodies[0][9]);
});
