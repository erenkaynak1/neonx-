import { fixture, aerialStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const rows = [];
for (const hed of [60, 90]) for (const mar of [60, 90]) {
  const stats = { hed, mar, crosses: 0, headers: 0, clearances: 0, saves: 0, goals: 0 };
  for (let seed = 1; seed <= 24; seed++) for (const x of [34, 35, 36, 37, 39, 41]) {
    const w = aerialStart(start({home, away, seed, tacticHome: planTaktik('kanat'),
      tacticAway: planTaktik('dengeli')}), x);
    w.players[9].a.hed = hed;
    w.players[14].a.mar = mar;
    while (!w.ended && w.tick < 240 && w.events.length < 3) step(w);
    stats.crosses++;
    const [, contact, next] = w.events;
    if (contact?.kind === 'clearance') stats.clearances++;
    if (contact?.kind !== 'header' || contact.player !== 9) continue;
    stats.headers++;
    if (['keeper','parry'].includes(next?.kind)) stats.saves++;
    if (next?.kind === 'goal') stats.goals++;
  }
  rows.push(stats);
}
console.table(rows);
