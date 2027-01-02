// Draft XI 2D — goal replays. The screen remembers the last seconds it has drawn (positions only, in flat arrays) and
// plays a goal back from them in slow motion: the pass or cross, the finish, the net. Nothing is simulated again, so the
// replay shows exactly what was seen and the match behind it stands still. No canvas and no DOM: the tests run it headless.
import { clamp, lerp } from './saha.mjs?v=2';
import { DT } from './fizik.mjs?v=20270102-06da';

const N = 640;                                     // 12.8 match seconds at 50 steps a second
const B = 9;                                       // numbers kept per player: x y vx vy face stride stateT aim state
const STATES = ['', 'kick', 'slide', 'lunge', 'jump', 'duel', 'beaten', 'set', 'diveL', 'diveR'];
const turn = (a, b, t) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };

export function createRecorder() {
  const men = new Float32Array(N * 22 * B), on = new Uint8Array(N * 22), ball = new Float32Array(N * 4), time = new Float64Array(N);
  const extra = Array.from({ length: N }, () => ({ owner: null, state: 'dead', flight: null, ft: 0, side: -1, i: -1, windup: false }));
  let n = 0, from = 0, bx = 0, by = 0;             // frames written so far; the first one of this unbroken stretch
  return {
    /** the picture jumped (a cut, a set piece put in place): a replay never reaches back over it */
    cut() { from = n; },
    push(W, ctl) {
      const f = n % N, o = f * 22 * B;
      for (let s = 0; s < 2; s++) for (let i = 0; i < 11; i++) {
        const b = W.bodies[s][i], j = s * 11 + i, k = o + j * B;
        on[f * 22 + j] = b ? 1 : 0;
        if (!b) continue;
        men[k] = b.x; men[k + 1] = b.y; men[k + 2] = b.vx; men[k + 3] = b.vy; men[k + 4] = b.face; men[k + 5] = b.stride; men[k + 6] = b.stateT;
        men[k + 7] = b.aim && b.aim.until > W.time ? b.aim.until - W.time : 0; men[k + 8] = Math.max(0, STATES.indexOf(b.state || ''));
      }
      const q = W.ball, e = extra[f];
      if (Math.abs(q.x - bx) > 4 || Math.abs(q.y - by) > 3) from = n;   // a new ball was put down somewhere else
      bx = q.x; by = q.y;
      ball[f * 4] = q.x; ball[f * 4 + 1] = q.y; ball[f * 4 + 2] = q.z || 0; ball[f * 4 + 3] = q.fresh || 0;
      e.owner = q.owner; e.state = q.state; e.flight = q.flight; e.ft = q.flight ? q.flight.t : 0;
      e.side = ctl?.receiver ? ctl.receiver.side : -1; e.i = ctl?.receiver ? ctl.receiver.i : -1; e.windup = !!ctl?.windup;
      time[f] = W.time; n++;
    },
    /** What to show of the goal scored now: { a, b } frames, when the shot was struck (and where: x, y) and when it went
     *  in; null when there is too little to show (a goal straight after a cut). */
    plan() {
      const last = n - 1, first = Math.max(from, n - N + 2);
      if (last - first < 40) return null;
      // back from now to the shot that went in, then to the pass, cross or carry before it
      let goal = last, k = last;
      while (k > first && extra[k % N].flight?.kind !== 'shot') k--;
      if (k <= first) return null;
      goal = k; const shotFlight = extra[k % N].flight;
      while (k > first && extra[(k - 1) % N].flight === shotFlight) k--;
      const shot = k;
      let a = shot;
      const before = shot - first;
      // the delivery: the last ball played before the shot, with the moment it left the foot
      let d = shot - 1; while (d > first && !extra[d % N].flight) d--;
      if (d > first) { const fl = extra[d % N].flight; while (d > first && extra[(d - 1) % N].flight === fl) d--; a = d - 30; }
      a = clamp(a, shot - 215, shot - 75);         // 1.5–4.3 match seconds before the shot
      a = Math.max(a, first + Math.min(8, before));
      if (shot - a < 12) return null;
      const b = Math.min(last, goal + 45);         // and 0.9 s of the net
      return { a, b, shot, goal, x: ball[(shot % N) * 4], y: ball[(shot % N) * 4 + 1] };
    },
    /** A world the renderer can draw, at frame u (fractional). */
    world(W) {
      const V = { lineup: W.lineup, tactic: W.tactic, minute: W.minute, time: 0, bodies: [0, 1].map((s) => Array.from({ length: 11 }, (_, i) => ({ gk: W.bodies[s][i]?.gk ?? false }))), ball: { trail: [] } };
      const ctl = { windup: false, receiver: null };
      const men22 = V.bodies.map((t) => t.slice());
      return { W: V, ctl, at(u) {
        const k0 = Math.floor(u), t = u - k0, f0 = k0 % N, f1 = (k0 + 1) % N;
        V.time = lerp(time[f0], time[f1], t);
        for (let s = 0; s < 2; s++) for (let i = 0; i < 11; i++) {
          const j = s * 11 + i;
          if (!on[f0 * 22 + j] || !on[f1 * 22 + j]) { V.bodies[s][i] = null; continue; }
          const b = (V.bodies[s][i] = men22[s][i]), p = (f0 * 22 + j) * B, q = (f1 * 22 + j) * B;
          b.x = b.px = lerp(men[p], men[q], t); b.y = b.py = lerp(men[p + 1], men[q + 1], t);
          b.vx = lerp(men[p + 2], men[q + 2], t); b.vy = lerp(men[p + 3], men[q + 3], t);
          b.face = turn(men[p + 4], men[q + 4], t); b.stride = lerp(men[p + 5], men[q + 5], t);
          b.state = STATES[men[p + 8]]; b.stateT = Math.max(0, men[p + 6] - t * DT); b.aim = men[p + 7] > 0 ? { until: V.time + Math.max(0, men[p + 7] - t * DT) } : null;
        }
        const e = extra[f0], g = extra[f1], L = V.ball;
        L.x = L.px = lerp(ball[f0 * 4], ball[f1 * 4], t); L.y = L.py = lerp(ball[f0 * 4 + 1], ball[f1 * 4 + 1], t); L.z = L.pz = lerp(ball[f0 * 4 + 2], ball[f1 * 4 + 2], t);
        L.fresh = ball[f0 * 4 + 3]; L.owner = e.owner; L.state = e.state; L.vx = L.vy = 0;
        L.flight = e.flight ? { ...e.flight, t: g.flight === e.flight ? lerp(e.ft, g.ft, t) : e.ft } : null;
        L.trail = [];
        if (e.flight) for (let k = k0; k >= Math.max(0, k0 - 26) && k > n - N && extra[k % N].flight === e.flight; k--) L.trail.unshift([ball[(k % N) * 4], ball[(k % N) * 4 + 1], ball[(k % N) * 4 + 2]]);
        ctl.windup = e.windup; ctl.receiver = e.side >= 0 ? { side: e.side, i: e.i } : null;
      } };
    },
  };
}

/** How fast the film runs (match seconds per real second) at frame u: quick through the delivery, slow on the finish. */
export function filmSpeed(p, u) {
  if (u < p.shot - 16) return clamp(((p.shot - 16 - p.a) * DT) / 2.2, 0.75, 1.5);   // the move in at most ~2.6 s
  if (u < p.goal + 4) return clamp(((p.goal + 20 - p.shot) * DT) / 2, 0.36, 0.6);     // the strike, the flight and the net in ~2 s
  return 0.75;
}
/** Real seconds the film lasts. */
export function filmLength(p) { let t = 0; for (let u = p.a; u < p.b; u++) t += DT / filmSpeed(p, u); return t; }
