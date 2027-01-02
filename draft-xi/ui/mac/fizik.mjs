// Draft XI 2D — physics (prompt §1 Physics Engine, §3 movement, §5 ball).
// Runs with a fixed time step in match seconds; rendering interpolates between steps. Players are bodies with
// position, velocity, acceleration limits and a top speed from their Hız (pace); they steer towards a target the
// tactical engine gives them and brake before they reach it (no teleporting, no snapping). The ball has its own
// state: at a player's feet, in flight along the ground or in the air (with height), rolling free, or dead.
import { MX, MY, clamp } from './saha.mjs?v=2';

export const DT = 1 / 50;                       // 50 physics steps per match second
// paces in m/s as measured on footballers (GPS): walking < 2, jogging 2–4, running 4–5.5, high-speed 5.5–7, sprint ≥ 7;
// 'sprint' = the player's own top speed. Over a match players walk or jog most of the time and sprint 1–3 % of it —
// the old paces (jog 4, run 6) and a sprint for every 16 m made the pitch look like everybody was always flying
// (2026-12: walk 1.6 → 1.5, jog 3.4 → 3.0, run 5.2 → 4.8 — a team in its shape jogs; "run" is a purposeful run, not a
// near-sprint, and the watched match no longer looks like everybody is always running)
const MODE_SPEED = { walk: 1.5, jog: 3.0, run: 4.8 };
// how hard a man pushes off at each pace (share of his maximal acceleration): nobody accelerates flat out to jog
const MODE_ACC = { walk: 0.35, jog: 0.55, run: 0.8, sprint: 1 };
const BRAKE = 6.0, TURN = 5.0;   // m/s²: hardest braking, hardest sideways (cornering) acceleration

/**
 * A player body. pac / age come from the player data; gk changes nothing but the drawing. posn (positioning) sets how
 * quickly he reads a change of play (reaction 0.13–0.32 s), dri how close he keeps the ball when he runs with it.
 */
export function makeBody({ x, y, pac = 70, age = 26, gk = false, posn = 65, dri = 65, seed = 0 }) {
  const top = 6.1 + (3.4 * clamp(pac, 1, 99)) / 99;           // 6.1–9.5 m/s (same range as the engine)
  const react = clamp(0.32 - (0.17 * clamp(posn, 1, 99)) / 99 + ((seed * 0.618) % 1) * 0.05, 0.12, 0.34);
  // acceleration–speed profile (in-situ A-S profile, Morin et al.): the push-off falls linearly with speed,
  // a(v) = A0 · (1 − v / S0); A0 ≈ 5.8–7.6 m/s² from Hız, S0 a little above the top speed he reaches in a match
  return { x, y, vx: 0, vy: 0, px: x, py: y, tx: x, ty: y, face: 0, mode: 'jog', top, acc: 5.8 + (1.8 * pac) / 99, s0: top * 1.08,
    age, gk, stride: 0, state: '', stateT: 0, lookX: 50, lookY: 50, react, dri, clock: 0 };
}
/** The forward push-off a man has at speed v (m/s²). */
export const pushAt = (b, v, mode = 'sprint') => Math.max(0.25, b.acc * (MODE_ACC[mode] || 1) * (1 - v / (b.s0 || b.top * 1.08)));
/**
 * How far a man gets in T seconds running in one direction, from speed v0 along it, the way stepBody moves him
 * (reaction first, then the A-S profile up to his top speed). The director uses it to play passes into his path.
 */
export function runDistance(b, T, v0 = 0, react = 0.2, mode = 'sprint') {
  const top = mode === 'sprint' ? b.top * 0.97 : Math.min(b.top, MODE_SPEED[mode] || 4);
  let v = clamp(v0, 0, top), dist = 0;
  const h = 0.05;
  for (let t = 0; t < T; t += h) { if (t >= react) v = Math.min(top, v + pushAt(b, v, mode) * h); dist += v * h; }
  return dist;
}

/** The seconds he needs for d metres, moving at v0 towards it now (the same legs as runDistance). */
export function runTime(b, d, v0 = 0, react = 0.1) {
  const top = b.top * 0.97, h = 0.05;
  let v = clamp(v0, -4, top), dist = 0, t = 0;
  for (; t < 6 && dist < d; t += h) { if (v < 0) v += BRAKE * h; else if (t >= react) v = Math.min(top, v + pushAt(b, v) * h); dist += v * h; }
  return t;
}

