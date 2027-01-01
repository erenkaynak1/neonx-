// Compare identical 11v11 fixtures. Only the first touch after an open-play
// through pass counts as a direct interception or controlled reception.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { play } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';

const [home, away] = fixture();
const shard = Number(process.argv[2] ?? 0);
const workers = process.argv[2] == null ? 1 : 6;
assert.ok(Number.isInteger(shard) && shard >= 0 && shard < workers);
for (let seed = 1 + shard; seed <= 6; seed += workers) {
  for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
    const w = play(draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) }), duration);
    assert.equal(w.tick, duration * HZ);
    let passes = 0, intercepted = 0, received = 0;
    for (const [i, e] of w.events.entries()) {
      if (e.kind !== 'pass' || !e.through || e.restart) continue;
      passes++;
      const next = w.events[i + 1];
      if (next?.kind === 'intercept') intercepted++;
      if (next?.kind === 'receive' && next.player === e.to) received++;
    }
    const clean = w.events.filter((e) => e.kind === 'tackle').length;
    const loose = w.events.filter((e) => e.kind === 'deflect' && e.challenge).length;
    console.log([seed, a, b, ...w.score, passes, intercepted, received, clean, loose].join(','));
  }
}
