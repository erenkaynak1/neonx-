import { clamp, dist, contact, HZ } from './physics.mjs';
import { known } from './perception.mjs';

const depth = (s, y) => (s ? 105 - y : y);

// Compare projected shooting lanes using only the striker's observations.
export function shotPlan(p, rivals, skill, pressure) {
  const y = p.s ? 0 : 105;
  const side = p.x < 34 ? 1 : -1;
  const speed = 18 + skill * 0.095 + p.a.str * 0.035;
  const keeper = rivals.find((q) => q.gk);
  const range = Math.abs(p.y - y);
  const chip =
    keeper &&
    keeper.age < 0.4 &&
    Math.abs(keeper.y - y) > 6 &&
    Math.abs(keeper.y - y) < range &&
    Math.abs(keeper.x - (34 + (p.x - 34) * Math.abs(keeper.y - y) / range)) < 3 &&
    keeper.vy * (p.s ? -1 : 1) < 2 &&
    range > 11 &&
    range < 21 &&
    dist(p, keeper) > 4 &&
    pressure < 0.35 &&
    skill >= 75;
  let best;
  for (const offset of [2.55, -2.55, 1.35, -1.35, 0]) {
    const x = 34 + side * offset,
      dx = x - p.x,
      dy = y - p.y;
    const length = Math.hypot(dx, dy);
    let gap = 4,
      block = 0;
    for (const r of rivals) {
      const f = ((r.x - p.x) * dx + (r.y - p.y) * dy) / (length * length || 1);
      if (f <= 0 || f > 1.03) continue;
      const lead = Math.min(0.35, (f * length) / speed);
      const space = Math.hypot(r.x + r.vx * lead - p.x - f * dx, r.y + r.vy * lead - p.y - f * dy);
      if (r.gk) gap = Math.min(4, space);
      else block = Math.max(block, clamp((1.1 - space) / 0.75, 0, 1));
    }
    // A fresh lateral commitment gives a composed finisher a reverse option.
    const reverse = !chip && keeper && keeper.age < 0.25 && range < 16 &&
      Math.abs(keeper.y - y) < range && Math.abs(keeper.x - 34) < 3 &&
      (x - keeper.x) * keeper.vx < 0
      ? clamp((Math.abs(keeper.vx) - 1) / 2, 0, 1) * clamp((skill - 55) / 35, 0, 1) *
        (1 - pressure) * (1 - block) * clamp(gap - 0.6, 0, 1)
      : 0;
    const value = reverse + (chip ? 0 : gap) - block * 3 - Math.abs(offset) * (0.11 + pressure * 0.18) - length * 0.025;
    if (!best || value > best.value + 1e-6) best = { x, y, value, block };
  }
  // A recent sighting of a keeper off the line can justify trading pace
  // for a higher arc. Leave the finish to ball flight, frame and save contact.
  const dip = keeper && !chip && best.block < 0.4
    ? clamp((0.4 - keeper.age) / 0.25, 0, 1) *
      clamp((Math.abs(keeper.y - y) - 1.5) / 1.5, 0, 1) *
      clamp((range - 21) / 3, 0, 1) *
      clamp((skill - 60) / 30, 0, 1) *
      clamp(1 - pressure / 0.35, 0, 1)
    : 0;
  if (dip > 0) {
    const flight = 1.16 + clamp((range - 21) * 0.013, 0, 0.14);
    const arcSpeed = Math.expm1(0.012 * dist(p, best)) / (0.012 * flight);
    return { x: best.x, y, speed: speed + (Math.min(speed, arcSpeed) - speed) * dip,
      style: 'dip', height: 0.55 + 1.23 * dip, block: best.block };
  }
  // A balanced striker can drive an unobstructed shot from the edge
  // of the box. A tighter angle favours placement over raw speed.
  const drive = !chip && best.block < 0.2 && range >= 17 && range <= 26 &&
    Math.abs(p.x - 34) < 10 && pressure < 0.45 && p.a.str >= 65;
  if (drive) {
    const power = clamp((p.a.str - 55) / 40, 0, 1);
    return { x: best.x, y, speed: speed + 2 + 3 * power, style: 'driven',
      height: 0.78 + power * clamp((skill - 55) / 35, 0, 1), block: best.block };
  }
  return {
    x: best.x,
    y,
    speed: chip ? clamp(dist(p, best) / 1.28, 9, 16) : speed,
    style: chip ? 'chip' : best.block > 0.4 ? 'lift' : 'placed',
    height: chip ? 1.35 : best.block > 0.4 ? 1.65 : 0.55,
    block: best.block,
  };
}

// Invert horizontal quadratic drag for flight time. Vertical motion follows roll().
export function launchHeight(length, a, noise) {
  const flight = clamp(Math.expm1(0.012 * length) / (0.012 * a.speed), 0.16, 1.9);
  const height = a.height + noise * (0.58 + (100 - a.skill) * 0.026 + a.pressure * 1.05);
  return clamp(height / flight + 4.905 * flight, 0.35, 12);
}

