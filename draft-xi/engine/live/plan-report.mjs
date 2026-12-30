// One fresh pair of squads per seed. Every plan plays every other plan
// on both sides of that same fixture. No player appears on both teams.
import { fixture } from './squads.mjs';
import { HAVUZ } from '../../data/havuz-neon.mjs';
import { draftWorld, duration } from './draft.mjs';
import { play } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const seeds = process.argv[2] ? [Number(process.argv[2])] : [7, 8, 9, 10, 11, 12];
for (const seed of seeds) {
  assert.ok(Number.isSafeInteger(seed) && seed >= 7 && seed <= 12);
  const offset = Math.floor((seed - 6) * HAVUZ.length / 7);
  const [home, away] = fixture([...HAVUZ.slice(offset), ...HAVUZ.slice(0, offset)]);
  for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
    const w = play(draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) }), duration);
    assert.equal(w.tick, duration * HZ);
    console.log([seed, a, b, ...w.score, w.events.filter((e) => e.kind === 'shot').length, w.tick].join(','));
  }
}