/** One step for a body. minute: match minute (fatigue); boost: short burst allowed (e.g. reaching a pass). */
export function stepBody(b, dt, minute) {
  b.px = b.x; b.py = b.y;
  b.clock = (b.clock || 0) + dt;
  const tired = 1 - 0.10 * (minute / 90) * (b.age >= 31 ? 1.35 : 1);
  // reaction: a new intention — a target in a clearly different direction, or one that jumped — is taken up only after
  // the man's reaction time (0.13–0.32 s, from his positioning); a target drifting along is followed at once. So a
  // turnover or a switch of play does not set eleven men off in the same frame. The men in the action (b.urgent: the
  // ball, the press, a pass to receive) react at once — their timing is the director's.
  if (b.qx == null || b.urgent || !b.react) { b.qx = b.tx; b.qy = b.ty; b.qT = null; }
  else {
    const jump = Math.hypot((b.tx - b.qx) * MX, (b.ty - b.qy) * MY);
    if (jump < 0.05) b.qT = null;
    else {
      const ox = (b.qx - b.x) * MX, oy = (b.qy - b.y) * MY, nx = (b.tx - b.x) * MX, ny = (b.ty - b.y) * MY;
      const lo = Math.hypot(ox, oy), ln = Math.hypot(nx, ny);
      const cos = lo > 1 && ln > 1 ? (ox * nx + oy * ny) / (lo * ln) : 1;
      if (!((cos < 0.6 && ln > 2) || jump > 5)) { b.qx = b.tx; b.qy = b.ty; b.qT = null; }
      else if (b.qT == null) b.qT = b.clock + b.react;
      else if (b.clock >= b.qT) { b.qx = b.tx; b.qy = b.ty; b.qT = null; }
    }
  }
  // the target the body steers to glides after the tactical target (≈0.25 s), so a target that jumps every retarget
  // tick does not make the player brake and surge again (stop-go); a far jump (a teleport under the cut) is taken at once
  if (b.sx == null || Math.hypot((b.qx - b.sx) * MX, (b.qy - b.sy) * MY) > 25) { b.sx = b.qx; b.sy = b.qy; }
  const kT = 1 - Math.exp(-dt / (b.urgent ? 0.15 : 0.25));
  b.sx += (b.qx - b.sx) * kT; b.sy += (b.qy - b.sy) * kT;
  const ex = (b.sx - b.x) * MX, ey = (b.sy - b.y) * MY, d = Math.hypot(ex, ey);
  // the speed ceiling follows the chosen pace smoothly: a change of pace is a few strides, not a jump
  const capT = (b.mode === 'sprint' ? b.top : Math.min(b.top, MODE_SPEED[b.mode] || 4)) * tired;
  if (b.capS == null) b.capS = capT;
  b.capS += clamp(capT - b.capS, -3.0 * dt, ((b.burst || 0) > b.clock ? 9 : 2.5) * dt);   // (b.burst: the ball is on its way to him)
  const cap = b.capS;
  // arrive: the speed he can still brake from over the distance left (v² = 2·a·d, a gentle 3.5 m/s²), so he slows
  // down in good time and stops on the spot instead of overshooting it
  let vd = d < 0.12 ? 0 : Math.min(cap, Math.sqrt(2 * 3.5 * Math.max(0, d - 0.1)), d / 0.35);
  // which way he faces: running (fast, or towards where he is looking) he faces his run; otherwise he keeps his eyes on
  // the ball and shuffles sideways (≤ 5 m/s) or backpedals (≤ 3.6 m/s) — a defender dropping off while watching the
  // ball. Needing more pace than that he turns and runs, and until his body has turned the pace stays down.
  const lx = (b.lookX - b.x) * MX, ly = (b.lookY - b.y) * MY, ll = Math.hypot(lx, ly);
  const toLook = d > 0.3 && ll > 0.5 ? (ex * lx + ey * ly) / (d * ll) : 1;
  b.runFace = vd > 4.4 || toLook > 0.5 || !!b.state;
  if (d > 0.3 && vd > 0.5) {
    const cf = (ex * Math.cos(b.face) + ey * Math.sin(b.face)) / d;   // run direction against the way his body faces
    vd = Math.min(vd, cf > 0.5 ? 99 : cf > -0.3 ? 5.0 : 3.6);
  }
  const dx = d > 1e-6 ? (ex / d) * vd : 0, dy = d > 1e-6 ? (ey / d) * vd : 0;
  let cx = b.vx * MX, cy = b.vy * MY;
  // the change of velocity he wants, split along his run (speeding up / braking) and across it (turning): each has
  // its own limit, and speeding up follows the A-S profile — so a man at full tilt cannot jink like a man standing
  let ax = dx - cx, ay = dy - cy;
  const v = Math.hypot(cx, cy);
  if (v > 0.3) {
    const ux = cx / v, uy = cy / v;
    let along = ax * ux + ay * uy, side = -ax * uy + ay * ux;
    const up = pushAt(b, v, b.mode) * dt, down = BRAKE * dt, turnMax = TURN * dt;
    along = clamp(along, -down, up);
    side = clamp(side, -turnMax, turnMax);
    ax = along * ux - side * uy; ay = along * uy + side * ux;
  } else {
    const amax = pushAt(b, v, b.mode) * dt, a = Math.hypot(ax, ay);
    if (a > amax) { ax *= amax / a; ay *= amax / a; }
  }
  cx += ax; cy += ay;
  b.vx = cx / MX; b.vy = cy / MY;
  b.x += b.vx * dt; b.y += b.vy * dt;
  const sp = Math.hypot(cx, cy);
  // the body turns at a finite rate (quicker when slow): no snapping round when the run changes direction
  if (sp > 0.7 && b.runFace) b.face = turn(b.face, Math.atan2(cy, cx), (sp > 5 ? 7 : 11) * dt);
  else b.face = turn(b.face, Math.atan2((b.lookY - b.y) * MY, (b.lookX - b.x) * MX), (sp > 0.7 ? 8 : 6) * dt);
  b.stride += sp * dt * 1.8;
  if (b.stateT > 0) { b.stateT -= dt; if (b.stateT <= 0) b.state = ''; }
  return sp;
}
// players are bodies, not ghosts: two men closer than a shoulder's width steer apart (team-mates keep a bit more room,
// so two of them never share one spot). The push goes into their velocity — a sidestep that their legs carry out —
// and only men actually overlapping are also nudged in position; pushing positions straight away (as before) made
// bunched players shiver at up to 3 m/s. Men in contact (a duel, a tackle, a header, a dive) and a celebration are
// left alone.
export function separate(teams, dt, off = false) {
  if (off) return;
  const list = [];
  teams.forEach((L, s) => L.forEach((b) => { if (b && !b.state) list.push([b, s]); }));
  const step = 1.2 * dt;
  for (let a = 0; a < list.length; a++) {
    const [p, sp] = list[a];
    for (let c = a + 1; c < list.length; c++) {
      const [q, sq] = list[c];
      const min = sp === sq ? 1.1 : 0.8;
      const dx = (q.x - p.x) * MX, dy = (q.y - p.y) * MY;
      if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min) continue;
      const ux = d > 1e-3 ? dx / d : 1, uy = d > 1e-3 ? dy / d : 0;
      const dv = Math.min(min - d, 0.6) * 7 * dt;   // up to ≈ 4 m/s² of sidestep each
      p.vx -= (ux * dv) / MX; p.vy -= (uy * dv) / MY; q.vx += (ux * dv) / MX; q.vy += (uy * dv) / MY;
      if (d < 0.5) {
        const push = Math.min((0.5 - d) * 0.5, step);
        p.x -= (ux * push) / MX; p.y -= (uy * push) / MY; q.x += (ux * push) / MX; q.y += (uy * push) / MY;
      }
    }
  }
}
const turn = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + clamp(d, -k, k); };
export const speedOf = (b) => Math.hypot(b.vx * MX, b.vy * MY);
export const setState = (b, state, t) => { if (b) { b.state = state; b.stateT = t; } };

