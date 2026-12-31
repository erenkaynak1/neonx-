// SI units. A fixed step never depends on the replay clock.
export const HZ = 60,
  dt = 1 / HZ,
  drag = 1.65;
export const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const top = (a, fatigue = 0) => (4.6 + 0.049 * a.pac) * (1 - 0.06 * fatigue);
export const accel = (a, fatigue = 0) => (3.2 + 0.042 * a.pac) * (1 - 0.12 * fatigue);

// Effort is measured in equivalent seconds of high-intensity running.
// A short burst is free of performance loss, successive efforts accumulate.
export function exert(p, prevX, prevY, stopped = false) {
  const previousSpeed = Math.hypot(prevX, prevY);
  const delta = Math.hypot(p.vx - prevX, p.vy - prevY);
  const speed = Math.hypot(p.vx, p.vy);
  const ratio = speed / top(p.a);
  const sprint = clamp((ratio - 0.60) / 0.36, 0, 1);
  const burst = clamp((speed - previousSpeed) / (dt * accel(p.a)), 0, 1);
  // Turning and braking at pace demand effort even at constant speed magnitude.
  const change = clamp((delta - Math.max(0, speed - previousSpeed)) / (8 * dt), 0, 1);
  const cut = change * clamp((ratio - 0.3) / 0.6, 0, 1);
  const work = stopped ? 0 : sprint * sprint + 0.5 * burst + 0.3 * cut;
  // Repositioning at a restart costs no extra effort, but running back
  // cannot restore the same short-term reserve as standing still.
  const recovery = stopped
    ? 0.65 * clamp(1 - ratio / 0.75, 0, 1)
    : 0.5 * (1 - burst) * clamp(1 - ratio / 0.55, 0, 1);
  p.exertion = (p.exertion ?? 0) + work * dt;
  p.strain = clamp((p.strain ?? 0) + (work - recovery) * dt, 0, 14);
  const recent = clamp((p.strain - 4) / 10, 0, 1);
  const sustained = clamp((p.exertion - 12) / 48, 0, 1);
  p.fatigue = 0.55 * recent + 0.45 * sustained;
}
export function arrival(p, q) {
  return travelTime(q.x - p.x, q.y - p.y, p.vx, p.vy, top(p.a, p.fatigue), accel(p.a, p.fatigue));
}
export function travelTime(dx, dy, vx, vy, v, a) {
  const d = Math.max(0.001, Math.sqrt(dx * dx + dy * dy));
  const along = (dx * vx + dy * vy) / d;
  const t = Math.max(0, (v - along) / a);
  const s = ((v + along) * t) / 2;
  return d < s ? (Math.sqrt(along * along + 2 * a * d) - along) / a : t + (d - s) / v;
}

export function move(p) {
  const dx = p.goal.x - p.x,
    dy = p.goal.y - p.y,
    d = Math.hypot(dx, dy);
  const end = p.goal.arrivalSpeed ?? 0;
  const speed = Math.min(p.goal.pace * top(p.a, p.fatigue), Math.sqrt(end * end + 11 * d), end + 3 * d);
  const ax = (dx * speed) / (d || 1) - p.vx,
    ay = (dy * speed) / (d || 1) - p.vy;
  const brake = p.vx * ax + p.vy * ay < 0;
  const k = Math.min(1, ((brake ? 8 : accel(p.a, p.fatigue)) * dt) / (Math.hypot(ax, ay) || 1));
  p.vx += ax * k;
  p.vy += ay * k;
  p.x = clamp(p.x + p.vx * dt, 0, 68);
  p.y = clamp(p.y + p.vy * dt, 0, 105);
  if (p.x === 0 || p.x === 68) p.vx = 0;
  if (p.y === 0 || p.y === 105) p.vy = 0;
  p.stride += Math.hypot(p.vx, p.vy) * dt * 1.8;
}

