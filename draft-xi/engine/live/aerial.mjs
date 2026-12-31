import { arrival, boundary, clamp, dist, HZ, roll } from './physics.mjs';
import { known } from './perception.mjs';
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
    // Less experienced targets extrapolate without fully allowing for
    // horizontal drag. The estimate converges as the ball approaches.
    const error = p === w.receiver ? clamp((90 - p.a.posn) / 40, 0, 1) : 0;
    const lead = Math.max(0, remaining);
    const dx = w.ball.x + w.ball.vx * lead - r.x;
    const dy = w.ball.y + w.ball.vy * lead - r.y;
    const scale = error * Math.min(1, 1.5 / (Math.hypot(dx, dy) || 1));
    p.goal = {
      x: clamp(r.x + dx * scale, 0, 68),
      y: clamp(r.y + dy * scale, 0, 105),
      pace: 1, job: 'aerial',
    };
    if (!p.jump && remaining > 0 && remaining <= rise(p) && dist(p, p.goal) < 2.25) {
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

// A marker arriving under the ball still crowds the attacker, but only
// a well-timed jump can contest the full height of the contact.
export function aerialPressure(p, rival, tick) {
  if (!rival) return 0;
  const close = clamp((1.8 - dist(p, rival)) * 0.9, 0, 1);
  const deficit = jumpHeight(p, tick) - jumpHeight(rival, tick);
  const contest = clamp(1 - Math.max(0, deficit - 0.05) / 0.4, 0, 1);
  const marking = clamp((rival.a.mar - 50) / 45, 0, 1);
  return close * (0.4 + 0.6 * contest) * (0.7 + 0.3 * marking);
}

export function redirect(w, p) {
  const b = w.ball,
    dir = p.s ? -1 : 1;
  const opponent = w.crossRuns.find((r) => r.id !== p.id);
  const rival = opponent && w.players[opponent.id];
  const attacking = p.s === w.side;
  const pressure = attacking ? aerialPressure(p, rival, w.tick)
    : rival ? clamp((1.8 - dist(p, rival)) * 0.9, 0, 1) : 0;
  const shot = p.s === w.side && Math.abs(b.x - 34) < 16 && (p.s ? b.y : 105 - b.y) < 19;
  const kind = shot ? 'header' : p.s === w.side ? 'nod' : 'clearance';
  const noise = () => (w.rng.roll() + w.rng.roll() - 9999) / 10000;
  const error = (100 - p.a.hed) * 0.004 + 0.035 + pressure * 0.13;
  let aim = Math.sign(34 - b.x || 1) * 1.9;
  if (shot) {
    const keeper = known(w, p, 1 - p.s).find(q => q.gk && q.age < 0.4);
    const offset = keeper && keeper.x + keeper.vx * 0.18 - 34;
    const control = clamp((p.a.hed - 55) / 35, 0, 1) * (1 - pressure);
    if (keeper && Math.abs(offset) > 0.8 && control > 0.45)
      aim = -Math.sign(offset) * (1.9 + 0.55 * control);
  }
  const x = shot ? 34 + aim : kind === 'nod' ? 34 : b.x + (b.x < 34 ? -13 : 13);
  const y = shot ? (p.s ? 0 : 105) : b.y + dir * (kind === 'nod' ? 6 : 20);
  const angle = Math.atan2(y - b.y, x - b.x) + noise() * error;
  const speed = clamp(
    0.29 * Math.hypot(b.vx, b.vy) + 0.07 * p.a.str + 0.068 * p.a.hed - pressure * 1.7,
    8,
    21,
  );
  b.vx = Math.cos(angle) * speed;
  b.vy = Math.sin(angle) * speed;
  const t = clamp(Math.expm1(0.012 * dist(b, { x, y })) / (0.012 * speed), 0.18, 1.55);
  b.vz = shot ? clamp((0.72 - b.z) / t + 4.905 * t + noise() * error * 9, -6, 5) : kind === 'nod' ? 0.6 : 5.4;
  w.shot = shot ? watchShot(w, p) : null;
  p.ready = w.tick + Math.ceil(rise(p) * HZ) + 3;
  return { kind, pressure, height: b.z, opponent: rival?.id };
}
