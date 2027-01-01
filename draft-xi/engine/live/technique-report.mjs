// Paired positions, one change per run. All ratings are local to the simulation.
import { fixture, duelStart, aerialStart, wingTrial, comboStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
function game(seed, plan = 'dengeli') {
  return start({ home, away, seed, tacticHome: planTaktik(plan), tacticAway: planTaktik('dengeli') });
}
function sample(w, end, limit) {
  while (w.tick < end && !w.ended && !w.restart && w.events.length < limit) step(w);
  return w.events;
}

export function duels(key, rating, n = 960) {
  const stats = { attempts: 0, beat: 0, tackled: 0, contained: 0, foul: 0, pending: 0 };
  for (let seed = 1; seed <= n; seed++) {
    const w = duelStart(game(seed)),
      p = w.owner,
      q = w.players[12];
    Object.assign(q, {
      x: 52.5 + (3 * ((seed * 137) % 961)) / 961,
      y: 71.4 + (2.2 * ((seed * 337) % 967)) / 967,
      vy: ((seed * 73) % 97) / 32 - 1,
      vx: Math.sin(seed) * 1.25,
    });
    p.vy = 1.2 + ((seed * 61) % 101) / 20;
    Object.assign(p.a, { pac: 75, dri: 75, str: 75 });
    Object.assign(q.a, { pac: 75, tac: 75, mar: 75, str: 75 });
    const [side, attr] = key.split('_');
    (side === 'a' ? p : q).a[attr] = rating;
    while (w.tick < 110 && !w.ended && !w.restart && !w.events.some((e) => e.past !== undefined)) step(w);
    const attempt = w.events.find((e) => e.kind === 'takeOn' && e.player === 10);
    if (!attempt || attempt.tick > 20) continue;
    stats.attempts++;
    const e = w.events.find((e) => e.past !== undefined);
    if (e?.kind === 'duelLost') stats.tackled += Number(w.events.some((e) => e.kind === 'tackle'));
    else stats[e?.kind ?? (w.restart ? 'foul' : 'pending')]++;
  }
  return stats;
}

export function deliveries(rating, n = 48) {
  const stats = { trials: 0, headers: 0, clearances: 0 };
  for (let seed = 1; seed <= n; seed++)
    for (const x of [34, 36, 38, 40, 42])
      for (const y of [84, 89, 94]) {
        const w = aerialStart(game(seed), x);
        w.ball.y = w.owner.y = y;
        w.owner.a.cro = w.action.skill = rating;
        const events = sample(w, 165, 2);
        stats.trials++;
        if (events[1]?.kind === 'header') stats.headers++;
        if (events[1]?.kind === 'clearance') stats.clearances++;
      }
  return stats;
}

export function tactic(plan, rating, n = 144) {
  const stats = { trials: n, crosses: 0, headers: 0, twoPasses: 0 };
  for (let seed = 1; seed <= n; seed++) {
    const w = game(seed, plan);
    if (plan === 'kanat') {
      wingTrial(w, seed, rating);
      const e = sample(w, 360, 2);
      if (e[0]?.cross) {
        stats.crosses++;
        if (e[1]?.kind === 'header') stats.headers++;
      }
    } else {
      comboStart(w, !!(seed % 2));
      for (const p of w.teams[0]) p.a.sp = p.a.ft = rating;
      const e = sample(w, 270, 4);
      if (
        e[0]?.kind === 'pass' &&
        e[1]?.kind === 'receive' &&
        e[2]?.kind === 'pass' &&
        e[3]?.kind === 'receive'
      )
        stats.twoPasses++;
    }
  }
  return stats;
}
