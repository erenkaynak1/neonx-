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
  let category, start;
  while (w.tick < duration * HZ && !w.ended) {
    if (!w.restart && !w.owner) {
      const e = w.events.at(-1);
      if (!category || e?.tick === w.tick) {
        start = w.tick;
        category = e?.kind === 'pass'
          ? e.restart ? 'restartPass' : e.cross ? 'cross' : e.through ? 'through' : 'pass'
          : ['shot','header'].includes(e?.kind) ? 'shot' : 'loose';
        const row = data[category] ??= { count: 0, ticks: 0, late: 0, max: 0, received: 0 };
        row.count++;
      }
      const row = data[category];
      row.ticks++;
      if (w.tick - start >= 2 * HZ) row.late++;
      row.max = Math.max(row.max, w.tick - start + 1);
    } else category = null;
    step(w);
    if (category && w.owner && w.events.at(-1)?.kind === 'receive') data[category].received++;
  }
  assert.equal(w.tick, duration * HZ);
  console.log([seed,a,b,...w.score,w.events.filter(e => e.kind === 'shot').length,w.tick].join(','));
}
console.error(JSON.stringify(data));
