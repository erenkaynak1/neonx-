import { arrival, clamp, dist, drag } from './physics.mjs';

// A forward sprint is useful only if the runner can actually meet the pass.
// Match the rolling time to the run without slowing a tightly marked delivery.
export function weightPass(p, q, target, rivals, speed, skill) {
  const time = arrival(q, target);
  const length = dist(p, target);
  if (time < 0.7 || time > 2.9 || length < 10) return speed;
  const needed = length / (time + 0.08) + (drag * (time + 0.08)) / 2;
  if (needed >= speed || rivals.some((r) => arrival(r, target) < time + 0.3)) return speed;
  const timing = clamp((skill + p.a.vis - 110) / 65, 0, 1) * clamp(1 - q.age, 0, 1);
  return speed + (Math.max(10, needed) - speed) * timing;
}

// A player who can keep a head start has room for another stride.
// The ball carrier can only use recent sightings, never the opponent's plan.
export function sprintLane(p, rivals) {
  const dir = p.s ? -1 : 1;
  const target = { x: p.x, y: p.y + dir * 10 };
  const time = arrival(p, target);
  let margin = Infinity;
  for (const q of rivals) {
    if (q.age > 0.6 || q.gk) continue;
    if ((q.y - p.y) * dir > 0 && (q.y - p.y) * dir < 10 && Math.abs(q.x - p.x) < 3) return 0;
    margin = Math.min(margin, arrival(q, target) - time);
  }
  if (!Number.isFinite(margin)) return 0;
  return clamp((margin - 0.1) / 0.65, 0, 1) * clamp((p.a.pac + p.a.dri - 110) / 65, 0, 1);
}

// Estimate one more stride towards goal. Do not run into a sweeping keeper
// or treat an empty memory as an empty penalty area.
export function approach(p, rivals) {
  const d = p.s ? 105 - p.y : p.y;
  if (d < 76 || d >= 89 || Math.abs(p.x - 34) > 13) return 0;
  const keeper = rivals.find((r) => r.gk && r.age < 0.45);
  if (!keeper || Math.abs(keeper.y - (p.s ? 0 : 105)) > 6) return 0;
  const point = { x: p.x + (34 - p.x) * 0.17, y: p.y + (p.s ? -4 : 4) };
  const time = arrival(p, point) + 0.10 + (100 - p.a.dri) * 0.003;
  let edge = Infinity;
  for (const r of rivals) {
    if (r.age > 0.65) continue;
    if (dist(r, p) < 4 || dist(r, point) < 3) return 0;
    edge = Math.min(edge, arrival(r, point) - time);
  }
  return clamp((edge - 0.12) / 0.45, 0, 1);
}

// Discount only the extra metres of a speculative long ball. A clear lane
// with a reachable target retains its full value, including on counters.
export function usefulProgress(forward, length, space, read) {
  if (forward <= 0 || length <= 22) return forward;
  const late = clamp((space.ready - space.flight - 0.18) / 0.6, 0, 1);
  const closed = clamp(-Math.min(space.gap, space.window) / 0.5, 0, 1);
  return forward - Math.min(forward, length - 22) * read * Math.max(late, closed);
}

// When a beaten presser is still chasing and a covering player blocks
// the straight route, compare diagonal exits at two points along the run.
export function diagonalExit(p, rivals) {
  const dir = p.s ? -1 : 1;
  const seen = rivals.filter(q => q.age <= 0.4);
  if (!seen.some(q => !q.gk && (p.y-q.y)*dir > 1 && dist(p,q)<13) ||
      !seen.some(q => (q.y-p.y)*dir > 4 && (q.y-p.y)*dir < 11 && Math.abs(q.x-p.x)<3))
    return null;
  let best = null;
  for (const side of [-1,1]) {
    const x = p.x + side*6;
    if (x<3 || x>65) continue;
    let gap = Infinity;
    for (const f of [0.5,1]) {
      const spot = { x:p.x+side*6*f, y:p.y+dir*8*f };
      const time = arrival(p,spot);
      for (const q of seen) gap = Math.min(gap,arrival(q,spot)-time-q.age*.5);
    }
    const pace = clamp((gap-.12)/.5,0,1)*clamp((p.a.pac+p.a.dri-110)/65,0,1);
    const score = pace - Math.abs(x-34)*.008;
    if (pace>0 && (!best || score>best.score)) best={x,y:p.y+dir*8,pace,score};
  }
  return best;
}
