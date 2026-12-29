import { applyRuns } from './combinations.mjs';
import { arrival, clamp, dist } from './physics.mjs';
import { farOutlet } from './control-map.mjs';
import { runValue } from './space.mjs';
import { known } from './perception.mjs';

const back = (p) => ['LB', 'RB', 'LWB', 'RWB'].includes(p.role);
const mid = (p) => ['DM', 'CM', 'AM', 'LM', 'RM'].includes(p.role);
const sign = (s) => (s ? -1 : 1);
const depth = (s, y) => (s ? 105 - y : y);
// Equal geometric alternatives retain their stable candidate order. Tiny differences
// in floating-point distances must not flip the selected side of a passing lane.
function best(list, score) {
  let winner = null,
    value = -Infinity;
  for (const item of list) {
    const rank = Math.round(score(item) * 1e6);
    if (rank > value) {
      value = rank;
      winner = item;
    }
  }
  return winner;
}

// Choose cover relative to our own goal, not the next closest player to the ball.
export function coverFor(w, s, press) {
  const b = w.ball,
    d = depth(s, b.y);
  const target = { x: b.x + clamp((34 - b.x) * 0.34, -6, 6), y: depth(s, Math.max(1, d - 5.5)) };
  const choices = w.teams[s].filter((p) => !p.gk && p !== press);
  const p = best(
    choices,
    (q) =>
      -arrival(q, target) -
      Math.max(0, depth(s, q.y) - d) * 0.14 +
      q.a.mar * 0.008 +
      (q.goal.job === 'cover' ? 0.45 : 0),
  );
  return { p, target };
}

// Allocate marks once. A defender may track only a recently observed opponent.
export function assignMarks(w, s, goals) {
  const pairs = [];
  for (const p of w.teams[s]) {
    const g = goals[p.i];
    if (g.job !== 'screen') continue;
    for (const q of known(w, p, 1 - s)) {
      if (q.gk || q.id === w.owner?.id || q.age > 0.85) continue;
      const d = dist(q, g);
      if (d > 12) continue;
      const continuity = p.goal.mark === q.id ? 3 : 0;
      const danger = (q.running ? 3 : 0) + clamp((35 - depth(s, q.y)) * 0.13, 0, 4);
      pairs.push({ p, q, g, score: danger + continuity - d * 0.6 - dist(p, q) * 0.35 - q.age * 2 });
    }
  }
  const taken = new Set();
  for (const { p, q, g } of pairs.sort((a, b) => b.score - a.score)) {
    if (g.mark != null || taken.has(q.id)) continue;
    taken.add(q.id);
    g.mark = q.id;
    const k = clamp(0.2 + p.a.mar * 0.006 + (q.running ? 0.12 : 0) - 0.24 * q.age, 0.2, 0.91);
    g.x += (q.x + clamp((34 - q.x) * 0.09, -1, 1) - g.x) * k;
    g.y = clamp(g.y + (q.y - sign(s) * 1.6 - g.y) * k, 1, 104);
    g.pace = q.running ? 0.96 : 0.84;
  }
  return goals;
}

function clearance(p, point, opponents) {
  let gap = 10;
  for (const q of opponents) {
    const dx = point.x - p.x,
      dy = point.y - p.y;
    const u = clamp(((q.x - p.x) * dx + (q.y - p.y) * dy) / (dx * dx + dy * dy || 1), 0.2, 1);
    gap = Math.min(gap, Math.hypot(q.x - p.x - u * dx, q.y - p.y - u * dy));
  }
  return gap;
}

// Find two non-collinear outlets. The first can move inside, the second stays behind the ball.
function outlets(w, s, goals, free, limit) {
  const b = w.ball,
    d = depth(s, b.y);
  const radius = w.tactics[s].passing === 'short' ? 11 : 13;
  const chosen = [];
  for (const advance of [1, -1]) {
    let option;
    for (const p of free) {
      if (!mid(p) || chosen.includes(p) || dist(p, b) > 32) continue;
      const opponents = known(w, p, 1 - s);
      for (const dir of [-1, 1])
        for (const lateral of [0.55, 0.89]) {
          const x = b.x + dir * lateral * radius;
          const y = d + advance * radius * Math.sqrt(1 - lateral * lateral);
          if (x < 3 || x > 65 || y < 5 || y > limit || y > 99) continue;
          const point = { x, y: depth(s, y) };
          if (dist(p, point) > 23) continue;
          const first = chosen.length ? goals[chosen[0].i] : null;
          const angle = first
            ? Math.abs((first.x - b.x) * (point.y - b.y) - (first.y - b.y) * (point.x - b.x)) /
              (radius * radius)
            : 0;
          if (first && angle < 0.58) continue;
          const score =
            angle * 4 +
            runValue(b, p, point, opponents) +
            Math.min(5, clearance(b, point, opponents)) * 0.7 -
            dist(p, point) * 0.58 -
            dist(goals[p.i], point) * 0.22 +
            (p.role === 'DM' ? -advance * 2 : 0) +
            (p.goal.job === 'outlet' ? 1 : 0);
          if (!option || score > option.score + 1e-6) option = { score, p, point };
        }
    }
    if (option) {
      const { p, point } = option;
      goals[p.i] = { ...point, pace: 0.91, job: 'outlet' };
      chosen.push(p);
    }
  }
}

