// Read-only planning. Convert to team-relative metres only when choosing shape.
import { arrival, clamp, dist, drag } from './physics.mjs';
import { known, pressureAt } from './perception.mjs';
const sign = (s) => (s ? -1 : 1);
const depth = (s, y) => (s ? 105 - y : y);
const aim = (x, y, pace, job) => ({ x: clamp(x, 1, 67), y: clamp(y, 0.6, 104.4), pace, job });
export function offsideLine(rivals, s) {
  return Math.max(52.5, rivals.map((p) => depth(s, p.y)).sort((a, b) => b - a)[1]);
}
export function beyond(q, b, line) {
  return depth(q.s, q.y) > Math.max(line, depth(q.s, b.y)) + 0.01;
}

// One hunter per team on a loose ball. A second defender screens the inside lane.
export function shape(w, s) {
  const team = w.teams[s],
    rival = w.teams[1 - s],
    t = w.tactics[s],
    b = w.ball;
  const attack = w.side === s,
    d = depth(s, b.y),
    line = offsideLine(rival, s);
  const counter = attack && t.onWin === 'counter' && w.tick - w.turnover < 300;
  const high = t.press === 'high',
    low = t.press === 'low';
  const target = { x: b.x + b.vx * 0.32, y: b.y + b.vy * 0.32 };
  const rank = team
    .filter((p) => !p.gk)
    .map((p) => [p, arrival(p, target) + (p.role === 'CB' && d > 28 ? 0.55 : 0)])
    .sort((a, b) => a[1] - b[1]);
  const hunt = !w.owner || (!attack && (d < (high ? 100 : low ? 38 : 66) || rank[0][1] < 1.05));
  return team.map((p) => {
    const wide = Math.abs(p.base.x - 34) > 19;
    if (p.gk) {
      const y = clamp(d * 0.17, 1, t.line === 'high' ? 15 : 10);
      const shot = !attack && !w.owner && b.vy * sign(s) < -3 && d < 25;
      const intercept = shot ? clamp((d - y) / Math.abs(b.vy), 0, 0.65) : 0;
      return aim(
        34 + clamp((b.x - 34) * (shot ? 1 : 0.22) + b.vx * intercept, -5, 5),
        depth(s, y),
        shot ? 1 : 0.65,
        'guard',
      );
    }
    if (p === w.owner) {
      const near = known(w, p, 1 - s)
        .filter((r) => dist(r, p) < 5 && depth(s, r.y) > d)
        .sort((a, b) => dist(a, p) - dist(b, p))[0];
      const avoid = near ? (near.x > p.x ? -1 : 1) * 3 : 0;
      return aim(
        p.x + (34 - p.x) * (d > 73 ? 0.32 : 0.08) + avoid,
        p.y + sign(s) * (w.action?.kind === 'shot' ? 1 : 7),
        w.action?.kind === 'pass' ? 0.24 : 0.43 + p.a.dri * 0.003,
        'carry',
      );
    }
    if (!w.owner && (p === rank[0][0] || p === w.receiver)) {
      // Find a reachable point along the rolling ball, accounting for braking.
      const speed = Math.hypot(b.vx, b.vy);
      let target = b;
      for (let i = 1; i <= 28; i++) {
        const time = Math.min(i * 0.1, speed / drag);
        const factor = time * (1 - (0.5 * drag * time) / (speed || 1));
        target = { x: b.x + b.vx * factor, y: b.y + b.vy * factor };
        if (
          arrival(p, target) <= time + 0.12 ||
          time >= speed / drag ||
          target.x < 0 ||
          target.x > 68 ||
          target.y < 0 ||
          target.y > 105
        )
          break;
      }
      return aim(target.x, target.y, 1, 'race');
    }
    if (!attack) {
      if (hunt && p === rank[0][0]) return aim(target.x, target.y, high ? 1 : low ? 0.79 : 0.91, 'press');
      if (hunt && p === rank[1][0]) return aim(b.x * 0.72 + 34 * 0.28, depth(s, d - 5), 0.87, 'cover');
      const base = clamp(d * 0.67 - 5 + (t.line === 'high' ? 9 : t.line === 'low' ? -8 : 0), 5, 51);
      const y = base + (p.def.y - 26) * 0.64;
      const width = t.closed === 'centre' ? 0.54 : t.closed === 'wings' ? 0.88 : 0.7;
      const x = 34 + (p.def.x - 34) * width + (b.x - 34) * 0.36;
      // Track the dangerous runner on this shoulder without abandoning the block.
      const mark = known(w, p, 1 - s)
        .filter((q) => Math.abs(q.x - x) < 7 && Math.abs(depth(s, q.y) - y) < 8)
        .sort((a, b) => depth(s, a.y) - depth(s, b.y))[0];
      const k = mark ? clamp((p.a.mar - 25) / 100, 0.1, 0.68) : 0;
      return aim(
        x + ((mark?.x ?? x) - x) * k,
        depth(s, y + ((mark ? depth(s, mark.y) - 2 : y) - y) * k),
        0.84,
        'screen',
      );
    }
    const wing = t.direction === 'wings',
      short = t.passing === 'short';
    const overlap = wide && (p.role === 'LB' || p.role === 'RB') && (b.x - 34) * (p.base.x - 34) > 0;
    const run = p.base.y > 79 && (counter || d > 53) && line - d < 27;
    const x =
      34 + (p.base.x - 34) * (wing ? 1.12 : short ? 0.74 : 0.95) + (b.x - 34) * (short ? 0.31 : 0.13);
    const y = clamp(
      d * 0.69 + (p.base.y - 54) * (short ? 0.57 : 0.79) + 14 + (overlap && wing ? 13 : 0),
      5,
      98,
    );
    const behind = Math.max(d, line);
    return aim(
      x,
      depth(s, run ? Math.min(99, behind - 1.4 + p.a.posn * 0.009) : Math.min(y, behind - 1)),
      run || (overlap && wing) ? 1 : 0.72,
      run ? 'run' : overlap && wing ? 'overlap' : 'support',
    );
  });
}