// ── ball ──
// What slows a ball down. On the ground the grass takes GRASS m/s off it every second and the air, with the skid of a
// ball just struck, AIR · v²: it leaves the foot fast, loses its pace early and rolls up to the man it is for. In the
// air there is only the drag of a football, DRAG · v² (½ρ·Cd·A/m with Cd 0.25, as in Spearman et al. 2017).
// (2026: a pass lost a third of its pace in a straight line, then dropped from 9 to 4 m/s in one frame where it ended,
// and died there at e^(−1.6 t) while the receiver was still on his way.)
export const GRASS = 1.7, AIR = 0.02, DRAG = 0.0138;
const VK = Math.sqrt(GRASS / AIR), K = Math.sqrt(GRASS * AIR);
/** The speed a ball on the ground must leave with to cover d metres and arrive at ve m/s. */
export const leaveSpeed = (d, ve) => Math.sqrt(((GRASS + AIR * ve * ve) * Math.exp(2 * AIR * d) - GRASS) / AIR);
/** The seconds it takes to slow down from v0 to ve. */
export const rollTime = (v0, ve = 0) => (Math.atan(v0 / VK) - Math.atan(ve / VK)) / K;
/** How far it rolls from v until it stops (q: how much heavier than short grass the ground is for it). */
export const rollOut = (v, q = 1) => Math.log(1 + (AIR * v * v) / GRASS) / (2 * AIR * q);
/** Rolling at v for t seconds, solved exactly (the path is the same however long a step is): [metres covered, speed left]. */
function roll(v, t, q = 1) {
  const p = Math.atan(v / VK), e = Math.max(0, p - K * q * t);
  return [Math.log(Math.cos(e) / Math.cos(p)) / (AIR * q), VK * Math.tan(e)];
}
/** The same for a ball in the air. */
const fly = (v, t) => { const k = 1 + DRAG * v * t; return [Math.log(k) / DRAG, v / k]; };
/** The speed left after d more metres (0: it stops before that). */
const speedAfter = (v, d, q = 1) => Math.sqrt(Math.max(0, ((GRASS + AIR * v * v) * Math.exp(-2 * AIR * q * d) - GRASS) / AIR));
// the weight of a ball that has to cover L metres in T seconds: the speed it leaves with, and the friction (1, or less
// for a ball so soft or so long that the grass would stop it on the way)
function weigh(L, T) {
  const avg = L / T, q = Math.min(1, (1.35 * avg) / T / (GRASS + AIR * avg * avg));
  return { q, w: VK * ((Math.exp(AIR * q * L) - Math.cos(K * q * T)) / Math.sin(K * q * T)) };
}

