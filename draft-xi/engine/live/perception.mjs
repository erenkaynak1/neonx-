// The carrier and the nearest markers use last observations, never live player references.
import { clamp, dist, HZ } from './physics.mjs';

export function scan(w, p) {
  const skill = p.a.vis / 100;
  const period = Math.round(74 - 44 * skill);
  const phase = (w.tick + p.id * 13) % (2 * period);
  const glance = phase % period < 10 && p !== w.owner && dist(p, w.ball) > 2.5;
  const look = p.face + (glance ? (phase < period ? 1 : -1) * 1.84 : 0);
  const limit = Math.cos(1.12 + skill * 0.39);
  const fx = Math.cos(look),
    fy = Math.sin(look);
  for (const q of w.active ?? w.players) {
    if (p === q) continue;
    const dx = q.x - p.x,
      dy = q.y - p.y,
      d = Math.hypot(dx, dy);
    if (d > 1.6 && (d > 25 + skill * 38 || dx * fx + dy * fy < limit * d)) continue;
    p.memory[q.id] = {
      id: q.id,
      s: q.s,
      x: q.x,
      y: q.y,
      vx: q.vx,
      vy: q.vy,
      gk: q.gk,
      fatigue: q.fatigue,
      a: { pac: q.a.pac, ft: q.a.ft },
      lean: w.duel?.attacker === q.id && w.tick < w.duel.cut ? Math.sign(q.goal.x - q.x) : 0,
      job: q.goal.job,
      running: q.goal.job === 'run',
      overlap: q.goal.job === 'overlap',
      tick: w.tick,
    };
  }
}

export function known(w, p, s) {
  const list = [];
  const ttl = 0.65 + p.a.vis * 0.013;
  for (const q of p.memory) {
    if (!q || q.s !== s) continue;
    const age = (w.tick - q.tick) / HZ;
    if (age > ttl) continue;
    const lead = Math.min(0.55, age);
    list.push({ ...q, age, x: clamp(q.x + q.vx * lead, 0, 68), y: clamp(q.y + q.vy * lead, 0, 105) });
  }
  return list;
}

export function pressureAt(p, opponents) {
  return clamp(1 - Math.min(...opponents.map((q) => dist(q, p))) / 5, 0, 1);
}
