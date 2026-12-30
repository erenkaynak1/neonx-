import { duels, deliveries, tactic } from './technique-report.mjs';
for (const key of process.argv.length > 2
  ? process.argv.slice(2)
  : ['a_pac', 'a_dri', 'a_str', 'd_mar', 'd_tac', 'cross', 'kanat', 'tikitaka']) {
  for (const rating of [60, 75, 90]) {
    const stats =
      key === 'cross' ? deliveries(rating) : key.includes('_') ? duels(key, rating) : tactic(key, rating);
    console.log(key, rating, JSON.stringify(stats));
  }
}
