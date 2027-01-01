import { clamp, HZ } from './physics.mjs';
import { passAdaptation } from './chemistry.mjs';

// Only observed defenders count. This changes pass selection, never accuracy or the result.
export function outlet(t, rivals, pressure, line, forward, len, through, x, y, side) {
  if (!rivals.length || forward < -4) return 0;
  let nearest = Infinity;
  for (const r of rivals) nearest = Math.min(nearest, (r.x - x) ** 2 + (r.y - y) ** 2);
  const free = clamp((Math.sqrt(nearest) - 2) / 5, 0, 1);
  const relief = t.passing === 'short' && len < 14 ? pressure * 1.5 : 0;
  const flank =
    t.direction === 'wings' && len < 28 && forward > 0 ? clamp((Math.abs(x - 34) - 17) / 10, 0, 1) : 0;
  const behind =
    t.onWin === 'counter' && through && (side ? 105 - y : y) > line ? 1.8 * clamp((90 - line) / 22, 0, 1) : 0;
  return free * Math.max(relief, flank, behind);
}

// Reward space gained beyond an observed press only when the pass can arrive.
// A crowded central block also makes a free lateral outlet useful.
export function escapeValue(p, q, target, rivals, space, service) {
  if (q.gk || q.age > 0.6 || !rivals.length) return 0;
  const dir = p.s ? -1 : 1;
  const gain = (target.y - p.y) * dir;
  if (gain < -5) return 0;
  const depth = p.s ? 105 - p.y : p.y;
  const read = clamp((p.a.vis + service - 90) / 90, 0, 1) * (1 - q.age);
  let passed = 0, central = 0, closing = false, blocked = false;
  for (const r of rivals) {
    if (r.gk || r.age > 0.6) continue;
    const ahead = (r.y - p.y) * dir;
    const dx = p.x - r.x, dy = p.y - r.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 4 || (distance < 8 && dx * r.vx + dy * r.vy > 2 * distance)) closing = true;
    if (ahead >= -1 && ahead < 10 && ahead + 3 < gain && Math.abs(r.x - p.x) < 10) passed++;
    if (ahead > 0 && ahead < 9 && Math.abs(dx) < 3) blocked = true;
    if (ahead > 0 && ahead < 18 && Math.abs(r.x - 34) < 12) central++;
  }
  const safe = clamp(space.window / 0.55, 0, 1) * clamp(space.gap / 0.24, 0, 1) * (1 - space.risk);
  const width = depth > 58 && depth < 80 && blocked && central >= 3 && Math.abs(p.x - 34) < 13
    ? clamp((Math.abs(target.x - 34) - 14) / 10, 0, 1) * 3 : 0;
  // One committed marker can also leave a lane for a runner. Check
  // cover between the reception and the next eight metres of the run.
  if (closing && passed === 1 && depth < 65 && gain > 6 && q.running && q.vy * dir > 1 && q.age < 0.4) {
    let clearance = 8;
    for (const r of rivals) {
      if (r.age > 0.6) continue;
      const along = (r.y - target.y) * dir;
      clearance = Math.min(clearance, Math.hypot(r.x - target.x, along - clamp(along, 0, 8)));
    }
    const run = clamp((clearance - 3) / 5, 0, 1) * clamp(q.vy * dir / 6, 0, 1);
    return read * safe * Math.max(width, 2.4 * run);
  }
  if (!closing || passed < 2 || (!q.running && space.window < 0.7)) return read * safe * width;
  const escape = depth < 65 ? Math.min(3, passed) * 1.6 : 0;
  return read * safe * Math.max(width, escape);
}

// Time left before the observed runner crosses the line. A delayed pass
// still goes through normal offside adjudication at the instant of release.
export function releaseWindow(p, q, line, space, service) {
  const dir = p.s ? -1 : 1;
  const speed = q.vy * dir;
  const distance = line - (p.s ? 105 - q.y : q.y);
  if (q.age > 0.3 || !q.running || speed <= 1 || distance < 0 || line >= 80 ||
      space.gap <= 0 || space.risk > 0.15 || space.window < 0.1) return 0;
  const urgency = clamp(1 - distance / (speed * 0.65), 0, 1);
  return urgency * clamp((service + p.a.vis + p.a.ft - 165) / 105, 0, 1) * (1 - q.age);
}

export function composure(p, skill) {
  return clamp((0.45 * skill + 0.3 * p.a.vis + 0.25 * p.a.ft - 60) / 32, 0, 1);
}

// Use exactly the same preparation time during selection and execution.
export function kickTiming(p, a) {
  const angle = Math.atan2(a.y - p.y, a.x - p.x) - p.face;
  const turn = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
  const quick =
    (p.s ? 105 - p.y : p.y) < 60 && a.kind === 'pass' && !a.cross && a.pressure > 0.35 && a.seenAgo < 0.4
      ? a.pressure * composure(p, a.skill)
      : 0;
  const ticks = Math.max(5, Math.ceil((7 + turn * 8 + (100 - p.a.ft) * 0.12) * (1 - 0.55 * Math.max(quick, a.urgency ?? 0))) + passAdaptation(p, a));
  return { quick, ticks };
}

// A clear lane now may close while the passer turns to kick.
export function closingCost(p, a, space) {
  if (a.pressure <= 0.25 || a.seenAgo > 0.6 || a.cross || (p.s ? 105 - p.y : p.y) >= 60) return 0;
  const delay = kickTiming(p, a).ticks / HZ;
  const read = clamp((p.a.vis + a.skill - 110) / 70, 0, 1) * (1 - a.seenAgo);
  return read * a.pressure * 5 * clamp((delay - Math.min(space.window, space.gap)) / delay, 0, 1);
}

// The observed runner reaches the line after preparation but before a delayed kick.
export function beatsWait(p, pass, wait) {
  if (!pass.through || !pass.urgency || pass.seenAgo > 1 / HZ) return false;
  const { ticks } = kickTiming(p, pass);
  return ticks < pass.lineTicks && pass.lineTicks <= ticks + wait;
}