// Test interception along the whole corridor instead of comparing endpoint distances.
export function margin(p, target, rivals, speed) {
  const length = dist(p, target);
  let gap = 5;
  for (const r of rivals) {
    const u = clamp(
      ((r.x - p.x) * (target.x - p.x) + (r.y - p.y) * (target.y - p.y)) / (length * length || 1),
      0.1,
      1,
    );
    for (const f of [u, Math.min(1, u + 0.15), 1]) {
      const point = { x: p.x + (target.x - p.x) * f, y: p.y + (target.y - p.y) * f };
      const time = (speed - Math.sqrt(Math.max(0, speed * speed - 2 * drag * length * f))) / drag;
      gap = Math.min(gap, arrival(r, point) - time - 0.18);
    }
  }
  return gap;
}
export function decide(w, p) {
  const s = p.s,
    t = w.tactics[s],
    rivals = known(w, p, 1 - s),
    d = depth(s, p.y);
  const pressure = pressureAt(p, rivals);
  const goalDist = Math.hypot(105 - d, 34 - p.x),
    line = rivals.length >= 2 ? offsideLine(rivals, s) : 105;
  const rush = t.tempo === 'fast' || (t.onWin === 'counter' && w.tick - w.turnover < 300);
  const candidates = [
    {
      kind: 'carry',
      score: w.held ? -100 : 3.4 + p.a.dri * 0.025 - pressure * 6 + (t.finishing === 'dribble' ? 2 : 0),
    },
  ];
  if (goalDist < (t.finishing === 'long' ? 32 : 25) && d < 104) {
    const skill = goalDist > 18 ? p.a.lon : p.a.fin;
    const keeper = rivals.find((r) => r.gk);
    candidates.push({
      kind: 'shot',
      x: 34 + ((keeper?.x ?? p.x) >= 34 ? -2.65 : 2.65),
      y: depth(s, 106),
      speed: 19 + skill * 0.1,
      skill,
      score:
        16 -
        goalDist * 0.54 +
        (skill - 70) * 0.06 -
        Math.abs(34 - p.x) * 0.24 +
        (t.finishing === 'long' ? 3 : 0),
    });
  }
  for (const q of known(w, p, s)) {
    if (q === p || beyond(q, w.ball, line)) continue;
    const len = dist(p, q);
    if (len < 3 || len > 16 + p.a.vis * 0.42) continue;
    const forward = depth(s, q.y) - d;
    const through = q.running && forward > 3;
    const lead = Math.max(0, Math.min(1.25, len / 16) - q.age);
    const x = clamp(q.x + q.vx * lead, 2.3, 65.7);
    const y = clamp(
      q.y + q.vy * lead + (through ? sign(s) * (t.finishing === 'through' ? 6 : 3) : 0),
      1,
      104,
    );
    const speed = clamp(10 + len * 0.32, 11, 25);
    const gap = margin(p, { x, y }, rivals, speed);
    const wide = Math.abs(q.x - 34) > 17;
    const fav =
      t.direction === 'wings'
        ? wide
        : t.direction === 'centre'
          ? !wide
          : t.direction === 'left'
            ? (q.x - 34) * sign(s) < -12
            : t.direction === 'right'
              ? (q.x - 34) * sign(s) > 12
              : false;
    const cross =
      t.finishing === 'cross' &&
      d > 76 &&
      Math.abs(p.x - 34) > 15 &&
      Math.abs(x - 34) < 12 &&
      depth(s, y) > 81;
    const score =
      3 +
      forward * (rush ? 0.39 : t.tempo === 'patient' ? 0.13 : 0.26) +
      clamp(gap, -1, 0.65) * (t.creativity === 'high' ? 3 : 5) +
      (fav ? 3 : 0) +
      (cross ? 6 : 0) +
      (through && t.finishing === 'through' ? 2 : 0) -
      len * (t.passing === 'short' ? 0.17 : t.passing === 'long' ? -0.04 : 0.06) +
      (q.id === w.previous?.id ? -2 : 0) -
      q.age * 1.8 +
      pressure * 2;
    candidates.push({
      kind: 'pass',
      to: q.id,
      seenAgo: q.age,
      runLead: through ? sign(s) * (t.finishing === 'through' ? 6 : 3) : 0,
      x,
      y,
      speed,
      skill: cross ? p.a.cro : len > 23 ? p.a.lp : p.a.sp,
      score,
      gap,
      through,
      cross,
    });
  }
  return { ...candidates.sort((a, b) => b.score - a.score)[0], pressure };
}
