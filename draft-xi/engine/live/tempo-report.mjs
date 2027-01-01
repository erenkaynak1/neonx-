// One home and away fixture per tactic, with the same two starting seeds.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { HZ } from './physics.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const stats = { games: 0, entries: 0, shot: 0, pass: 0, interrupted: 0, goals: 0 };
for (const [id] of PLANLAR) for (const seed of [7, 8]) {
  const plans = seed === 7 ? [id, 'dengeli'] : ['dengeli', id];
  const w = draftWorld({ home, away, seed, tacticHome: planTaktik(plans[0]), tacticAway: planTaktik(plans[1]) });
  let tracked = null;
  while (!w.ended && w.tick < duration * HZ) {
    const p = w.owner;
    if (!tracked && p && !w.restart && Math.hypot(p.x - 34, p.s ? p.y : 105 - p.y) < 20) {
      tracked = p;
      stats.entries++;
    }
    const index = w.events.length;
    step(w);
    if (tracked && (tracked !== w.owner || w.restart)) {
      const kick = w.events.slice(index).find(e => e.player === tracked.id && ['pass', 'shot'].includes(e.kind));
      stats[kick?.kind ?? 'interrupted']++;
      tracked = null;
    }
  }
  if (tracked) stats.interrupted++;
  stats.games++;
  stats.goals += w.score[0] + w.score[1];
}
console.log(stats);
