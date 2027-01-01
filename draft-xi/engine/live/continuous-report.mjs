import { start, step } from './play.mjs';
import { fixture } from './squads.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';

const [home, away] = fixture();
const totals = {},
  trials = 36,
  seconds = 180;
let longest = 0;
for (let seed = 1; seed <= trials; seed++) {
  const w = start({
    home,
    away,
    continuous: true,
    seed,
    tacticHome: planTaktik('kanat'),
    tacticAway: planTaktik('dengeli'),
  });
  for (let i = 0; i < HZ * seconds; i++) {
    step(w);
    assert.equal(w.tick, i + 1);
    assert.ok(Number.isFinite(w.ball.x + w.ball.y + w.ball.z));
    if (w.restart) {
      longest = Math.max(longest, w.tick - w.restart.start);
      assert.ok(longest < 20 * HZ, 'Restart stalled in trial ' + seed);
    }
  }
  for (const e of w.events)
    if (
      ['goal', 'corner', 'goalKick', 'throwIn', 'indirect', 'kickoff', 'freeKick', 'penalty'].includes(e.kind)
    )
      totals[e.kind] = (totals[e.kind] ?? 0) + 1;
  assert.equal(w.score[0] + w.score[1], w.events.filter((e) => e.kind === 'goal').length);
}
console.log({ trials, seconds, longestSetup: longest / HZ, totals });