// Equal mass except when bracing for a contested cross. Remove closing speed along the normal, preserve tangential motion.
export function separate(list, runs, owner) {
  for (let i = 0; i < list.length; i++)
    for (let j = 0; j < i; j++) {
      const a = list[i],
        b = list[j],
        x = a.x - b.x,
        y = a.y - b.y;
      if (x * x + y * y >= 0.64) continue;
      const d = Math.hypot(x, y),
        nx = d ? x / d : 1,
        ny = d ? y / d : 0;
      const contested = runs?.length === 2 && runs.every((r) => r.id === a.id || r.id === b.id);
      const shoulder = owner && (owner === a || owner === b) && a.s !== b.s && !a.gk && !b.gk;
      const share = contested || shoulder ? clamp(0.5 + (b.a.str - a.a.str) * 0.004, 0.28, 0.72) : 0.5;
      const impulse = Math.min(0, (a.vx - b.vx) * nx + (a.vy - b.vy) * ny);
      for (const [p, k] of [
        [a, share],
        [b, share - 1],
      ]) {
        p.x = clamp(p.x + k * nx * (0.8 - d), 0, 68);
        p.y = clamp(p.y + k * ny * (0.8 - d), 0, 105);
        p.vx -= k * impulse * nx;
        p.vy -= k * impulse * ny;
      }
    }
}
export function roll(b) {
  const v = Math.hypot(b.vx, b.vy);
  const loss = b.z > 0 || b.vz > 0 ? 0.012 * v * v : drag;
  const k = Math.max(0, 1 - (loss * dt) / (v || 1));
  if (b.curve) {
    const turn = (b.curve * v * dt * (1 + k)) / 2;
    const c = Math.cos(turn),
      s = Math.sin(turn);
    const vx = b.vx * c - b.vy * s,
      vy = b.vx * s + b.vy * c;
    b.x += ((b.vx + vx * k) * dt) / 2;
    b.y += ((b.vy + vy * k) * dt) / 2;
    b.vx = vx * k;
    b.vy = vy * k;
  } else {
    b.x += (b.vx * dt * (1 + k)) / 2;
    b.y += (b.vy * dt * (1 + k)) / 2;
    b.vx *= k;
    b.vy *= k;
  }
  if (b.z > 0 || b.vz > 0) {
    b.z += b.vz * dt - 4.905 * dt * dt;
    b.vz -= 9.81 * dt;
    if (b.z <= 0) {
      b.z = 0;
      b.curve = 0;
      b.vz = b.vz < -1 ? -b.vz * 0.42 : 0;
      b.vx *= 0.86;
      b.vy *= 0.86;
    }
  }
}

// Swept sphere against moving players. Use the earliest time, never roster order.
export function contact(p, b, old, radius, height) {
  const x = old.x - p.prevX,
    y = old.y - p.prevY;
  const u = b.x - p.x - x,
    v = b.y - p.y - y;
  const a = u * u + v * v,
    h = x * u + y * v,
    c = x * x + y * y - radius * radius;
  const disc = h * h - a * c;
  if (c > 0 && (!a || disc < 0)) return Infinity;
  const t = c <= 0 ? 0 : (-h - Math.sqrt(disc)) / a;
  return t >= 0 && t <= 1 && old.z + (b.z - old.z) * t <= height ? t : Infinity;
}
export function boundary(a, b) {
  let t = Infinity,
    line;
  for (const [axis, limit] of [
    ['x', -0.11],
    ['x', 68.11],
    ['y', -0.11],
    ['y', 105.11],
  ]) {
    if (limit < 0 ? b[axis] > limit : b[axis] < limit) continue;
    const f = (limit - a[axis]) / (b[axis] - a[axis]);
    if (f >= 0 && f < t) {
      t = f;
      line = axis;
    }
  }
  if (!line) return null;
  const x = a.x + (b.x - a.x) * t,
    z = a.z + (b.z - a.z) * t;
  const goal = line === 'y' && Math.abs(x - 34) < 3.55 && z < 2.22;
  return { t, line, kind: goal ? 'goal' : 'out', side: goal ? Number(b.y < 0) : null };
}