export function coordinate(w, s, goals, line, counter) {
  const b = w.ball,
    d = depth(s, b.y),
    t = w.tactics[s];
  const limit = Math.min(100, Math.max(d, line) - 1);
  const free = w.teams[s].filter((p) => goals[p.i].job === 'support');
  if (d < 44 && !counter) return goals;
  const flank = Math.sign(b.x - 34);
  const same = (p) => (p.base.x - 34) * flank > 0;
  const wing =
    t.direction === 'wings' || (flank * sign(s) > 0 ? t.direction === 'right' : t.direction === 'left');
  const fb = free.find((p) => same(p) && back(p));
  const wide = free.find((p) => same(p) && p.base.y > 74 && Math.abs(p.base.x - 34) > 17);
  const set = (p, x, y, job, pace) => {
    goals[p.i] = { x: clamp(x, 2, 66), y: depth(s, clamp(y, 3, limit)), job, pace };
  };
  if (fb && wing && Math.abs(b.x - 34) > 9 && d < 91 && d - depth(s, fb.y) < 24) {
    set(fb, 34 + flank * 30, d + 15, 'overlap', 1);
    if (wide) set(wide, 34 + flank * 16, d + 8, 'inside', 0.87);
    const anchor =
      free.find((p) => p.role === 'DM') ||
      best(
        free.filter((p) => p.role === 'CM'),
        (p) => -depth(s, p.y),
      );
    if (anchor) set(anchor, 34 + flank * 13, d - 10, 'balance', 0.82);
    const far = free.find((p) => back(p) && !same(p));
    if (far) set(far, 34 - flank * 13, d - 16, 'balance', 0.82);
  }
  const spare = () => free.filter((p) => goals[p.i].job === 'support');
  if ((counter || d > 53) && line - d < 29 && d < 97) {
    const front = spare().filter((p) => p.base.y > 74 && dist(p, b) < 42);
    const runner = best(
      front,
      (p) =>
        p.a.posn * 0.11 +
        p.a.pac * 0.04 -
        Math.abs(depth(s, p.y) - limit) * 0.32 -
        Math.abs(p.x - b.x) * 0.18 +
        (p.goal.job === 'run' ? 4 : 0),
    );
    if (runner) {
      const rivals = known(w, runner, 1 - s);
      const point = best(
        [-8, -4, 4, 8].map((dx) => ({ x: clamp(runner.base.x + dx, 5, 63), y: depth(s, limit) })),
        (q) =>
          runValue(b, runner, q, rivals) +
          Math.min(7, clearance(b, q, rivals)) * 0.62 -
          0.24 * dist(q, runner) -
          0.12 * dist(q, runner.goal) -
          0.13 * Math.abs(q.x - 34),
      );
      set(runner, point.x, limit - (100 - runner.a.posn) * 0.027, 'run', 1);
      const decoy = best(
        front.filter((p) => p !== runner && known(w, p, 1 - s).some((q) => dist(p, q) < 6)),
        (p) => p.a.posn,
      );
      if (decoy) {
        const side = decoy.x > point.x ? 1 : -1;
        set(decoy, point.x + side * 14, limit - 6, 'decoy', 0.9);
      }
    }
  }
  if (w.owner) outlets(w, s, goals, spare(), limit);
  // When the wide player carries, make the inside midfielder an immediate diagonal outlet.
  if (wing && Math.abs(b.x - 34) > 18 && d < 90) {
    const link = best(
      free.filter((p) => p.role === 'CM' && same(p)),
      (p) => -dist(p, b),
    );
    if (link && goals[link.i].job !== 'balance') {
      const rivals = known(w, link, 1 - s);
      const point = best(
        [-9, -3, 4].map((dy) => ({ x: b.x - 11 * flank, y: depth(s, Math.min(limit, d + dy)) })),
        (q) =>
          runValue(b, link, q, rivals) +
          Math.min(5, clearance(b, q, rivals)) * 0.45 -
          dist(link, q) * 0.28 -
          dist(link.goal, q) * 0.14,
      );
      set(link, point.x, depth(s, point.y), 'outlet', 0.95);
    }
  }
  if (Math.abs(b.x - 34) > 11 && d < 88) {
    for (const p of spare()) {
      if (same(p) || p.base.y < 73 || Math.abs(p.base.x - 34) < 17) continue;
      goals[p.i] = farOutlet(b, p, goals[p.i], limit, known(w, p, 1 - s), [p, ...known(w, p, s)]);
    }
  }
  applyRuns(w, s, goals, limit);
  // Reserve lanes in tactical priority order. Never displace a player racing for the ball.
  const fixed = [],
    priority = [
      'race',
      'carry',
      'overlap',
      'balance',
      'oneTwo',
      'thirdMan',
      'run',
      'inside',
      'outlet',
      'decoy',
      'wideOutlet',
      'support',
    ];
  for (const job of priority)
    for (const g of goals) {
      if (g.job !== job) continue;
      if (job !== 'race' && job !== 'carry' && fixed.some((q) => dist(q, g) < 6)) {
        const candidates = [];
        for (const dx of [0, -6, 6, -10, 10])
          for (const dy of job === 'decoy' ? [0, -6] : [0, -6, 6]) {
            const q = { x: g.x + dx, y: g.y + dy * sign(s) };
            if (q.x >= 2 && q.x <= 66 && depth(s, q.y) >= 3 && depth(s, q.y) <= limit) candidates.push(q);
          }
        const spot = best(
          candidates,
          (q) => Math.min(6, ...fixed.map((r) => dist(r, q))) * 10 - dist(q, g),
        );
        if (spot) Object.assign(g, spot);
      }
      fixed.push(g);
    }
  return goals;
}