export function makeBall() {
  return { x: 50, y: 50, z: 0, px: 50, py: 50, pz: 0, vx: 0, vy: 0, vz: 0, owner: null, flight: null, state: 'dead', trail: [] };
}
/**
 * Start a flight from the ball's position to `to` lasting `dur` match seconds.
 * kind: 'ground' (passes along the floor, slowing down), 'air' (lofted: long ball, cross, clearance), 'shot'.
 */
// z1: height the ball is at when the flight ends (a cross met by a head); the flight starts at the ball's own height
/** `bend` (metres, signed): the delivery's own swing (the engine's spin) — the lateral offset at the middle of the flight,
 *  back to zero where it lands, so the ball still arrives exactly where the engine put it. Left out: the automatic bend. */
export function kick(ball, to, dur, kind = 'ground', h = 0, onEnd = null, z1 = 0, bend = null) {
  globalThis.__kickLog?.push({ x: ball.x, y: ball.y, z: ball.z, kind, state: ball.state }); // test aid (touch audit)
  const f = (ball.flight = { fx: ball.x, fy: ball.y, fz: ball.z || 0, z1, tx: to.x, ty: to.y, t: 0, dur: Math.max(0.15, dur), kind, h, onEnd, bend });
  f.L = Math.hypot((f.tx - f.fx) * MX, (f.ty - f.fy) * MY);
  if (kind === 'ground' && f.L > 0.05) Object.assign(f, weigh(f.L, f.dur), { s: 0 });
  ball.owner = null; ball.state = 'flight'; ball.trail = []; ball.dv = null; ball.pin = false; ball.vz = 0; ball.q = 1; ball.net = null; ball.fell = false;
}
// the flight is over: the ball goes on from there with the pace it has left
function land(ball, f, v, q = 1) {
  const k = f.L > 0.05 ? v / f.L : 0;
  ball.flight = null; ball.state = 'roll'; ball.q = q;
  ball.vx = (f.tx - f.fx) * k; ball.vy = (f.ty - f.fy) * k;
  f.onEnd?.();
}
export function stepBall(ball, dt, bodies) {
  if (ball.fresh > 0) ball.fresh = Math.max(0, ball.fresh - dt);
  ball.px = ball.x; ball.py = ball.y; ball.pz = ball.z;
  if (ball.state === 'held' && ball.owner) {
    const o = bodies(ball.owner);
    if (o) dribble(ball, o, dt);
  } else if (ball.state === 'flight' && ball.flight) {
    const f = ball.flight;
    f.t += dt;
    if (f.s != null) { rolling(ball, f, dt, bodies); return; }
    const u = Math.min(1, f.t / f.dur);
    // in the air it loses pace to the drag only: a 40 m ball leaves at 1.3× its average speed and comes down at 0.8×
    const g = Math.exp(DRAG * f.L) - 1, s = g > 0.01 ? Math.log(1 + g * u) / (DRAG * f.L) : u;
    ball.x = f.fx + (f.tx - f.fx) * s; ball.y = f.fy + (f.ty - f.fy) * s;
    const base = f.fz + (f.z1 - f.fz) * u;   // from the height it was struck at to the height it is met at
    // Lateral spin peaks halfway and always converges on the simulated contact point.
    if (f.kind === 'air' && (f.h > 0 || f.bend) && f.L > 1) {
      const dx = (f.tx - f.fx) * MX, dy = (f.ty - f.fy) * MY;
      const bend = (f.bend != null ? f.bend : Math.sign(dx) * Math.min(f.L * 0.05, f.h * 0.32)) * 4 * u * (1 - u);
      ball.x -= dy / f.L * bend / MX;
      ball.y += dx / f.L * bend / MY;
    }
    ball.z = f.kind === 'air' ? base + 4 * f.h * u * (1 - u) : base + f.h * Math.sin(Math.PI * u);
    trace(ball);
    if (u >= 1) {
      const v = g / (DRAG * f.dur * (1 + g));
      ball.z = f.z1;
      if (f.z1 > 0.2) { ball.vz = 0; land(ball, f, v * 0.1); return; }   // met in the air: it drops where it is
      // it comes down on the grass: the bounce takes half its pace and gives back a little over half of its fall
      const down = f.kind === 'air' ? (4 * f.h + f.fz - f.z1) / f.dur : 0;
      ball.vz = down > 2.5 ? down * 0.52 : 0; ball.fell = true;
      land(ball, f, v * (f.kind === 'air' ? 0.5 : 0.35), f.kind === 'air' ? 1.8 : 1);
    }
  } else if (ball.state === 'roll') {
    free(ball, dt);
    if (!(ball.z > 0) && Math.hypot(ball.vx * MX, ball.vy * MY) < 0.25) { ball.state = 'dead'; ball.vx = ball.vy = 0; }
  } else {
    // dead: it lies still; in the net it runs out of pace in the mesh and drops
    if (ball.net) { const n = ball.net, k = Math.exp(-13 * dt), g = (1 - k) / 13; ball.x += (n.x * g) / MX; ball.y += (n.y * g) / MY; n.x *= k; n.y *= k; if (Math.hypot(n.x, n.y) < 0.1) ball.net = null; }
    if (ball.z > 0 || ball.vz > 0) free(ball, dt);
  }
}
const trace = (ball) => { if (ball.trail.length > 14) ball.trail.shift(); ball.trail.push([ball.x, ball.y, ball.z]); };
// a ball nobody has: it rolls, or flies and falls. A step in which it comes down is split where it meets the grass: every
// bounce gives back half of the fall and takes a fifth of its pace
function free(ball, dt) {
  while (dt > 1e-9) {
    const vz = ball.vz || 0, v = Math.hypot(ball.vx * MX, ball.vy * MY), up = ball.z > 0 || vz > 0;
    const fall = up ? Math.sqrt(vz * vz + 2 * 9.81 * ball.z) : 0, down = up ? (vz + fall) / 9.81 : Infinity, t = Math.min(dt, down);
    if (v > 1e-6) {
      const [d, to] = up ? fly(v, t) : roll(v, t, ball.q || 1), k = (to / v) * (down <= dt && fall > 1.6 ? 0.8 : 1);
      ball.x += (ball.vx / v) * d; ball.y += (ball.vy / v) * d;
      ball.vx *= k; ball.vy *= k;
    }
    if (down <= dt) { ball.z = 0; ball.vz = fall > 1.6 ? fall / 2 : 0; }
    else if (up) { ball.z += vz * t - 4.905 * t * t; ball.vz = vz - 9.81 * t; }
    dt -= t;
  }
}
// a pass on the ground. f.who (the director): the man it is for; f.wait(): the seconds until he is where it is going.
// He takes it when it is at his feet. If he needs a moment longer the ball holds up for him, as a well weighted pass does
function rolling(ball, f, dt, bodies) {
  const left = f.L - f.s, late = f.wait ? f.wait() : 0;
  let [d, w] = roll(f.w, dt, f.q);
  if (late > 0 && left > 0.3) {
    const end = speedAfter(f.w, left, f.q), T = end > 0 ? rollTime(f.w, end) / f.q : 9;
    if (late > T + 0.04) {
      const grass = (GRASS + AIR * f.w * f.w) * f.q;
      w = f.w - clamp((2 * (f.w * late - left)) / (late * late), grass, Math.min(Math.max(grass, 5.5), ((f.w * f.w) / (2 * left)) * 0.93)) * dt;
      d = ((f.w + w) / 2) * dt;
    }
  }
  f.w = Math.max(1.5, w);
  f.s = Math.min(f.L, f.s + d);
  const k = f.s / f.L;
  ball.x = f.fx + (f.tx - f.fx) * k; ball.y = f.fy + (f.ty - f.fy) * k;
  ball.z = f.fz > 0 ? Math.max(0, f.fz - 4.9 * f.t * f.t) : 0;
  trace(ball);
  const b = f.who && f.t > 0.16 ? bodies(f.who) : null;
  if (f.s >= f.L || (b && Math.hypot((b.x - ball.x) * MX, (b.y - ball.y) * MY) < 0.75)) { f.dur = Math.max(f.t, 0.15); land(ball, f, f.w, f.q); }
}
/** Where a free ball comes to rest if nobody touches it. */
export function restOf(ball) {
  const v = Math.hypot(ball.vx * MX, ball.vy * MY); if (v < 0.05) return { x: ball.x, y: ball.y };
  const d = rollOut(v, ball.q || 1);
  return { x: ball.x + (ball.vx / v) * d, y: ball.y + (ball.vy / v) * d };
}
/** Where it is in t seconds. */
export function ballIn(ball, t) {
  const v = Math.hypot(ball.vx * MX, ball.vy * MY); if (v < 0.05) return { x: ball.x, y: ball.y };
  const [d] = roll(v, t, ball.q || 1);
  return { x: ball.x + (ball.vx / v) * d, y: ball.y + (ball.vy / v) * d };
}
/**
 * A player takes the ball. First touch: a ball arriving with pace keeps a little of it (cushion share) and dies at his
 * feet over a few tenths of a second; it is not stopped dead.
 */
