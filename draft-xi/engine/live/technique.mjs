import { clamp, dist, drag } from './physics.mjs';

// Blend neighbouring techniques across the transition zone. The same skill
// informs the decision, the intended speed and the execution error.
function blend(near, far, fraction) {
  const t = clamp(fraction, 0, 1);
  return near + (far - near) * t * t * (3 - 2 * t);
}
export const shotSkill = (a, metres) => blend(a.fin, a.lon, (metres - 15) / 6);
export const passSkill = (a, metres) => blend(a.sp, a.lp, (metres - 19) / 8);

// Limit the extra pace of a driven pass by relative speed at reception.
// Rolling drag reduces the ball speed, while a receiver coming short adds to it.
export function drivenSpeed(from, q, target, base, service, pressure) {
  const quality = clamp((service - 60) / 32, 0, 1);
  const length = dist(from, target);
  if (!quality || !length) return base;
  const dx = (target.x - from.x) / length, dy = (target.y - from.y) / length;
  const along = q.vx * dx + q.vy * dy;
  const across = q.vy * dx - q.vx * dy;
  const control = 6.5 + 0.16 * q.a.ft;
  const arrival = Math.max(0, along + Math.sqrt(Math.max(0, control ** 2 - across ** 2)));
  const limit = Math.sqrt(arrival ** 2 + 2 * drag * length);
  return base + Math.min(clamp(limit - base, 0, 3), 3 * quality * pressure);
}

// At the same distance a ball on the far foot is harder to poke away.
// Strength matters most in close contact, not at full extension.
export function tackleEdge(p, q, b) {
  const gap = dist(p, q);
  const contact = clamp((1.48 - gap) / 0.68, 0, 1);
  const projection = ((b.x - p.x) * (p.x - q.x) + (b.y - p.y) * (p.y - q.y)) / (gap || 1);
  const shield = clamp(projection / 0.55, 0, 1);
  const leverage = 0.2 + contact * (0.63 + 0.32 * shield);
  // At full stretch the defender has less time to recover a ball moving
  // past the foot. Only relative motion matters, not the direction of play.
  const reach = dist(q, b);
  const stretch = clamp((reach - 0.52) / 0.46, 0, 1);
  const radial = ((b.x - q.x) * ((b.vx ?? 0) - q.vx) +
    (b.y - q.y) * ((b.vy ?? 0) - q.vy)) / (reach || 1);
  const late = stretch * clamp(radial / 5, 0, 1);
  const escape = clamp((p.a.dri + p.a.ft - 110) / 75, 0, 1);
  const timing = clamp((q.a.tac + q.a.mar - 100) / 90, 0, 1);
  const delay = late * (5 + 9 * escape) * (1 - 0.55 * timing);
  // The same ball at full extension is harder to poke when the defender
  // has already turned away. Footwork limits the extra cost for a skilled defender.
  const facing = ((b.x - q.x) * Math.cos(q.face ?? 0) + (b.y - q.y) * Math.sin(q.face ?? 0)) / (reach || 1);
  const awkward = stretch * clamp((0.25 - facing) / 1.25, 0, 1) * (4 + 7 * (1 - q.a.tac / 100));
  return q.a.tac - p.a.dri + (q.a.str - p.a.str) * leverage - 8 * shield * contact - delay - awkward;
}

// A missed standing tackle is a real recovery interval, not an automatic
// second attempt next frame. In a committed feint the old longer recovery remains.
export function challengeRecovery(q, duel) {
  if (duel) return Math.round(55 - 0.26 * q.a.tac);
  return Math.round(clamp(36 + (75 - q.a.tac) * 0.22 + (75 - q.a.mar) * 0.10, 26, 48));
}

// Execution only. Tactics decide whether a cross was selected.
// Use observed motion and the last visible marker to lead into reachable space.
export function crossTarget(w, p, a, rivals) {
  const seen = p.memory[a.to];
  if (!seen || w.tick - seen.tick > 12) return;
  const skill = clamp((a.skill - 45) / 50, 0, 1);
  const read = clamp((p.a.vis - 35) / 60, 0, 1);
  const lead = clamp(dist(p, seen) / a.speed, 0.3, 1.55);
  const x = seen.x + seen.vx * lead,
    y = seen.y + seen.vy * lead;
  let closest = 6,
    dx = 0,
    dy = 0;
  for (const q of rivals) {
    if (q.age > 0.4 || q.gk) continue;
    const u = x - q.x - q.vx * 0.4,
      v = y - q.y - q.vy * 0.4;
    const d = Math.hypot(u, v);
    if (d >= closest || d < 0.01) continue;
    closest = d;
    dx = u / d;
    dy = v / d;
  }
  const separation = clamp((6 - closest) / 3, 0, 1) * skill * read * 2.2;
  a.offsetX = dx * separation;
  a.offsetY = dy * separation;
}

// Aim for a descending ball at head height. A mistimed contact changes
// both the pace and elevation. Plan the arc before applying the error.
export function delivery(length, a, weightError, heightError) {
  const skill = clamp((a.skill - 40) / 60, 0, 1);
  const scatter = (1 - skill) * (1 + 0.45 * a.pressure);
  const planned = clamp(a.speed + (skill - 0.35) * 4.5, 12, 26);
  // A circular arc needs a slightly longer flight than its chord.
  const bend = clamp(length / 25, 0, 1) * (0.12 + skill * 0.38);
  const arc = (length * bend) / (2 * Math.sin(bend / 2) || 1);
  const flight = clamp(Math.expm1(0.012 * arc) / (0.012 * planned), 0.28, 2.35);
  const speed = planned * (1 + weightError * 0.14 * scatter);
  const vz = clamp(1.94 / flight + 4.905 * flight + heightError * 1.75 * scatter, 0.4, 12);
  return { speed, vz, bend, arc };
}