export function guard(w, p) {
  const s = p.s,
    b = w.ball,
    d = depth(s, b.y);
  const rival = known(w, p, 1 - s).find((q) => q.id === w.owner?.id && q.age < 0.45);
  const clear =
    rival &&
    Math.abs(rival.x - 34) < 12 &&
    d < 19 &&
    !known(w, p, s).some((q) => depth(s, q.y) < d && dist(q, rival) < 5);
  const step = clear ? (0.3 + 0.0045 * (p.a.one ?? 50)) * Math.min(6, d * 0.43) : clamp(d * 0.16, 1, 4);
  // A closing attacker can shift the angle before the next touch.
  // Project only a fresh observation, never the intended shot target.
  const lead = clear ? clamp((p.a.one ?? 50) / 100 - rival.age * 2, 0, 1) * 0.25 : 0;
  const ratio = clamp(step / Math.max(1, d), 0, 1);
  const position = 0.55 + 0.0045 * (p.a.gpos ?? 50);
  return {
    x: 34 + clamp((b.x - 34 + (rival?.vx ?? 0) * lead) * ratio * position, -3.35, 3.35),
    y: depth(s, step),
    pace: clear ? 0.96 : 0.76,
    job: 'guard',
  };
}

export function watchShot(w, shooter) {
  const keeper = w.teams[1 - shooter.s].find((q) => q.gk);
  if (!keeper) return null;
  const b = w.ball,
    dx = b.x - keeper.x,
    dy = b.y - keeper.y;
  const screened = (w.active ?? w.players).some((q) => {
    if (q === keeper || q === shooter) return false;
    const t = ((q.x - keeper.x) * dx + (q.y - keeper.y) * dy) / (dx * dx + dy * dy || 1);
    return t > 0.04 && t < 0.96 && Math.hypot(q.x - keeper.x - t * dx, q.y - keeper.y - t * dy) < 0.55;
  });
  return {
    id: keeper.id,
    react: w.tick + Math.round(HZ * (0.345 - 0.00205 * (keeper.a.ref ?? 50))) + (screened ? 5 : 0),
    screened,
    hold: { ...keeper.goal },
  };
}

// Freeze pre-shot intent during latency. A single push-off commits to the observed trajectory.
export function respond(w) {
  const shot = w.shot;
  if (!shot) return;
  const p = w.players[shot.id],
    b = w.ball;
  if (w.tick < shot.react) {
    p.goal = shot.hold;
    return;
  }
  if (!shot.target) {
    const t = clamp((p.y - b.y) / (b.vy || 0.001), 0, 0.8);
    const x = shot.guess ? 34 + shot.guess * 2.7 : clamp(b.x + b.vx * t, 29.7, 38.3);
    shot.pushX = p.x;
    shot.target = { x, y: p.y, pace: 1, job: 'dive' };
    p.poseKind = Math.abs(x - p.x) <= 0.65 ? 'set' : x < p.x ? 'diveL' : 'diveR';
    p.poseUntil = w.tick + 42;
    if (Math.abs(x - p.x) > 0.65 && t > 0) {
      // A keeper moving the wrong way must first arrest that momentum.
      const side = Math.sign(x - p.x);
      const wrongFoot = clamp(-side * p.vx / 4, 0, 1);
      const push = (2.2 + (p.a.ref ?? 50) * 0.022) * (1 - 0.35 * wrongFoot);
      const impulse = side * Math.min(push, Math.abs(x - p.x) / Math.max(0.15, t));
      p.vx = clamp(p.vx * 0.32 + impulse, -5, 5);
      p.vy *= 0.32;
    }
  }
  p.goal = shot.target;
}

export function inArea(p, b) {
  const y = depth(p.s, b.y);
  return Math.abs(b.x - 34) <= 20.16 && y >= 0 && y <= 16.5;
}

export function saveContact(w, p, b, old) {
  const shot = w.shot;
  const reach = clamp((w.tick - 1 - shot.react) / 10, 0, 1);
  // Lateral reach extends after the push-off. Do not give the same extra reach forwards.
  // A full lateral stretch and a vertical jump share the same arm span.
  // Use the lower height over the step to keep a descending ball eligible.
  const high = clamp((Math.min(old.z, b.z) - 1.1) / 1.42, 0, 1);
  const radius = 0.55 + reach * 1.05 * Math.sqrt(1 - high * high);
  const hit = width => {
    const factor = 0.55 / width;
    const body = { ...p, x: p.x * factor, prevX: p.prevX * factor };
    return contact(body, { ...b, x: b.x * factor }, { ...old, x: old.x * factor }, 0.55, height);
  };
  // The chest drops as the keeper travels sideways after takeoff.
  const dive = clamp((Math.abs(p.x - (shot.pushX ?? p.x)) - 0.5) / 1.5, 0, 1);
  const height = 1.88 + 0.64 * reach - 0.95 * dive;
  const t = hit(radius);
  // A committed dive leaves the torso and trailing leg on the opposite side.
  // Check the side at contact, since the ball can cross the keeper in one tick.
  if (t === Infinity || !shot.target || !(Math.abs(shot.target.x - shot.pushX) > 0.65)) return t;
  const dx = (old.x - p.prevX) * (1 - t) + (b.x - p.x) * t;
  if (dx * (shot.target.x - shot.pushX) >= 0) return t;
  return hit(0.55 + (radius - 0.55) * (1 - reach * 0.75));
}

