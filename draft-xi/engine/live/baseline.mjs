import { fixture } from './squads.mjs';
import { simulateMatch, ENGINE_VERSION } from '../match.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
console.log('Baseline', ENGINE_VERSION, 'same 32 seeds, fixed opponent');
for (const plan of ['dengeli', 'pres', 'kanat', 'tikitaka', 'kontra', 'otobus']) {
  const totals = {};
  for (let seed = 1; seed <= 32; seed++) {
    const {
      stats: [s],
    } = simulateMatch({
      home,
      away,
      seed,
      tacticHome: planTaktik(plan),
      tacticAway: planTaktik('dengeli'),
    });
    for (const k of ['passes', 'passesOk', 'presses', 'pressWins', 'crosses', 'shots', 'goals'])
      totals[k] = (totals[k] || 0) + s[k] / 32;
  }
  console.log(plan, totals);
}
