import { clamp, dist, HZ } from './physics.mjs';
import { known, pressureAt } from './perception.mjs';

// A prepared first touch can move sideways into an observed opening. The
// predicted contact is local; no information from unseen defenders is used.
// Keep the natural touch unless the safer angle materially improves space.
export function touchDirection(w, p, opponents, direction, speed, control) {
  const close = opponents.filter(q => q.age <= 0.35 && dist(p, q) < 3.5);
  if (!close.length || control <= 0.1) return direction;
  const horizon = 0.22;
  const score = angle => {
    const x = w.ball.x + (p.vx + speed * Math.cos(angle)) * horizon;
    const y = w.ball.y + (p.vy + speed * Math.sin(angle)) * horizon;
    // A turn near the line must keep the whole ball on the pitch.
    if (x < 0.16 || x > 67.84 || y < 0.16 || y > 104.84) return -Infinity;
    return Math.min(...close.map(q =>
      Math.hypot(x - q.x - q.vx * horizon, y - q.y - q.vy * horizon)));
  };
  let best = direction, merit = score(direction);
  if (merit > 1.35) return direction;
  const range = control * Math.PI * 0.53;
  for (const fraction of [-1, -0.5, 0.5, 1]) {
    const offset = range * fraction, angle = direction + offset;
    // A difficult turn must buy space, not simply move away from goal.
    const value = score(angle) - 0.035 * Math.abs(offset) / Math.max(0.2, control);
    if (value > merit + 0.035) {
      best = angle;
      merit = value;
    }
  }
  return best;
}

// Incoming relative velocity, angle and pressure determine how much momentum survives.
export function firstTouch(w, p) {
  const b = w.ball;
  const dx = b.vx - p.vx,
    dy = b.vy - p.vy,
    speed = Math.hypot(dx, dy);
  const opponents = known(w, p, 1 - p.s);
  const pressure = pressureAt(p, opponents);
  const facing = -(dx * Math.cos(p.face) + dy * Math.sin(p.face)) / (speed || 1);
  // With time to set, draw the foot back into a hard incoming pass.
  // A blind-side interception or a bouncing ball gives no such preparation.
  const setup =
    w.receiver === p && w.groundPassAt != null && b.z < 0.1
      ? clamp((w.tick - w.groundPassAt - 0.75 * HZ) / (0.75 * HZ), 0, 1)
      : 0;
  const cushion = setup * Math.max(0, facing) * (1 - pressure) * (p.a.ft / 100) * 5;
  const load =
    Math.max(0, speed - cushion) * (1 + 0.18 * (1 - facing)) + Math.abs(b.vz) * 0.36 + 2 * pressure;
  const excess = load - (6.5 + 0.16 * p.a.ft);
  const nearest = opponents.sort((a, c) => dist(a, p) - dist(c, p))[0];
  // An accurate first touch can take the ball across the body away from pressure.
  const control = clamp((p.a.ft - 45) / 50, 0, 1);
  const close = clamp((pressure - 0.5) * 2, 0, 1);
  const escape = nearest ? Math.sign(p.x - nearest.x) * pressure * (1 + close * (1.1 * control - 0.65)) : 0;
  const touchSpeed = 1.45 + close * (0.6 - control) * 1.2;
  const error = clamp(excess / 10, 0, 1);
  const base = Math.atan2(p.s ? -1 : 1, escape + clamp((34 - p.x) / 35, -0.55, 0.55));
  const direction = touchDirection(w, p, opponents, base, touchSpeed, control);
  const heavy = excess > 2.6;
  const residual = heavy ? clamp(0.23 + error * 0.3, 0.23, 0.55) : 0;
  return {
    heavy,
    pressure,
    load,
    skill: p.a.ft,
    ticks: Math.round(7 + (100 - p.a.ft) * 0.29 + pressure * 5 + error * 8),
    vx: p.vx + dx * residual + (heavy ? 0 : touchSpeed * Math.cos(direction)),
    vy: p.vy + dy * residual + (heavy ? 0 : touchSpeed * Math.sin(direction)),
  };
}

// One short impulse per stride, then let the ball roll freely until the next touch.
export function carryTouch(w, p) {
  const b = w.ball;
  const pace = Math.hypot(p.vx, p.vy);
  const cut = w.duel?.attacker === p.id && w.tick >= w.duel.cut;
  const ticks = cut
    ? Math.round(15 - 0.09 * p.a.dri)
    : w.action
      ? 6
      : Math.round(10 + (100 - p.a.dri) * 0.1 + pace * 0.55);
  const lead = 0.4 + pace * (0.046 + (100 - p.a.dri) * 0.00062);
  const angle = cut
    ? Math.atan2(p.goal.y - p.y, p.goal.x - p.x)
    : w.action
      ? p.face
      : pace > 1
        ? Math.atan2(p.vy, p.vx)
        : p.face;
  const x = p.vx + ((p.x + Math.cos(angle) * lead - b.x) * HZ) / ticks;
  const y = p.vy + ((p.y + Math.sin(angle) * lead - b.y) * HZ) / ticks;
  const k = Math.min(1, 10.5 / (Math.hypot(x, y) || 1));
  b.vx = x * k;
  b.vy = y * k;
  p.nextTouch = w.tick + ticks;
}

// Reaching the ball is different from trapping it. A stretched foot has less
// room to cushion the impact. Only the uncontrolled contact changes velocity.
export function tackleTouch(w, p) {
  const b = w.ball;
  const stretch = clamp((dist(p, b) - 0.52) / 0.46, 0, 1);
  const dx = b.vx - p.vx, dy = b.vy - p.vy;
  const speed = Math.hypot(dx, dy);
  const capacity = (4 + 0.105 * p.a.ft + 0.03 * p.a.tac) * (1 - 0.44 * stretch);
  if (speed <= capacity) return null;
  const nx = (b.x - p.x) / (dist(p, b) || 1);
  const ny = (b.y - p.y) / (dist(p, b) || 1);
  const incoming = Math.min(0, dx * nx + dy * ny);
  const residual = clamp(0.28 + (speed - capacity) * 0.04, 0.28, 0.62);
  return {
    vx: p.vx + residual * (dx - 1.45 * incoming * nx),
    vy: p.vy + residual * (dy - 1.45 * incoming * ny),
    ticks: Math.round(8 + stretch * 6 + (100 - p.a.ft) * 0.1),
  };
}