export function save(w, p) {
  const b = w.ball,
    speed = Math.hypot(b.vx, b.vy, b.vz);
  const stretch = dist(p, b);
  const capacity =
    17 + (p.a.ref ?? 50) * 0.105 + (p.a.str - 65) * 0.045 + (b.z > 1.3 ? ((p.a.ghd ?? 50) - 65) * 0.09 : 0);
  const impact = Math.hypot(b.vx - p.vx, b.vy - p.vy, b.vz);
  if (impact + Math.max(0, stretch - 0.65) * 8 <= capacity && stretch < 1.25) return 'keeper';
  // A square contact allows a deliberate push towards the outside.
  // At full extension the keeper can only deflect on the contact side.
  const reach = clamp((stretch - 0.45) / 0.95, 0, 1);
  const set = clamp(((p.a.gpos ?? 50) - 40) / 55, 0, 1) * (1 - reach);
  const contactSide = Math.sign(b.x - p.x) || Math.sign(b.vx);
  const outside = Math.sign(b.x - 34);
  const side = (set > 0.5 && outside) || contactSide || outside || (p.s ? -1 : 1);
  const angle = 0.74 + set * 0.63;
  const reboundSpeed = speed * (0.45 - 0.06 * set);
  b.vx = side * reboundSpeed * Math.sin(angle);
  b.vy = (p.s ? -1 : 1) * reboundSpeed * Math.cos(angle);
  b.vz = clamp(speed * (0.12 - 0.04 * set), 1, 4);
  p.ready = w.tick + 23;
  return 'parry';
}

// Aim error at contact includes lateral speed and the remaining body rotation.
export function shotSpread(p, a) {
  const dx = a.x - p.x,
    dy = a.y - p.y,
    len = Math.hypot(dx, dy) || 1;
  const sideways = Math.abs(p.vx * dy - p.vy * dx) / len;
  const turn = 1 - (Math.cos(p.face) * dx + Math.sin(p.face) * dy) / len;
  return (
    (a.style === 'driven' ? 0.11 : a.style === 'penalty' ? 0.045 : 0.085) -
    (a.style === 'placed' ? 0.035 * clamp((a.skill - 60) / 35, 0, 1) *
      clamp((16 - len) / 5, 0, 1) * clamp(1 - a.pressure / 0.45, 0, 1) : 0) +
    (100 - a.skill) * 0.0023 +
    a.pressure * 0.09 +
    sideways * 0.009 +
    turn * 0.055 +
    Math.hypot(p.vx, p.vy) * 0.004
  );
}

// Swept centre against the two vertical posts and crossbar (ball + frame radius).
// z measures the bottom of the ball, so the bar centre is at 2.44 - 0.11.
export function frameHit(old, b) {
  if (Math.min(old.y, b.y) > 0.2 && Math.max(old.y, b.y) < 104.8) return;
  const line = b.y > 52.5 ? 105 : 0;
  let hit;
  for (const [axis, centre] of [
    ['x', 30.34],
    ['x', 37.66],
    ['z', 2.33],
  ]) {
    const x = old[axis] - centre,
      y = old.y - line;
    const u = b[axis] - old[axis],
      v = b.y - old.y;
    const a = u * u + v * v,
      h = x * u + y * v,
      c = x * x + y * y - 0.17 * 0.17;
    if (!a || h >= 0 || h * h < a * c) continue;
    const t = Math.max(0, (-h - Math.sqrt(h * h - a * c)) / a);
    if (t > 1 || (hit && t >= hit.t)) continue;
    const other = axis === 'x' ? 'z' : 'x',
      q = old[other] + (b[other] - old[other]) * t;
    if (axis === 'x' ? q > 2.33 : Math.abs(q - 34) > 3.66) continue;
    const length = Math.hypot(x + t * u, y + t * v) || 1;
    hit = { axis, t, n: (x + t * u) / length, ny: (y + t * v) / length };
  }
  return hit;
}
export function rebound(b, hit) {
  const key = hit.axis === 'x' ? 'vx' : 'vz';
  const along = b[key] * hit.n + b.vy * hit.ny;
  if (along < 0) {
    b[key] -= 1.68 * along * hit.n;
    b.vy -= 1.68 * along * hit.ny;
  }
}
