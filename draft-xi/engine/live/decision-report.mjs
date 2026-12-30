// Sample actual releases, not just intentions. A loose touch or a turnover
// breaks the direct pass-to-shot chain even if possession is recovered.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { play } from './play.mjs';
import { HZ } from './physics.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import assert from 'node:assert/strict';
const seeds = Number(process.argv[2] ?? 6);
assert.ok(Number.isSafeInteger(seeds) && seeds > 0);
const [home, away] = fixture();
const counts = {};
let matches = 0;
for (let seed = 1; seed <= seeds; seed++) {
  for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
    const match = draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) });
    const { events } = play(match, duration);
    matches++;
    for (const [i, pass] of events.entries()) {
      if (pass.kind !== 'pass' || pass.restart) continue;
      const type = pass.cross ? 'cross' : pass.through ? 'through' : pass.pattern ?? 'other';
      const row = counts[type] ??= { passes: 0, directReceives: 0, directShots: 0, directHeaders: 0 };
      row.passes++;
      const next = events[i + 1];
      if (!next || next.player !== pass.to) continue;
      if (next.kind === 'header') row.directHeaders++;
      if (next.kind !== 'receive') continue;
      row.directReceives++;
      const shot = events[i + 2];
      if (shot?.kind === 'shot' && shot.player === pass.to && shot.tick - next.tick <= 3 * HZ)
        row.directShots++;
    }
  }
}
console.log({ matches });
console.table(counts);
