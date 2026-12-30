import { arrival, roll, boundary, HZ } from './physics.mjs';
import { frameHit } from './finishing.mjs';

// Forecast only until the next collision. Actual possession still requires contact in free().
export function secondBall(w, team) {
  const b = { ...w.ball };
  const runners = team.filter((p) => !p.gk && !w.offside.includes(p));
  if (!runners.length) return null;
  let best = null;
  for (let n = 1; n <= 3 * HZ; n++) {
    const old = { ...b };
    roll(b);
    if (boundary(old, b) || frameHit(old, b)) break;
    if (n % 3 || b.z > 1.02) continue;
    const time = n / HZ;
    for (const p of runners) {
      const eta = Math.max(arrival(p, b), (p.ready - w.tick) / HZ);
      const late = Math.max(0, eta - time);
      const cost = time + 2 * late + 0.05 * eta;
      if (!best || cost < best.cost) best = { p, x: b.x, y: b.y, cost, time };
    }
    if (best.cost <= time + 0.05 || !(b.vx || b.vy || b.vz || b.z)) break;
  }
  return best;
}
