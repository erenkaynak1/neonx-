import { dist } from './physics.mjs';
import { known } from './perception.mjs';

// Cover one vacancy per player. Keep the original slots for restarts and attacks.
// A field player taking the gloves leaves his own position vacant too.
export function reassign(team, players, s) {
  const shifts = new Map();
  const gaps = players.filter((p) => p.s === s && p.role !== 'GK' && (p.sentOff || p.gk))
    .sort((a, b) => a.def.y - b.def.y);
  for (const gap of gaps) {
    if (gap.base.y > 74) continue;
    const options = team.filter((p) => !p.gk && !shifts.has(p) && p.def.y > gap.def.y &&
      Math.abs(p.def.x - gap.def.x) < 20 && p.role !== 'ST');
    const cost = (p) => dist(p.def, gap.def) + Math.abs(p.def.x - gap.def.x) * 0.5;
    const cover = options.sort((a, b) => cost(a) - cost(b))[0];
    if (cover) shifts.set(cover, gap.def);
  }
  return shifts;
}

// Stretch the block only where recent observations show an open flank.
export function stretch(w, s, goals, limit) {
  for (const p of w.teams[s]) {
    const g = goals[p.i];
    if (g.job !== 'support' || p.base.y < 74 || Math.abs(p.base.x - 34) < 17) continue;
    const rivals = known(w, p, 1 - s).filter((q) => !q.gk && q.age < 0.6);
    if (rivals.length < 2) continue;
    const x = p.base.x < 34 ? 6 : 62;
    const d = Math.min(limit, (s ? 105 - g.y : g.y) + 5);
    const target = { x, y: s ? 105 - d : d };
    if (dist(p, target) > 20 || rivals.some((q) => dist(q, target) < 9)) continue;
    Object.assign(g, target, { pace: 0.92, job: 'wideOutlet' });
  }
}
