import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const seed = Number(process.argv[2] ?? 7);
assert.ok(Number.isSafeInteger(seed) && seed > 0);
const data = {};
for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
  const w = draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) });
  while (!w.ended && w.tick < duration * HZ) {
    const r = w.restart;
    const key = r?.kind ?? (w.held ? 'held' : w.owner ? 'controlled' : 'free');
    const row = data[key] ??= { ticks: 0, starts: 0, max: 0 };
    row.ticks++;
    if (r) {
      if (r.start === w.tick) row.starts++;
      row.max = Math.max(row.max, w.tick - r.start + 1);
    }
    step(w);
  }
  assert.equal(w.tick, duration * HZ);
  console.log([seed,a,b,...w.score,w.events.filter(e => e.kind === 'shot').length,w.tick].join(','));
}
assert.equal(Object.values(data).reduce((sum, row) => sum + row.ticks, 0), PLANLAR.length ** 2 * duration * HZ);
console.error(JSON.stringify(data));
