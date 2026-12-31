import { clamp, dist, HZ } from './physics.mjs';
import { known } from './perception.mjs';
import { runValue } from './space.mjs';
import { runDelay } from './chemistry.mjs';

// A short pass opens a window for runs. No destination is reserved for the next kick.
export function linkPlay(w, p, a, length) {
  if (
    a.kind !== 'pass' ||
    a.cross ||
    length > 22 ||
    length < 4 ||
    p.gk ||
    w.receiver.gk ||
    w.offside.includes(w.receiver)
  )
    return null;
  const sign = p.s ? -1 : 1;
  if ((p.s ? 105 - p.y : p.y) < 43) return null;
  const pivot = { x: a.x, y: a.y };
  const runs = [];
  for (const job of ['oneTwo', 'thirdMan']) {
    let best = null,
      value = -Infinity;
    for (const q of w.teams[p.s]) {
      if (
        (p === q) !== (job === 'oneTwo') ||
        q === w.receiver ||
        q.gk ||
        q.base.y < 50 ||
        q.role === 'DM' ||
        dist(q, pivot) > 19
      )
        continue;
      const rivals = known(w, q, 1 - p.s);
      for (const dx of [-5, 0, 5]) {
        const point = { x: clamp(q.x + dx, 3, 65), y: clamp(q.y + sign * 9, 5, 100) };
        const forward = sign * (point.y - pivot.y);
        if (
          forward < 2 ||
          forward > 16 ||
          dist(point, pivot) < 6 ||
          runs.some((r) => dist(r.point, point) < 10)
        )
          continue;
        const score =
          runValue(pivot, q, point, rivals) -
          0.08 * dist(point, pivot) +
          q.a.posn * 0.016 -
          Math.abs(dx) * 0.05;
        if (score > 0 && Math.round(score * 1e6) > value) {
          value = Math.round(score * 1e6);
          best = { id: q.id, origin: { x: q.x, y: q.y }, point, job };
        }
      }
    }
    if (best) runs.push(best);
  }
  return {
    pivot: w.receiver.id,
    start: w.tick,
    until: w.tick + Math.ceil(HZ * (length / a.speed + 1.25)),
    runs,
  };
}

export function applyRuns(w, s, goals, limit) {
  const link = w.link;
  if (!link || w.side !== s) return;
  for (const r of link.runs) {
    const p = w.players[r.id];
    if (['balance', 'race', 'carry', 'overlap'].includes(goals[p.i].job)) continue;
    if (w.tick - link.start < runDelay(p, link.pivot, r.job)) continue;
    const y = s ? Math.max(105 - limit, r.point.y) : Math.min(limit, r.point.y);
    if ((y - p.y) * (s ? -1 : 1) < 0.5) continue;
    goals[p.i] = { x: r.point.x, y, pace: 1, job: r.job };
  }
}

export function combination(w, p, q, space) {
  if (w.link?.pivot !== p.id || q.age > 0.38 || space.gap < 0.02 || space.window < 0 || space.risk > 0.22)
    return;
  const run = w.link.runs.find((r) => r.id === q.id);
  const sign = p.s ? -1 : 1;
  if (
    !run ||
    q.job !== run.job ||
    w.tick - q.age * HZ < w.link.start ||
    sign * q.vy < 1.6 ||
    sign * (q.y - run.origin.y) < 1.4 ||
    sign * (q.y - p.y) < -1
  )
    return;
  return run.job;
}
