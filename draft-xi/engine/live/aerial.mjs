import { arrival, boundary, clamp, dist, HZ, roll } from './physics.mjs';
import { frameHit, watchShot } from './finishing.mjs';

// Ball height refers to the bottom of the ball. No player height data in this pool.
const lift = (p) => 0.18 + 0.003 * p.a.str + 0.001 * p.a.hed;
const rise = (p) => Math.sqrt((2 * lift(p)) / 9.81);
export function jumpHeight(p, tick) {
  if (!p.jump) return 0;
  const t = (tick - p.jump.start) / HZ;
  return Math.max(0, 9.81 * t * (p.jump.rise - t / 2));
}

// Follow the real delivery, including horizontal drag. Each side commits one runner.
export function readCross(w) {
  const b = { ...w.ball },
    options = [null, null];
  for (let n = 1; n <= HZ * 3; n++) {
    const old = { ...b };
    roll(b);
    if (boundary(old, b) || frameHit(old, b) || b.z <= 0) break;
    if (b.vz >= 0 || b.z > 2.4 || b.z < 1.35) continue;
    for (const p of w.active ?? w.players) {
      if (p.gk || p === w.previous || w.offside.includes(p) || p.ready > w.tick + n) continue;
      const time = n / HZ,
        eta = arrival(p, b);
      // The intended runner already knows the route. Other players need to read
      // the flight before committing to a jump, especially on a fast cross.
      const reaction = p === w.receiver ? 0 : 0.08 + 0.004 * (100 - (p.s === w.side ? p.a.posn : p.a.mar));
      if (eta + reaction > time + 0.17) continue;
      const skill = p.s === w.side ? p.a.posn : p.a.mar;
      const cost =
        Math.abs(b.z - 1.57 - lift(p)) +
        Math.max(0, eta + reaction - time + 0.18) * 2 +
        0.13 * eta -
        0.003 * skill;
      if (!options[p.s] || cost < options[p.s].cost)
        options[p.s] = {
          id: p.id,
          x: b.x,
          y: b.y,
          at: w.tick + n,
          readAt: w.tick + Math.round(reaction * HZ),
          cost,
        };
    }
  }
  const runs = options.filter(Boolean);
  return runs.length ? runs : null;
}

export function aerialRuns(w) {
  if (!w.crossRuns) return;
  if (w.crossRuns.every((r) => w.tick > r.at + 8)) {
    w.crossRuns = null;
    return;
  }
  for (const r of w.crossRuns) {
    if (w.tick < r.readAt) continue;
    const p = w.players[r.id];
    const remaining = (r.at - w.tick) / HZ;
    if (remaining < -0.13) continue;
    p.goal = { x: r.x, y: r.y, pace: 1, job: 'aerial' };
    if (!p.jump && remaining > 0 && remaining <= rise(p) && dist(p, r) < 2.25) {
      p.jump = { start: w.tick, rise: rise(p) };
    }
  }
}

// Swept relative motion of head and ball, with a short horizontal lean.
export function headContact(w, p, old) {
  if (!p.jump || !w.crossRuns?.some((r) => r.id === p.id)) return Infinity;
  const b = w.ball;
  const x = (old.x - p.prevX) / 0.46,
    y = (old.y - p.prevY) / 0.46;
  const z = (old.z - 1.57 - jumpHeight(p, w.tick - 1)) / 0.24;
  const u = (b.x - p.x) / 0.46 - x,
    v = (b.y - p.y) / 0.46 - y;
  const h = (b.z - 1.57 - jumpHeight(p, w.tick)) / 0.24 - z;
  const a = u * u + v * v + h * h,
    d = x * u + y * v + z * h,
    c = x * x + y * y + z * z - 1;
  if (c <= 0) return 0;
  if (!a || d >= 0 || d * d < a * c) return Infinity;
  const t = (-d - Math.sqrt(d * d - a * c)) / a;
  return t <= 1 ? t : Infinity;
}

export function redirect(w, p) {
  const b = w.ball,
    dir = p.s ? -1 : 1;
  const opponent = w.crossRuns.find((r) => r.id !== p.id);
  const rival = opponent && w.players[opponent.id];
  const pressure = rival ? clamp((1.8 - dist(p, rival)) * 0.9, 0, 1) : 0;
  const shot = p.s === w.side && Math.abs(b.x - 34) < 16 && (p.s ? b.y : 105 - b.y) < 19;
  const kind = shot ? 'header' : p.s === w.side ? 'nod' : 'clearance';
  const noise = () => (w.rng.roll() + w.rng.roll() - 9999) / 10000;
  const error = (100 - p.a.hed) * 0.004 + 0.035 + pressure * 0.13;
  const x = shot ? 34 + Math.sign(34 - b.x || 1) * 1.9 : kind === 'nod' ? 34 : b.x + (b.x < 34 ? -13 : 13);
  const y = shot ? (p.s ? 0 : 105) : b.y + dir * (kind === 'nod' ? 6 : 20);
  const angle = Math.atan2(y - b.y, x - b.x) + noise() * error;
  const speed = clamp(
    0.29 * Math.hypot(b.vx, b.vy) + 0.07 * p.a.str + 0.068 * p.a.hed - pressure * 1.7,
    8,
    21,
  );
  b.vx = Math.cos(angle) * speed;
  b.vy = Math.sin(angle) * speed;
  const t = clamp(dist(b, { x, y }) / speed, 0.18, 1.55);
  b.vz = shot ? clamp((0.72 - b.z) / t + 4.905 * t + noise() * error * 9, -6, 5) : kind === 'nod' ? 0.6 : 5.4;
  w.shot = shot ? watchShot(w, p) : null;
  p.ready = w.tick + Math.ceil(rise(p) * HZ) + 3;
  return { kind, pressure, height: b.z, opponent: rival?.id };
}