export const giveBall = (ball, id, cushion = 0.28) => {
  const vx = (ball.vx || 0) * MX, vy = (ball.vy || 0) * MY, v = Math.hypot(vx, vy), k = ball.state === 'roll' && v > 0.1 ? Math.min(cushion, 2.6 / v) : 0;
  ball.dv = { x: vx * k, y: vy * k };
  ball.owner = id; ball.state = 'held'; ball.flight = null; ball.trail = []; ball.vx = ball.vy = ball.vz = 0; ball.q = 1; ball.tt = 0; ball.pin = false; ball.net = null; ball.first = true; ball.os = undefined;
};
// the ball with a player (state 'held'), in metres. Standing or walking with it, it is under control at the foot he
// plays it with. Running with it, he plays it ahead with a touch, the grass slows it and it is at his foot again a few
// strides later: every touch is just firm enough for that (a good dribbler touches it more often and softer, at full
// speed it runs further ahead). A ball drifting off his line is touched back onto it. A ball put down for a set piece
// (pin) stays on its spot until he moves off with it.
// (2026: every touch sent it off at twice his speed and it nearly stopped before the next one)
const TOUCH = 3.4;   // m/s²: a ball that is stroked along loses pace quicker than one that rolls
function dribble(ball, o, dt) {
  const vx = o.vx * MX, vy = o.vy * MY, sp = Math.hypot(vx, vy);
  if (ball.pin && sp < 1.5) { ball.z = 0; return; }
  ball.pin = false;
  const ox = o.x * MX, oy = o.y * MY;
  let bx = ball.x * MX, by = ball.y * MY;
  const dv = ball.dv || (ball.dv = { x: 0, y: 0 });   // the ball's own velocity (m/s)
  const push = (sp - (ball.os ?? sp)) / dt; ball.os = sp;   // how hard he is speeding up
  ball.op = (ball.op ?? 0) + (clamp(push, -4, 4) - (ball.op ?? 0)) * Math.min(1, dt / 0.12);
  ball.tt = (ball.tt || 0) + dt;
  const gap = Math.hypot(bx - ox, by - oy);
  if (sp < 1.3 || o.state === 'duel' || gap > 2.6) {
    // at his feet: the sole draws it to the foot he plays it with, never faster than a foot moves
    // (also after a sudden stop or a sharp turn that left it behind)
    const fx = ox + Math.cos(o.face) * 0.5 - bx, fy = oy + Math.sin(o.face) * 0.5 - by, d = Math.hypot(fx, fy) || 1;
    const w = Math.min(gap > 2.6 ? 7 : 2.8, d / 0.17), e = 1 - Math.exp(-dt / 0.06);
    dv.x += (vx + (fx / d) * w - dv.x) * e; dv.y += (vy + (fy / d) * w - dv.y) * e;
    ball.first = false;
  } else {
    const w = Math.hypot(dv.x, dv.y), k = w > 1e-6 ? Math.max(0, w - (TOUCH + AIR * w * w) * dt) / w : 0; dv.x *= k; dv.y *= k;
    const ux = vx / sp, uy = vy / sp, rx = bx - ox, ry = by - oy, along = rx * ux + ry * uy, lat = -rx * uy + ry * ux;
    const foot = 0.5 + 0.045 * sp;
    // (taken on the run: the first touch already goes the way he is going)
    if (ball.first || (ball.tt > 0.2 && (along < foot || Math.abs(lat) > 0.75))) {
      let hx = ((o.sx ?? o.tx) - o.x) * MX, hy = ((o.sy ?? o.ty) - o.y) * MY;
      const hl = Math.hypot(hx, hy);
      if (hl > 1.5) { hx /= hl; hy /= hl; } else { hx = ux; hy = uy; }
      // the next touch comes after `beat` seconds: where he will be then, with the ball at his foot
      const beat = (0.34 + 0.0105 * sp * sp) * (1.22 - (0.44 * clamp(o.dri ?? 65, 1, 99)) / 100);
      const run = Math.max(1.2, sp + clamp(ball.op, -2, 3.5) * beat * 0.5) * beat;
      let mx = ux + hx, my = uy + hy; const ml = Math.hypot(mx, my);
      if (ml > 0.4) { mx /= ml; my /= ml; } else { mx = hx; my = hy; }
      const tx = ox + mx * run + hx * (foot + 0.1) - bx, ty = oy + my * run + hy * (foot + 0.1) - by, d = Math.hypot(tx, ty) || 1;
      const v0 = Math.min(d / beat + ((TOUCH + AIR * sp * sp) * beat) / 2, sp * 1.2 + 2.2);
      dv.x = (tx / d) * v0; dv.y = (ty / d) * v0; ball.tt = 0; ball.first = false;
    }
  }
  ball.x = (bx + dv.x * dt) / MX; ball.y = (by + dv.y * dt) / MY; ball.z = 0;
}
