// Paired runs: change only the outfield attributes of the team facing the press.
// By default use 32 seeds for each profile and 64 more for passing alone.
// An explicit seed count gives all three profiles the same sample size.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { play } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const trials = Number(process.argv[2] ?? 96);
const first = Number(process.argv[5] ?? 1);
assert.ok(Number.isSafeInteger(first) && first >= 1 && first <= trials);
const shard = Number(process.argv[3] ?? 0),
  workers = Number(process.argv[4] ?? 1);
assert.ok([trials, shard, workers].every(Number.isInteger) && trials > 0 && shard >= 0 && shard < workers);
for (let seed = first + shard; seed <= trials; seed += workers) {
  for (const s of [0, 1]) {
    for (const [profile, keys] of [
      ['pace', ['pac']],
      ['pass', ['sp', 'lp']],
      ['both', ['pac', 'sp', 'lp']],
    ]) {
      if (process.argv[2] == null && seed > 32 && profile !== 'pass') continue;
      for (const rating of [65, 90]) {
        const tactics = [planTaktik('pres'), planTaktik('pres')];
        tactics[s] = planTaktik('kontra');
        const w = draftWorld({ home, away, seed, tacticHome: tactics[0], tacticAway: tactics[1] });
        for (const p of w.teams[s]) if (!p.gk) for (const k of keys) p.a[k] = rating;
        play(w, duration);
        const ours = w.events.filter((e) => w.players[e.player]?.s === s);
        const count = (k) => ours.filter((e) => e.kind === k).length;
        console.log(
          [
            seed,
            s,
            profile,
            rating,
            w.score[s],
            w.score[1 - s],
            count('shot') + count('header'),
            count('receive'),
            count('pass'),
          ].join(','),
        );
      }
    }
  }
}
