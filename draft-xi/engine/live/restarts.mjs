import { clamp, dist, HZ } from './physics.mjs';
import { inArea } from './finishing.mjs';

export function resetPlay(w) {
  w.owner =
    w.action =
    w.duel =
    w.link =
    w.shot =
    w.receiver =
    w.crossRuns =
    w.reboundAt =
    w.groundPassAt =
      null;
  w.cushion = 0;
  w.held = false;
  w.offside = [];
  w.directRestart = null;
  Object.assign(w.ball, { vx: 0, vy: 0, vz: 0, z: 0, curve: 0 });
  for (const p of w.active) {
    p.jump = null;
    p.memory = [];
    p.detour = null;
  }
}

export function award(e, b, last) {
  const left = b.x < 34,
    bottom = b.y < 52.5;
  const end = bottom ? 0 : 105;
  if (e.kind === 'goal') return { kind: 'kickoff', side: 1 - e.side, spot: { x: 34, y: 52.5 } };
  if (e.kind === 'offside' || e.kind === 'doubleTouch')
    return { kind: 'indirect', side: 1 - last, spot: { x: clamp(b.x, 0, 68), y: clamp(b.y, 0, 105) } };
  if (e.line === 'x')
    return { kind: 'throwIn', side: 1 - last, spot: { x: left ? 0 : 68, y: clamp(b.y, 0, 105) } };
  const defending = bottom ? 0 : 1;
  if (last === defending)
    return { kind: 'corner', side: 1 - last, spot: { x: left ? 0.35 : 67.65, y: bottom ? 0.35 : 104.65 } };
  return { kind: 'goalKick', side: defending, spot: { x: left ? 25 : 43, y: end + (bottom ? 5.5 : -5.5) } };
}
const nearest = (list, point) => list.slice().sort((a, b) => dist(a, point) - dist(b, point));
const locate = (p, x, y, job = 'wait') =>
  (p.goal = { x: clamp(x, 0, 68), y: clamp(y, 0, 105), pace: 0.93, job });

export function restartAt(w, e, last) {
  const { kind, side, spot } = award(e, w.ball, last);
  resetPlay(w);
  const team = w.teams[side],
    other = w.teams[1 - side],
    dir = side ? -1 : 1,
    goalY = side ? 0 : 105;
  const field = team.filter((p) => !p.gk);
  const taker = kind === 'goalKick' ? team.find((p) => p.gk) : nearest(field, spot)[0];
  const mates = nearest(
    field.filter((p) => p !== taker),
    spot,
  );
  const r = (w.restart = { kind, side, spot, taker, dir, goalY, start: w.tick, open: true, reason: e.kind });
  w.side = side;
  w.events.push({ tick: w.tick, kind, player: taker.id, side, ...spot });
  for (const p of w.active) locate(p, p.x, p.y);
  const inward = spot.x < 34 ? 1 : -1;
  if (kind === 'kickoff') {
    for (const p of w.active) {
      const depth = p.gk ? 3 : clamp(0.48 * p.base.y, 8, 42);
      locate(p, p.s ? 68 - p.base.x : p.base.x, p.s ? 105 - depth : depth);
    }
    r.target = mates[0];
    locate(r.target, 40, 52.5 - dir * 5);
  } else if (kind === 'corner') {
    const centre = { x: 34, y: goalY - dir * 9 };
    const runners = nearest(mates, centre).slice(0, 4);
    const markers = nearest(
      other.filter((p) => !p.gk),
      centre,
    );
    for (const [i, p] of runners.entries()) {
      const x = 34 + inward * [-4, 0, 5, -1][i],
        y = goalY - dir * [8, 10, 8, 16][i];
      locate(p, x, y, 'runner');
      locate(markers[i], x + inward * 0.75, y - dir * 1.15, 'mark');
    }
    locate(
      other.find((p) => p.gk),
      34 - inward,
      goalY - dir * 1.5,
      'guard',
    );
    r.target = runners.slice(0, 3).sort((a, b) => b.a.hed - a.a.hed)[0];
  } else if (kind === 'goalKick') {
    for (const p of other) if (inArea(taker, p)) locate(p, p.x, side ? 86 : 19);
    locate(mates[0], spot.x < 34 ? 14 : 54, side ? 91 : 14, 'outlet');
    locate(mates[1], spot.x < 34 ? 46 : 22, side ? 88 : 17, 'outlet');
  } else if (kind === 'throwIn') {
    const along = spot.y > 94 ? -1 : spot.y < 11 ? 1 : dir;
    locate(mates[0], spot.x + inward * 6, spot.y + along * 7, 'outlet');
    locate(mates[1], spot.x + inward * 12, clamp(spot.y - along * 6, 3, 102), 'outlet');
  }
  locate(taker, spot.x, spot.y, 'taker');
  const radius = kind === 'throwIn' ? 2 : 9.15;
  for (const p of w.active) {
    if (p === taker) continue;
    const g = p.goal;
    if (p.s !== side && kind !== 'goalKick' && dist(g, spot) < radius + 0.8) {
      locate(p, spot.x + inward * (radius + 1.5), g.y);
    } else if (dist(g, spot) < 2) locate(p, spot.x + inward * 3, g.y);
  }
  r.options = mates;
}

export function resume(w, r) {
  const { spot, taker, kind, side } = r;
  const elapsed = w.tick - r.start;
  if (kind === 'kickoff' && w.active.some((p) => p !== taker && (p.s ? p.y < 52.5 : p.y > 52.5))) return;
  for (const q of w.teams[1 - side]) {
    if (kind === 'goalKick' ? inArea(taker, q) : dist(q, spot) < (kind === 'throwIn' ? 2 : 9.15)) return;
  }
  const candidates = r.options.filter((p) => !r.target || p === r.target);
  const cost = (p) => dist(p, spot) - 1.35 * Math.min(9, ...w.teams[1 - side].map((q) => dist(q, p)));
  const target = candidates
    .filter(
      (p) => dist(p, spot) > 2 && (kind !== 'throwIn' || (dist(p, spot) <= 16 && Math.abs(p.x - spot.x) > 2)),
    )
    .sort((a, b) => cost(a) - cost(b))[0];
  if (!target) return;
  if (
    kind === 'corner' &&
    elapsed < 8 * HZ &&
    r.options.some((p) => p.goal.job === 'runner' && dist(p, p.goal) > 1.25)
  )
    return;
  if (kind === 'throwIn' && w.ball.z < 1.85) {
    w.ball.z = Math.min(1.85, w.ball.z + 0.1);
    return;
  }
  const length = dist(target, spot);
  const cross = kind === 'corner';
  return {
    kind: 'pass',
    restart: kind,
    to: target.id,
    x: target.x,
    y: target.y,
    runLead: 0,
    speed: cross ? 21 : kind === 'throwIn' ? clamp(length / 0.95, 8, 15) : clamp(10 + length * 0.32, 11, 24),
    skill: cross ? taker.a.cro : length > 23 ? taker.a.lp : taker.a.sp,
    pressure: 0,
    cross,
  };
}
