import { PHYSICS, agility, controlTime, eta, maxForce, maxSpeed, reactionTime } from '../../engine/duels.mjs?v=1';
// Draft XI 2D — physics (prompt §1 Physics Engine, §3 movement, §5 ball).
// Runs with a fixed time step in match seconds; rendering interpolates between steps. Players are bodies with
// position, velocity, acceleration limits and a top speed from their Hız (pace); they steer towards a target the
// tactical engine gives them and brake before they reach it (no teleporting, no snapping). The ball has its own
// state: at a player's feet, in flight along the ground or in the air (with height), rolling free, or dead.
import { MX, MY, clamp, metres } from './saha.mjs?v=2';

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
export function makeBody({ x, y, pac = 70, age = 26, gk = false, posn = 65, dri = 65, attrs = {} }) {
  const top = maxSpeed(pac);
  const react = reactionTime({ posn, ...attrs });
  // acceleration–speed profile (in-situ A-S profile, Morin et al.): the push-off falls linearly with speed,
  // a(v) = A0 · (1 − v / S0); A0 ≈ 5.8–7.6 m/s² from Hız, S0 a little above the top speed he reaches in a match
  return { x, y, vx: 0, vy: 0, px: x, py: y, tx: x, ty: y, face: 0, mode: 'jog', top, acc: maxForce(attrs.acceleration ?? pac), turn: agility({ dri, ...attrs }), touch: controlTime(attrs.ft), s0: top * 1.08,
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

/** One step for a body. minute: match minute (fatigue); boost: short burst allowed (e.g. reaching a pass). */
export function stepBody(b, dt, minute) {
  b.px = b.x; b.py = b.y;
  b.clock = (b.clock || 0) + dt;
  const tired = 1 - 0.10 * (minute / 90) * (b.age >= 31 ? 1.35 : 1);
  // A change in ball trajectory supersedes the old tactical intention.
  // Keep steering towards the old point until the perception delay expires.
  if (b.notice > 0 && b.qx != null) {
    b.notice -= dt;
    b.qT = null;
    if (b.notice <= 0) { b.qx = b.tx; b.qy = b.ty; }
  } else if (b.qx == null || b.urgent || !b.react) { b.qx = b.tx; b.qy = b.ty; b.qT = null; }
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
  b.capS += clamp(capT - b.capS, -3.0 * dt, 2.5 * dt);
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
  // Mix avoidance into desired velocity BEFORE acceleration and turn caps.
  let ax = dx - cx + (b.avoidX || 0), ay = dy - cy + (b.avoidY || 0);
  const v = Math.hypot(cx, cy);
  if (v > 0.3) {
    const ux = cx / v, uy = cy / v;
    let along = ax * ux + ay * uy, side = -ax * uy + ay * ux;
    const up = pushAt(b, v, b.mode) * dt, down = BRAKE * dt, turnMax = (b.turn ?? TURN) * dt;
    along = clamp(along, -down, up);
    side = clamp(side, -turnMax, turnMax);
    ax = along * ux - side * uy; ay = along * uy + side * ux;
  } else {
    const amax = pushAt(b, v, b.mode) * dt, a = Math.hypot(ax, ay);
    if (a > amax) { ax *= amax / a; ay *= amax / a; }
  }
  cx += ax; cy += ay;
  b.effectiveSpeed = b.top * tired;
  const ceiling = b.effectiveSpeed, magnitude = Math.hypot(cx,cy);
  if (magnitude > ceiling) { cx *= ceiling/magnitude; cy *= ceiling/magnitude; }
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
// Closest approach of two moving bodies. Symmetric impulses give each
// player the opposite side of a collision, including exact head-on runs.
export function anticipate(teams, ball, off = false) {
  const list = [];
  for (const team of teams) for (const b of team) {
    if (!b) continue;
    b.avoidX = b.avoidY = 0;
    if (!off && !b.state) list.push(b);
  }
  for (let i=0; i<list.length; i++) for (let j=i+1; j<list.length; j++) {
    const a=list[i], b=list[j];
    const dx=(b.x-a.x)*MX, dy=(b.y-a.y)*MY;
    if (Math.abs(dx)>14 || Math.abs(dy)>14) continue;
    const vx=(b.vx-a.vx)*MX, vy=(b.vy-a.vy)*MY;
    const t=-(dx*vx+dy*vy)/(vx*vx+vy*vy || 1);
    if (t<=0 || t>PHYSICS.lookahead) continue;
    const x=dx+t*vx, y=dy+t*vy, gap=Math.hypot(x,y);
    if (gap>=PHYSICS.avoid) continue;
    // Do not steer challengers away from the ball.
    if (ball && metres(a,ball)<2.2 && metres(b,ball)<2.2) continue;
    const sign = vx*y-vy*x < 0 ? -1 : 1;
    const k = sign*PHYSICS.lateral*(1-gap/PHYSICS.avoid)*(1-t/PHYSICS.lookahead)/Math.hypot(vx,vy);
    a.avoidX+=vy*k; a.avoidY-=vx*k; b.avoidX-=vy*k; b.avoidY+=vx*k;
  }
}

// Earliest physical touch in this fixed step, with ETA breaking simultaneous
// contests. The passer is not a receiver, and a grounded keeper is eligible.
export function contactWinner(ball, teams, side, receiver) {
  if (ball.z >= PHYSICS.height || ball.x<0 || ball.x>100 || ball.y<0 || ball.y>100) return null;
  const arrival = b => eta(metres(b,ball), b.effectiveSpeed ?? b.top);
  const target = teams[side][receiver];
  let best = target ? arrival(target) : Infinity, winner = null;
  teams[1-side].forEach((b,i) => {
    if (!b || ['beaten','slide','dive'].includes(b.state) || metres(b,ball)>PHYSICS.radius) return;
    const t = arrival(b);
    if (t < best) { winner = [1-side,i]; best=t; }
  });
  return winner;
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
export function makeBall() {
  return { x: 50, y: 50, z: 0, px: 50, py: 50, pz: 0, vx: 0, vy: 0, owner: null, flight: null, state: 'dead', trail: [] };
}
/**
 * Start a flight from the ball's position to `to` lasting `dur` match seconds.
 * kind: 'ground' (passes along the floor, slowing down), 'air' (lofted: long ball, cross, clearance), 'shot', 'drive'.
 */
// z1: height the ball is at when the flight ends (a cross met by a head); the flight starts at the ball's own height
/** `bend` (metres, signed): the delivery's own swing (the engine's spin) — the lateral offset at the middle of the flight,
 *  back to zero where it lands, so the ball still arrives exactly where the engine put it. Left out: the automatic bend. */
export function kick(ball, to, dur, kind = 'ground', h = 0, onEnd = null, z1 = 0, bend = null) {
  globalThis.__kickLog?.push({ x: ball.x, y: ball.y, z: ball.z, kind, state: ball.state }); // test aid (touch audit)
  ball.flight = { fx: ball.x, fy: ball.y, fz: ball.z || 0, z1, tx: to.x, ty: to.y, t: 0, dur: Math.max(0.15, dur), kind, h, onEnd, bend };
  ball.race = null; ball.owner = null; ball.state = 'flight'; ball.trail = []; ball.hop = null; ball.dv = null; ball.pin = false;
}
export function stepBall(ball, dt, bodies, contest) {
  if (ball.fresh > 0) ball.fresh = Math.max(0, ball.fresh - dt);
  ball.px = ball.x; ball.py = ball.y; ball.pz = ball.z;
  if (ball.state === 'held' && ball.owner) {
    const o = bodies(ball.owner);
    if (o) dribble(ball, o, dt);
  } else if (ball.state === 'flight' && ball.flight) {
    const f = ball.flight;
    f.t += dt;
    const u = Math.min(1, f.t / f.dur);
    // ground: a rolling ball slows gently (off the foot at 1.3× its average speed, arriving at 0.7×; it used to
    // leave at 1.55× and arrive at 0.45×, so every pass looked whipped); air / shot: straight with height
    const s = f.kind === 'ground' ? u + 0.3 * u * (1 - u) : f.kind === 'drive' ? u + 0.25 * u * (1 - u) : u;
    ball.x = f.fx + (f.tx - f.fx) * s; ball.y = f.fy + (f.ty - f.fy) * s;
    const base = f.fz + (f.z1 - f.fz) * u;   // from the height it was struck at to the height it is met at
    // Lateral spin peaks halfway and always converges on the simulated contact point.
    if (f.kind === 'air' && (f.h > 0 || f.bend)) {
      const dx = (f.tx - f.fx) * MX, dy = (f.ty - f.fy) * MY;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        const bend = (f.bend != null ? f.bend : Math.sign(dx) * Math.min(length * 0.05, f.h * 0.32)) * 4 * u * (1 - u);
        ball.x -= dy / length * bend / MX;
        ball.y += dx / length * bend / MY;
      }
    }
    ball.z = f.kind === 'air' ? base + 4 * f.h * u * (1 - u) : f.kind === 'shot' ? base + f.h * Math.sin(Math.PI * u) : f.fz * (1 - u) * (1 - u);
    if (ball.trail.length > 14) ball.trail.shift();
    ball.trail.push([ball.x, ball.y, ball.z]);
    if (f.race && contest?.(f.race)) return;
    if (u >= 1) {
      const vx = (f.tx - f.fx) / f.dur, vy = (f.ty - f.fy) / f.dur;
      // hand over to the roll at the speed the flight ended with (ground 45 %, drive 75 %); a lofted ball bounces
      const keep = f.z1 > 0.2 ? 0.1 : f.kind === 'ground' ? 0.45 : f.kind === 'drive' ? 0.75 : 0.35;   // met in the air: it drops where it is
      ball.race = f.race; ball.flight = null; ball.state = 'roll'; ball.vx = vx * keep; ball.vy = vy * keep; ball.z = f.z1;
      // a ball still in the air drops to the grass; a lofted ball that lands bounces once
      ball.hop = f.z1 > 0.2 ? { t: 0, dur: 0.3 + 0.15 * f.z1, h: 0.15, z0: f.z1 }
        : f.kind === 'air' && f.h > 2 ? { t: 0, dur: 0.18 + Math.min(f.h, 12) * 0.03, h: Math.min(f.h, 12) * 0.1, z0: 0 } : null;
      f.onEnd?.();
    }
  } else if (ball.state === 'roll') {
    const k = Math.exp(-1.6 * dt);
    const travel = (1 - k) / 1.6;
    ball.x += ball.vx * travel; ball.y += ball.vy * travel;
    ball.vx *= k; ball.vy *= k;
    if (ball.hop) { const H = ball.hop; H.t += dt; const u = H.t / H.dur; if (u >= 1) { ball.hop = null; ball.z = 0; } else ball.z = H.z0 * (1 - u) + 4 * H.h * u * (1 - u); }
    if (ball.race && contest?.(ball.race)) return;
    if (Math.hypot(ball.vx * MX, ball.vy * MY) < 0.2 && !ball.hop) ball.state = 'dead';
  } else if (ball.state === 'dead' && ball.race && contest?.(ball.race)) return;
  else if (ball.hop || ball.z) { ball.hop = null; ball.z = 0; }
}
/**
 * A player takes the ball. First touch: a ball arriving with pace keeps a little of it (cushion share) and dies at his
 * feet over a few tenths of a second; it is not stopped dead.
 */
export const giveBall = (ball, id, cushion = 0.28) => {
  const moving = ball.state === 'roll';
  ball.dv = moving ? { x: (ball.vx || 0) * MX * cushion, y: (ball.vy || 0) * MY * cushion } : { x: 0, y: 0 };
  ball.race = null; ball.owner = id; ball.state = 'held'; ball.flight = null; ball.trail = []; ball.hop = null; ball.vx = ball.vy = 0; ball.tt = 0; ball.pin = false;
};
// the ball with a player (state 'held'), in metres. Standing or walking with it, it is under control at the foot he
// plays it with. Running with it, he plays it ahead with a touch — the ball rolls into his stride, he catches it up and
// touches it again (a bigger touch the faster he goes, a closer one for a good dribbler); a ball drifting off his line
// is touched back onto it. A ball put down for a set piece (pin) stays on its spot until he moves off with it.
function dribble(ball, o, dt) {
  const sp = Math.hypot(o.vx * MX, o.vy * MY);
  if (ball.pin && sp < 1.5) { ball.z = 0; return; }
  ball.pin = false;
  let bx = ball.x * MX, by = ball.y * MY;
  const ox = o.x * MX, oy = o.y * MY;
  const fx = ox + Math.cos(o.face) * 0.5, fy = oy + Math.sin(o.face) * 0.5;
  const dv = ball.dv || (ball.dv = { x: 0, y: 0 });
  ball.tt = (ball.tt || 0) + dt;
  bx += dv.x * dt; by += dv.y * dt;
  if (sp < 1.3 || o.state === 'duel') {
    const k = Math.exp(-7 * dt); dv.x *= k; dv.y *= k;
    const e = 1 - Math.exp(-dt / 0.14); bx += (fx - bx) * e; by += (fy - by) * e;
  } else {
    const k = Math.exp(-1.6 * dt); dv.x *= k; dv.y *= k;
    const ux = (o.vx * MX) / sp, uy = (o.vy * MY) / sp;
    const rx = bx - ox, ry = by - oy, along = rx * ux + ry * uy, lat = -rx * uy + ry * ux;
    if (ball.tt > 0.2 && (along < 0.55 || Math.abs(lat) > 0.9)) {
      let hx = ((o.sx ?? o.tx) - o.x) * MX, hy = ((o.sy ?? o.ty) - o.y) * MY;
      const hl = Math.hypot(hx, hy);
      if (hl > 1.5) { hx /= hl; hy /= hl; } else { hx = ux; hy = uy; }
      const ahead = 1.0 + 0.45 * sp;
      const ax = ox + hx * ahead - bx, ay = oy + hy * ahead - by, al = Math.hypot(ax, ay) || 1;
      const v0 = sp * (1.85 + 0.35 * (1 - clamp(o.dri ?? 65, 1, 99) / 100));
      dv.x = (ax / al) * v0; dv.y = (ay / al) * v0; ball.tt = 0;
    }
    // never far from him (a sudden stop, a sharp turn): beyond 3 m the ball is brought back to his feet
    if (Math.hypot(bx - ox, by - oy) > 3) { const e = 1 - Math.exp(-dt / 0.2); bx += (fx - bx) * e; by += (fy - by) * e; }
  }
  ball.x = bx / MX; ball.y = by / MY; ball.z = 0;
}
