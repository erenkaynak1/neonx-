import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

// Unscripted starts only. A deflection, loose ball or intervening event breaks the pair.
const [home, away] = fixture();
for (const plan of ['dengeli', 'tikitaka', 'kanat', 'kontra']) {
  const totals = { oneTwo: [0, 0], thirdMan: [0, 0], reset: [0, 0] };
  let passes = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const w = start({ home, away, seed, tacticHome: planTaktik(plan), tacticAway: planTaktik('dengeli') });
    while (w.tick < 1800 && !w.ended) step(w);
    for (const [i, e] of w.events.entries()) {
      if (e.kind !== 'pass' || w.players[e.player].s !== 0) continue;
      passes++;
      if (!e.pattern) continue;
      const pair = totals[e.pattern],
        next = w.events[i + 1];
      pair[0]++;
      if (next?.kind === 'receive' && next.player === e.to) pair[1]++;
    }
  }
  console.log(plan, passes, totals);
}
