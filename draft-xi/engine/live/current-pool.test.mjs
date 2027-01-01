// The scenario tests use frozen squads (frozen-squad.mjs). This one plays whole matches with today's player pool, so a new
// pool that the live engine cannot handle is still noticed. It does not judge scores: ratings may change with every pool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { session } from './session.mjs';
import { fixture } from './squads.mjs';
import { HAVUZ } from '../../data/havuz-neon.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
const PLANS = PLANLAR.map((p) => p[0]);
for (const part of [0, 1, 2]) {
  test(`Today's pool plays a full match, playback and skip agree (part ${part + 1} of 3)`, () => {
    const from = Math.floor((part * HAVUZ.length) / 3);
    const [home, away] = fixture([...HAVUZ.slice(from), ...HAVUZ.slice(0, from)]);
    const options = { home, away, seed: 21 + part, tacticHome: planTaktik(PLANS[part]), tacticAway: planTaktik(PLANS[5 - part]) };
    const live = session(options), skip = session(options);
    while (!live.advance(2)) {}
    assert.ok(skip.advance(skip.end));
    assert.deepEqual(live.w.score, skip.w.score);
    assert.deepEqual(live.w.events, skip.w.events);
    assert.deepEqual(live.T, skip.T);
    for (const p of live.w.players) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), p.id);
    assert.ok(live.T.every((t) => t.passes > 0 && t.passes >= t.passesOk && t.shots >= t.onTarget));
  });
}
