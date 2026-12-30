import { arrival, clamp, dist, drag } from './physics.mjs';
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

// Relative tactical value, not an xG probability. A view from the byline is narrow
// even when the goal centre is close. Project known blockers only over a short horizon.
export function threat(s, point, rivals, time = 0) {
  const dy = Math.max(0.1, s ? point.y : 105 - point.y);
  const dx = point.x - 34;
  const angle = Math.atan2(7.32 * dy, dx * dx + dy * dy - 3.66 * 3.66);
  const distance = Math.hypot(dx, dy);
  let openings = 0;
  for (const post of [31.5, 34, 36.5]) {
    const x = post - point.x,
      y = s ? -dy : dy;
    let clear = 1;
    for (const r of rivals) {
      if (r.gk) continue;
      const rx = r.x + r.vx * Math.min(time, 0.55) - point.x;
      const ry = r.y + r.vy * Math.min(time, 0.55) - point.y;
      const f = (x * rx + y * ry) / (x * x + y * y);
      if (f <= 0 || f >= 1) continue;
      const separation = Math.hypot(rx - x * f, ry - y * f);
      clear = Math.min(clear, clamp((separation - 0.4) / 1.4, 0, 1));
    }
    openings += clear;
  }
  return clamp((40 - distance) / 28, 0, 1) * clamp(angle / 0.47, 0, 1) * (0.32 + (0.68 * openings) / 3);
}

// Evaluate the same patch of grass for an off-ball run or a pass. Each caller supplies
// its own perceived opponents. The receiver must have time to arrive AND settle the ball.
export function opportunity(from, receiver, point, rivals, speed, planning = false) {
  const length = dist(from, point);
  const flight = (2 * length) / (speed + Math.sqrt(Math.max(0, speed * speed - 2 * drag * length)));
  const ready = arrival(receiver, point);
  const control = Math.max(flight, ready) + 0.17 + (100 - (receiver.a.ft ?? 70)) * 0.002;
  let rivalTime = control + 3;
  for (const r of rivals) rivalTime = Math.min(rivalTime, arrival(r, point) + 0.12);
  const window = rivalTime - control;
  const gap = margin(from, point, rivals, speed);
  const risk = clamp(Math.max(-gap, -window, planning ? 0 : ready - flight - 0.18) / 0.64, 0, 1);
  const danger = threat(receiver.s, point, rivals, flight);
  const room = clamp(window / 0.9, 0, 1);
  const value = (1 - risk) * (room * 1.65 + danger * (2 + 3.5 * room));
  return { flight, ready, window, gap, danger, risk, value };
}

export function runValue(ball, p, point, rivals) {
  const speed = clamp(10 + dist(ball, point) * 0.32, 11, 25);
  const space = opportunity(ball, p, point, rivals, speed, true);
  return (0.4 + p.a.posn * 0.006) * (space.value - 2.5 * space.risk);
}
