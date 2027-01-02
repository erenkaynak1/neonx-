// Draft XI 2D — broadcast camera and tension. Both only read the state of play; neither moves a player, the ball or a
// result, and nothing here touches the canvas, so the tests run the same code without a browser.
//   aimCamera  where to look: the whole pitch while a side builds up, closer as the attack goes forward, the goal in the
//              picture from the last third on (on a phone a man is ~13 px tall with the whole pitch in view, ~24 px here)
//   createCamera  eases there like a camera on a tripod (a spring with its own speed, never a jump), keeps the ball in
//              the picture and the picture on the pitch
//   aimFilm    the same for a goal replay, closer: the man who scores and the goal fill the picture between them
//   tension    0 … 1, how close this is to a goal: drives the crowd and the pace of the picture
import { GOAL_HALF, MX, MY, clamp, lerp } from './saha.mjs?v=2';

// zoom by the depth of the ball towards the goal attacked (0 own goal line … 100 theirs)
const ZOOM = [[0, 1], [42, 1], [52, 1.16], [62, 1.38], [74, 1.62], [84, 1.8], [100, 1.86]];
const curve = (T, v) => { for (let k = 1; k < T.length; k++) if (v < T[k][0]) return lerp(T[k - 1][1], T[k][1], clamp((v - T[k - 1][0]) / (T[k][0] - T[k - 1][0]), 0, 1)); return T[T.length - 1][1]; };
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SET_ZOOM = { corner: 1.7, fk_wall: 1.72, fk_box: 1.6, penalty: 1.9, kickoff: 1, goalkick: 1 };
export const WIDE = { x: 50, y: 50, z: 1 };

/** ctl: the director's state. shotNext: a shot is the next thing to happen. */
export function aimCamera(W, ctl, shotNext = false) {
  const b = W.ball, side = ctl?.set ? ctl.set.side : ctl?.poss;
  if (!ctl || side == null) return WIDE;
  const f = b.state === 'flight' ? b.flight : null;
  // it leads a pass to where it is going instead of chasing it
  const p = f ? { x: lerp(b.x, f.tx, 0.5), y: lerp(b.y, f.ty, 0.5) } : { x: b.x + (b.vx || 0) * 0.25, y: b.y + (b.vy || 0) * 0.25 };
  const goalY = side === 0 ? 100 : 0, d = clamp(side === 0 ? p.y : 100 - p.y, 0, 100);
  if (ctl.set && ctl.set.kind in SET_ZOOM) {
    const z = SET_ZOOM[ctl.set.kind];
    return z === 1 ? WIDE : { x: lerp(50, p.x, 0.5), y: lerp(p.y, goalY, 0.5), z };
  }
  let z = curve(ZOOM, d);
  if (f?.kind === 'shot' || ctl.celebrate || (shotNext && d > 64)) z = Math.max(z, 1.9);
  const t = smooth(48, 76, d);                                    // how much of the goal it already wants in the picture
  // hold: a side that plays the ball back to keep its attack going does not make the picture pull out at once
  return { x: lerp(50, p.x, lerp(0.75, 0.62, t)), y: lerp(p.y + (goalY > 50 ? 7 : -7), lerp(p.y, goalY, 0.38), t), z, hold: d > 36 };
}

/** ball: the ball now, p: the plan of the film (tekrar.mjs: where the shot was struck), team: who scored, view: { w, h }
 *  the visible size at zoom 1. The smallest picture that holds the ball, the shooter and the whole goal: it closes in by
 *  itself as the move comes nearer, and at the strike the finish fills the screen. */
export function aimFilm(ball, p, team, view) {
  const goalY = team === 0 ? 100 : 0, out = team === 0 ? 1 : -1, w = view?.w || 105, h = view?.h || 103;
  const l = Math.min(p.x, ball.x, 50 - GOAL_HALF) - 5 / MX, r = Math.max(p.x, ball.x, 50 + GOAL_HALF) + 5 / MX;
  const near = goalY - out * (Math.max(Math.abs(goalY - p.y), Math.abs(goalY - ball.y)) + 6 / MY), far = goalY + (out * 3.5) / MY;
  const z = clamp(Math.min(w / (r - l), h / Math.abs(far - near)), 1.5, 2.8), spare = Math.max(0, (w / z - (r - l)) / 2), mid = (l + r) / 2;
  return { x: mid + clamp((ball.x - mid) * 0.5, -spare, spare), y: (near + far) / 2, z, quick: 1.5 };
}

// a critically damped spring: starts and stops softly whatever the target does
function damp(c, k, target, time, dt) {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), gap = c[k] - target, tmp = (c['v' + k] + w * gap) * dt;
  c['v' + k] = (c['v' + k] - w * tmp) * e;
  c[k] = target + (gap + tmp) * e;
}
/** view(): { w, h } the visible size at zoom 1 in pitch units, { l, r, b, t } how far the picture may reach. */
export function createCamera() {
  const c = { x: 50, y: 50, z: 1, vx: 0, vy: 0, vz: 0 };
  return {
    get x() { return c.x; }, get y() { return c.y; }, get z() { return c.z; },
    snap(a) { c.x = a.x; c.y = a.y; c.z = a.z; c.vx = c.vy = c.vz = 0; },
    step(dt, a, ball, view) {
      if (!(dt > 0)) return;
      const q = a.quick || 1;                                     // replays and shots are followed more closely
      damp(c, 'z', a.z, (a.z > c.z ? 0.85 : a.hold ? 2.6 : 1.05) / q, dt);
      damp(c, 'x', a.x, 0.55 / q, dt); damp(c, 'y', a.y, 0.55 / q, dt);
      // the ball never leaves the picture: when it runs towards an edge the camera turns with it
      if (ball && view && c.z > 1.02) {
        const hw = (view.w / c.z / 2) * 0.84, hh = (view.h / c.z / 2) * 0.86, k = 1 - Math.exp(-dt / 0.1);
        const ex = ball.x - c.x, ey = ball.y - c.y;
        if (Math.abs(ex) > hw) c.x += (ex - Math.sign(ex) * hw) * k;
        if (Math.abs(ey) > hh) c.y += (ey - Math.sign(ey) * hh) * k;
      }
    },
  };
}

/** How close this is to a goal. minute, margin: a tight game late on is never quite calm. */
export function tension(W, ctl, minute = 0, margin = 0) {
  if (!ctl) return 0;
  const late = minute >= 78 && Math.abs(margin) <= 1 ? 0.14 : 0;
  if (ctl.celebrate) return 1;
  if (ctl.set) return Math.min(1, ({ penalty: 0.95, fk_wall: 0.7, corner: 0.55, fk_box: 0.5 }[ctl.set.kind] ?? 0.08) + late);
  if (ctl.dead || ctl.poss == null) return late;
  const b = W.ball, f = b.state === 'flight' ? b.flight : null;
  if (f?.kind === 'shot') return 1;
  const d = ctl.poss === 0 ? b.y : 100 - b.y, wide = Math.abs(b.x - 50) * MX;
  return Math.min(1, smooth(52, 92, d) * (0.95 - 0.25 * smooth(18, 32, wide)) + late);
}
/** Metres per pitch unit, for callers that set up a view. */
export const UNIT = { x: MX, y: MY };
