// One coarse field per passing decision, finer evaluation only for reachable destinations.
// All inputs are observations belonging to a single player.
import { arrival, clamp, dist, top, accel, travelTime } from './physics.mjs';
import { opportunity } from './space.mjs';

const COLS = 9,
  ROWS = 15;
export const grid = Object.freeze(
  Array.from({ length: COLS * ROWS }, (_, i) =>
    Object.freeze({
      x: (68 * ((i % COLS) + 0.5)) / COLS,
      y: (105 * (Math.floor(i / COLS) + 0.5)) / ROWS,
    }),
  ),
);
const ageCost = (q) => Math.min(0.6, q.age || 0) * 0.5;
export function controlAt(point, team, rivals) {
  let first = Infinity,
    defence = Infinity,
    id = null;
  for (const p of team) {
    const t = arrival(p, point) + ageCost(p);
    if (t < first) {
      first = t;
      id = p.id;
    }
  }
  for (const r of rivals) defence = Math.min(defence, arrival(r, point) - ageCost(r));
  // Unobserved opposition is unknown, not a guarantee of free space.
  const advantage = Number.isFinite(first) && Number.isFinite(defence) ? clamp(defence - first, -3, 3) : 0;
  return { id, advantage };
}
// Compute each runner's constants once per decision. A positive margin means
// that a known teammate is projected to get there before any observed opponent.
export function field(team, rivals) {
  const size = grid.length;
  const result = new Float64Array(size);
  if (!team.length || !rivals.length) return result;
  const own = new Float64Array(size).fill(Infinity);
  const defence = new Float64Array(size).fill(Infinity);
  for (const side of [team, rivals]) {
    const times = side === team ? own : defence;
    for (const p of side) {
      const speed = top(p.a, p.fatigue),
        acceleration = accel(p.a, p.fatigue),
        delay = (side === team ? 1 : -1) * ageCost(p);
      for (let i = 0; i < size; i++) {
        const cell = grid[i];
        const t = travelTime(cell.x - p.x, cell.y - p.y, p.vx, p.vy, speed, acceleration) + delay;
        if (t < times[i]) times[i] = t;
      }
    }
  }
  for (let i = 0; i < size; i++) result[i] = clamp(defence[i] - own[i], -3, 3);
  return result;
}
export function roomAhead(map, point, s) {
  const col = s
    ? COLS - 1 - clamp(Math.floor(((68 - point.x) * COLS) / 68), 0, COLS - 1)
    : clamp(Math.floor((point.x * COLS) / 68), 0, COLS - 1);
  const row = s
    ? ROWS - 1 - clamp(Math.floor(((105 - point.y) * ROWS) / 105), 0, ROWS - 1)
    : clamp(Math.floor((point.y * ROWS) / 105), 0, ROWS - 1);
  let gain = 0,
    total = 0;
  for (let dy = 0; dy <= 2; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = col + dx,
        y = row + (s ? -dy : dy);
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
      const k = (dx === 0 ? 2 : 1) * (3 - dy);
      gain += clamp(map[y * COLS + x], -1, 1) * k;
      total += k;
    }
  return gain / total;
}

export function switchValue(p, q, target, rivals, map, space, t) {
  if (
    Math.abs(p.x - 34) < 10 ||
    (p.x - 34) * (q.x - 34) >= 0 ||
    Math.abs(target.x - p.x) < 30 ||
    Math.abs(target.x - 34) < 13 ||
    q.gk ||
    q.age > 0.85 ||
    space.window < 0.25 ||
    space.gap < 0.08 ||
    space.risk > 0.05
  )
    return 0;
  const nearby = rivals.filter((r) => dist(r, p) < 17 && (r.x - 34) * (p.x - 34) > 0).length;
  if (nearby < 2) return 0;
  const improvement = roomAhead(map, target, p.s) - roomAhead(map, p, p.s);
  const execution = clamp((p.a.lp + p.a.vis - 95) / 80, 0, 1);
  const plan = t.passing === 'short' ? 0.4 : t.direction === 'wings' ? 1.15 : 1;
  return plan * execution * clamp(improvement, 0, 1.25) * Math.min(6, nearby * 1.6);
}

// An unassigned far-side wide player holds width or moves into an adjacent outlet.
// Inspect only nearby cells in the runner's own field to avoid sharing the passer's vision.
export function farOutlet(ball, p, goal, limit, rivals, team) {
  if (!rivals.length) return goal;
  let best = goal,
    bestScore = -Infinity;
  for (const cell of grid) {
    if ((cell.x - 34) * (p.base.x - 34) <= 0 || Math.abs(cell.x - 34) < 15) continue;
    const depth = p.s ? 105 - cell.y : cell.y;
    if (depth > limit || dist(cell, goal) > 14 || dist(p, cell) > 16) continue;
    const { id, advantage } = controlAt(cell, team, rivals);
    if (id !== p.id || advantage < 0.25) continue;
    const d = dist(ball, cell);
    const space = opportunity(ball, p, cell, rivals, clamp(10 + 0.32 * d, 11, 25), true);
    const score =
      space.value +
      advantage -
      space.risk * 3 -
      dist(cell, goal) * 0.2 -
      dist(p, cell) * 0.1 -
      dist(p.goal, cell) * 0.09;
    if (score > bestScore + 1e-6) {
      bestScore = score;
      best = cell;
    }
  }
  if (bestScore <= 0) return goal;
  return { x: best.x, y: best.y, job: 'wideOutlet', pace: 0.8 };
}
