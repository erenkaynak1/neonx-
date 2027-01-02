// Draft XI 2D — tactical engine (prompt §1 Tactical Engine, §3, §7, §8).
// Gives every player a target and a pace each decision tick (every 0.2 s). The match engine has already decided what
// happens; this layer only shows *how* — so the eleven men of a side move as one team:
//
//   without the ball — one back line with one shared height (it steps up and drops together, faster when it drops),
//     a midfield line and a front line at fixed distances in front of it, the whole block sliding across to the ball
//     side (the far full-back tucks in, the centre-backs stay connected) and narrowing when the ball is wide. Which
//     line a man stands in comes from the press setting, so the shape changes with the tactic: a 4-3-3 presses as
//     4-1-2-3, defends as 4-1-4-1 in a mid block and as 4-5-1 deep. The first defender goes to the ball (goal-side, he
//     jockeys), the second covers behind him, the third shuts the most dangerous passing lane; everybody else holds
//     his place in the block. Near our goal the defenders pick up the attackers in their zone (goal-side), midfielders
//     track runners into the box. The keeper stands on the angle between the ball and the goal.
//   with the ball — a shape for the phase (build-up with split centre-backs and wide full-backs, progression with
//     the ball-side triangle, the final third with five lanes and a rest defence of two or three behind the ball) and
//     timed runs: overlaps, underlaps, runs on the shoulder of the last defender, a striker dropping short, the passer
//     moving on after his pass, the box filled for a cross. A run lasts a few seconds, then the man drifts back.
//   transitions — a side that loses the ball counter-presses for a moment with the nearest two or three, the rest
//     run back into the block; a side that wins it (counter plan, or a ball won high) breaks forward at speed.
//
// Team-level state (the line height, where the block is, who presses, the runs) lives in W.ts and is smoothed, so the
// whole team reacts together and nobody's target jumps about. Nothing here is random: the "dice" for a run are a hash
// of the player and the moment, so the same match always looks the same.
// Player roles are not used: behaviour follows the position the player plays (the user's decision).
import { FORMATIONS, zonePoint } from '../../engine/formations.mjs?v=3';
import { MX, MY, clamp, lerp, toRel, fromRel, onPitch, metres, GOAL_HALF, BOX } from './saha.mjs?v=2';

const DEF = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB']), FULL = new Set(['LB', 'RB', 'LWB', 'RWB']);
const WIDE = new Set(['LM', 'RM', 'LW', 'RW']), MID = new Set(['DM', 'CM', 'AM']);
const PW = 68;            // pitch width, metres

/** Formation slots → base positions in the team frame (u lateral, v depth), with and without the ball. */
export function basePositions(formation, lineup) {
  const tpl = Object.fromEntries((FORMATIONS[formation] || FORMATIONS['4-3-3']).map((s) => [s[0], s]));
  return lineup.map((pl) => {
    const key = pl.pos || pl.slot;
    const s = tpl[key] || [key, '', pl.mevki, 'C3', 'C3'];
    const a = zonePoint(s[3]), d = zonePoint(s[4]);
    return { poss: { u: a.x / 6.8, v: a.y / 10.5 }, def: { u: d.x / 6.8, v: d.y / 10.5 } };
  });
}

// ── frames and small helpers ──
// team frame in metres: X across (0 = the side's left touchline when attacking), Y from its own goal line (0) to the
// opponent's (105)
const tf = (side, p) => (side === 0 ? { X: p.x * MX, Y: p.y * MY } : { X: (100 - p.x) * MX, Y: (100 - p.y) * MY });
const pf = (side, X, Y) => (side === 0 ? { x: X / MX, y: Y / MY } : { x: 100 - X / MX, y: 100 - Y / MY });
const dM = (a, b) => Math.hypot(a.X - b.X, a.Y - b.Y);
const norm = (v) => { const d = Math.hypot(v.x, v.y) || 1; return { x: v.x / d, y: v.y / d }; };
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
// deterministic dice in [0, 1) for one player at one moment
function dice(a, b, c) {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 13, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// depth in a side's frame (0 own goal … 100 opponent goal), pitch units
const depth = (side, p) => (side === 0 ? p.y : 100 - p.y);
/** the attacking side's offside line in its own frame (pitch units): second-last opponent (keeper included) or the ball */
export function offsideLine(W, att, ballV) {
  const vs = W.bodies[1 - att].map((o) => (o ? depth(att, o) : null)).filter((v) => v != null).sort((x, y) => y - x);
  return Math.max(vs[1] ?? 100, ballV);
}

function teamState(W, side) {
  W.ts ||= [null, null];
  return (W.ts[side] ||= { t: null, has: null, lostAt: -99, wonAt: -99, counterUntil: -99, lineY: null, bX: null, bY: null,
    press: { first: -1, second: -1, third: -1 }, runs: {}, cool: {}, lastHolder: -1, holderSince: 0, sm: [], phase: null });
}

/**
 * W: { bodies[side][i], ball, lineup[side][i] {id, mevki}, base[side][i], tactic[side], attrs, time, ts }
 * P (from the director): { poss, holder: [side,i] | null, receiver: {side,i,at,eta} | null, runner: [side,i] | null,
 *   presser: [side,i] | null, set: { kind, side, at, taker } | null, celebrate: { side, i, flag } | null, dead: bool,
 *   next: [{ type, key, to, at }] (the next engine events: who is about to receive, run, cross) }
 */
export function updateTargets(W, P) {
  const now = W.time || 0;
  for (let side = 0; side < 2; side++) {
    const ts = teamState(W, side);
    const dt = ts.t == null ? 0 : clamp(now - ts.t, 0, 0.6);
    ts.t = now;
    const has = P.poss === side;
    if (ts.has !== has) {
      if (ts.has != null && P.poss != null) {
        if (has) {
          ts.wonAt = now;
          // a break: the counter plan, or a ball won high up the pitch (the opponent is caught turned)
          const T = W.tactic?.[side] || {}, bY = tf(side, W.ball).Y;
          if (T.onWin === 'counter' || (bY > 55 && T.press === 'high')) ts.counterUntil = now + 6;
        } else ts.lostAt = now;
      }
      ts.has = has; ts.press = { first: -1, second: -1, third: -1 }; ts.runs = {};
    }
    const C = context(W, P, side, ts, dt, now);
    const out = W.bodies[side].map(() => null);
    const open = P.set && OPEN_SET.has(P.set.kind);
    if (P.celebrate) celebration(W, P, side, out);
    else if (P.set && !open) {
      setPiece(W, P, side, out, C.ball);
      // 0.6: the man the engine has winning the header of a corner / box free kick takes his place where it will drop
      // before it is struck (he was left on his set-piece spot and arrived metres after the ball)
      const sh = P.setHeader;
      if ((P.set.kind === 'corner' || P.set.kind === 'fk_box') && sh && sh[0] === side && W.bodies[side][sh[1]]) out[sh[1]] = { ...sh.at, mode: metres(W.bodies[side][sh[1]], sh.at) > 15 ? 'sprint' : 'run', free: true };
    }
    else if (has) attack(W, P, side, out, C);
    else defend(W, P, side, out, C);
    // a throw-in or a free kick out on the pitch is taken in the shape of open play: only the taker goes to the ball
    if (open && P.set.taker?.[0] === side && W.bodies[side][P.set.taker[1]] && !same(P.holder, P.set.taker)) out[P.set.taker[1]] = { ...P.set.at, mode: 'run', free: true };
    if (!P.celebrate && !(P.set && !open)) individual(W, P, side, out, C.ball, C);
    spacing(W, side, out, P);
    // a corner: the defender picks up his man from a step away, not on top of him (their markers hid each other)
    if (P.set && P.set.kind === 'corner' && P.set.side !== side && W.ball.state !== 'flight') apart(W, side, out, 2.2);
    // a free kick: the other side gives the ball 9.15 m until it is taken
    if (P.set && FK.has(P.set.kind) && P.set.side !== side) keepOff(W, side, out, P.set.at, P.set.kind === 'fk_wall' ? 9.45 : 9.15);
    if (P.set?.kind === 'fk_wall' && P.set.side === side) apart(W, side, out, 1.6);
    const calm = !!P.dead;
    W.bodies[side].forEach((b, i) => {
      const o = out[i];
      if (!o || !b) return;
      // a man in his place is never frozen: small weight shifts and half steps, each on his own slow rhythm (the back
      // line much less, so it stays a line); men in the action and set pieces are left exactly where they are sent
      if (!P.set && !P.celebrate && !o.free && !o.press && !o.run && W.lineup[side][i].mevki !== 'GK') {
        const d = metres(b, o);
        if (d < 4) {
          const a = (o.back ? 0.3 : 0.6) * (1 - d / 4), ph = side * 5.1 + i * 1.9;
          o.x += (a * Math.sin(now * (0.47 + 0.06 * (i % 5)) + ph)) / MX;
          o.y += (0.7 * a * Math.cos(now * (0.39 + 0.05 * (i % 4)) + ph * 1.3)) / MY;
        }
      }
      const goal = onPitch(o, o.free ? -1 : 0.8);
      let p = goal;
      // a man holding his place in the shape: the place moves at the pace a team shifts at (≤ 6.5 m/s; 8 on a recovery
      // run), so a change of phase, a switch of play or a turnover never makes it jump — he runs where the shape is
      // going, at a pace chosen by how far that is. Coming back from an action (a press, a run) it starts from where he is.
      if (!P.set && !P.celebrate && !o.free && !o.press && !o.run && !o.mark && !o.sup && W.lineup[side][i].mevki !== 'GK') {
        let sm = ts.sm[i];
        if (!sm || dt === 0) sm = ts.sm[i] = { x: goal.x, y: goal.y, t: now };
        else if (now - sm.t > 0.5) sm = ts.sm[i] = { x: b.x, y: b.y, t: now };
        // unless he is needed back a man lets his place drift at a pace by his distance from the ball: 15–30 m away at
        // 5.5 m/s, 30 m+ at a walk. The block's every shift used to move them all at up to 6.5 m/s: the men far from the
        // ball walked 32 % of the time (real ~60 %; now 58 %, the back line as straight as before: 1.75 m / 1.72 m)
        // (on the wings plan the wingers of the side with the ball keep their pace: holding the width is their job)
        const holdW = has && C.T.direction === 'wings' && WIDE.has(W.lineup[side][i].mevki);
        // …and the side with the ball pushes up behind its attack at a jog: at a walk its centre-backs and far full-back
        // were still in their own half when the ball was in the last 30 m (3.1 outfield men there; real matches 1.1)
        const up = has && (side === 0 ? goal.y - sm.y : sm.y - goal.y) * MY > 3;
        const bd = metres(b, C.ball), lim = (o.urg ? 8 : bd > 30 && !holdW ? (up ? 3.4 : 1.6) : bd > 15 ? 3.8 : 5) * dt;
        const ex = (goal.x - sm.x) * MX, ey = (goal.y - sm.y) * MY, e = Math.hypot(ex, ey);
        if (e <= lim) { sm.x = goal.x; sm.y = goal.y; } else { sm.x += (ex / e) * lim / MX; sm.y += (ey / e) * lim / MY; }
        sm.t = now;
        p = { x: sm.x, y: sm.y };
      } else ts.sm[i] = null;
      b.tx = p.x; b.ty = p.y;
      let mode = o.mode || paceFor(b, goal, o.urg || 0, metres(b, C.ball) > 30, has && depth(side, goal) > depth(side, b));
      if (calm && !o.free && (mode === 'sprint' || mode === 'run') && !o.mode) mode = 'jog';
      const why = o.press ? 'press' + o.press : o.run ? 'run' : o.mark ? 'mark' : o.free ? 'free' : o.sup ? 'support' : o.urg ? 'recover' : 'shape';
      if (why !== b.why) b.paceT = -9;   // a new job sets its own pace at once (his legs still slow down over a few strides)
      b.mode = holdPace(b, mode, now);
      b.urgent = !!(o.free || o.press);
      b.why = why;   // (also an inspection aid)
      b.marking = !!o.mark;
      const aim = b.aim && now < b.aim.until ? b.aim : null;   // shaping to play a pass (the director's)
      b.lookX = aim ? aim.x : o.look ? o.look.x : C.ball.x; b.lookY = aim ? aim.y : o.look ? o.look.y : C.ball.y;
    });
  }
}

const OPEN_SET = new Set(['throw', 'fk']);
const FK = new Set(['fk', 'fk_wall', 'fk_box']);

// what a side sees this tick: the ball, where it is going, and the smoothed reference the block follows
function context(W, P, side, ts, dt, now) {
  const ball = { x: W.ball.x, y: W.ball.y };
  let aim = ball;
  if (W.ball.state === 'flight' && W.ball.flight) aim = P.receiver?.at || { x: W.ball.flight.tx, y: W.ball.flight.ty };
  else if (W.ball.state === 'roll') aim = { x: ball.x + (W.ball.vx || 0) * 0.45, y: ball.y + (W.ball.vy || 0) * 0.45 };
  aim = { x: clamp(aim.x, 0, 100), y: clamp(aim.y, 0, 100) };
  const bp = tf(side, aim);
  // the block follows the ball at the pace a team can shift at: a switch of play takes it a moment to cover
  if (ts.bX == null || dt === 0 || P.set) { ts.bX = bp.X; ts.bY = bp.Y; }
  else {
    const k = 1 - Math.exp(-dt / 0.3);
    ts.bX += clamp((bp.X - ts.bX) * k, -9 * dt, 9 * dt);
    ts.bY += clamp((bp.Y - ts.bY) * k, -11 * dt, 11 * dt);
  }
  return {
    W, P, side, ts, dt, now, ball, aim, bp, ref: { X: ts.bX, Y: ts.bY },
    T: W.tactic?.[side] || {}, L: W.lineup[side], B: W.base?.[side], bodies: W.bodies[side],
    opp: W.bodies[1 - side], oppL: W.lineup[1 - side], attrs: W.attrs?.[side] || [],
  };
}

// a man speeds up at once but eases off only after holding a pace for a moment: the pace does not flip between run
// and sprint every decision tick, which read as surging
const LV = { walk: 0, jog: 1, run: 2, sprint: 3 };
function holdPace(b, want, t) {
  const cur = b.mode in LV ? b.mode : 'jog';
  if (want === cur) return cur;
  if (LV[want] < LV[cur] && t - (b.paceT ?? -9) < 0.8) return cur;
  b.paceT = t;
  return want;
}
// pace from the distance to cover: a man in shape walks and jogs and runs when the block has to shift — he does not
// sprint to a place in the shape. Urgency 1 (caught ahead of the ball while it comes at our half) means a sprint back;
// ½ (back towards the block, the ball still far) a run sooner. Hysteresis at the thresholds, so the pace does not flicker.
// A man far from the ball (> 30 m) is in less of a hurry: he walks a few metres behind his place and jogs further
// before he runs (they jogged and ran as much as the men round the ball: 32 % of their time under 2 m/s, real ~60 %).
// `up`: he is stepping up with his side's attack: he jogs up behind it instead of walking.
function paceFor(b, p, urg = 0, far = false, up = false) {
  const d = Math.hypot((p.x - b.x) * MX, (p.y - b.y) * MY);
  const th = urg >= 1 ? [1.5, 4.5, 11] : urg > 0 ? [2.5, 9, Infinity] : far ? [up ? 4 : 7, 16, Infinity] : [4.2, 13, Infinity];
  const want = d > th[2] ? 'sprint' : d > th[1] ? 'run' : d > th[0] ? 'jog' : 'walk';
  const cur = b.mode in LV ? b.mode : 'jog';
  if (Math.abs(LV[want] - LV[cur]) !== 1) return want;
  const edge = th[Math.min(LV[want], LV[cur])];
  return Math.abs(d - edge) < 1.2 ? cur : want;
}

// ── without the ball ──
// the line each man defends in: back line, a holding midfielder screening it, the midfield line, the front line
// (and a "10" just behind it). Wingers drop into midfield unless the side presses high; a "10" drops into the
// midfield line in a low block. A lone holding midfielder screens only if three others make the midfield line.
function defRoles(L, bodies, pressMode) {
  const r = L.map((pl, i) => {
    if (!bodies[i]) return null;
    const m = pl.mevki;
    if (m === 'GK') return 'gk';
    if (DEF.has(m)) return 'back';
    if (m === 'ST') return 'front';
    if (m === 'AM') return pressMode === 'low' ? 'mid' : 'front2';
    if (m === 'LW' || m === 'RW') return pressMode === 'high' ? 'front' : 'mid';
    return 'mid';
  });
  const dms = r.map((x, i) => (x === 'mid' && L[i].mevki === 'DM' ? i : -1)).filter((i) => i >= 0);
  const others = r.filter((x, i) => x === 'mid' && L[i].mevki !== 'DM').length;
  if (dms.length === 1 && others >= (pressMode === 'high' ? 2 : 3)) r[dms[0]] = 'screen';
  if (!r.includes('front') && r.includes('front2')) r[r.indexOf('front2')] = 'front';
  return r;
}
// lateral spacing inside a line, by the number of men in it (metres between neighbours)
const GAP = { back: [0, 0, 11.5, 11.2, 11, 9.8, 8.8], mid: [0, 0, 12, 11.8, 11.4, 9.6, 8.6], front: [0, 0, 12, 15, 14, 12] };
function layoutLine(n, kind, centre, scale) {
  if (!n) return [];
  const g = (GAP[kind][n] ?? 9) * scale;
  const xs = Array.from({ length: n }, (_, k) => centre + (k - (n - 1) / 2) * g);
  // the line slides as one: nobody is squeezed against a touchline
  const lo = 3 - xs[0], hi = xs[n - 1] - (PW - 3);
  const sh = lo > 0 ? lo : hi > 0 ? -hi : 0;
  return xs.map((x) => x + sh);
}

function defend(W, P, side, out, C) {
  const { T, L, B, bodies, ts, dt, now, opp, oppL } = C;
  const ref = C.ref, raw = C.bp;
  const lineMode = T.line || 'mid', pressMode = T.press || 'mid', closed = T.closed || 'balanced';
  const goal = { X: 34, Y: 0 };
  // the man on the ball (or the one it is going to): pressing starts from him
  let hj = -1;
  if (W.ball.owner && W.ball.owner[0] !== side) hj = W.ball.owner[1];
  else if (P.holder && P.holder[0] !== side) hj = P.holder[1];
  else if (P.receiver && P.receiver.side !== side) hj = P.receiver.i;
  const hb = hj >= 0 ? opp[hj] : null;
  // ── the back line's height: from the line setting and the depth of the ball, never in front of the ball; it drops
  // into the box for a cross, drops a few metres when the ball is free (a ball over the top is on) ──
  const L0 = lineMode === 'high' ? 39 : lineMode === 'low' ? 23 : 31, kL = lineMode === 'high' ? 0.55 : lineMode === 'low' ? 0.42 : 0.5;
  let lineT = L0 + kL * (ref.Y - 52.5);
  if (ref.Y < 38) lineT = Math.min(lineT, 3 + 0.55 * ref.Y);
  if (Math.abs(ref.X - 34) > 17 && ref.Y < 32) lineT = Math.min(lineT, 6 + 0.3 * ref.Y);
  let pressured = false;
  if (hb) { const h = tf(side, hb); bodies.forEach((b, i) => { if (b && L[i].mevki !== 'GK' && dM(tf(side, b), h) < 4.5) pressured = true; }); }
  if (!pressured && ref.Y > 30 && !P.dead) lineT -= 3;
  lineT = clamp(lineT, 5.5, Math.max(5.5, Math.min(55, ref.Y - 5)));
  if (ts.lineY == null || dt === 0) ts.lineY = lineT;
  else { const k = 1 - Math.exp(-dt / 0.35); ts.lineY += clamp((lineT - ts.lineY) * k, -5.5 * dt, 3.2 * dt); }
  const lineY = ts.lineY;
  // ── the lines and the lateral slide ──
  const role = defRoles(L, bodies, pressMode);
  // how far it slides with the ball: less and less as the ball gets near our goal, the men stay in front of it. With the
  // ball out wide in the last 30 m the back four had slid 11 m and the men before it 13 m; in the real matches 6.5 and 7 m
  const near = clamp((ref.Y - 15) / 40, 0, 1);
  const shift = (closed === 'centre' ? 0.42 : closed === 'wings' ? 0.56 : 0.49) - 0.3 * (1 - near);
  const bx = ref.X - 34, wideK = clamp((Math.abs(bx) - 6) / 22, 0, 1);
  const scale = (closed === 'centre' ? 0.9 : closed === 'wings' ? 1.06 : 1) * (1 - (closed === 'centre' ? 0.15 : 0.1) * wideK);
  const centre = { back: 34 + bx * shift, mid: 34 + bx * (shift + 0.07 * near), front: 34 + bx * (shift + 0.02) };
  const gapMid = pressMode === 'high' ? 12.5 : pressMode === 'low' ? 9.5 : 11;
  const gapFront = pressMode === 'high' ? 13 : pressMode === 'low' ? 9 : 11;
  let midY = lineY + gapMid;
  if (ref.Y < 40) midY = Math.min(midY, Math.max(lineY + 7, ref.Y + 1));   // the ball near our box: midfield drops to it
  const frontY = Math.max(midY + gapFront, Math.min(lineY + gapMid + gapFront, 40));
  const depthOf = { back: lineY, screen: lineY + (pressMode === 'low' ? 5.5 : 6.5), mid: midY, front: frontY, front2: frontY - 7 };
  const baseU = (i) => (B ? B[i].def.u : 50);
  const place = (excl) => {
    const pos = {};
    for (const kind of ['back', 'mid', 'front']) {
      const members = role.map((r, i) => (r === kind && !excl.has(i) ? i : -1)).filter((i) => i >= 0).sort((a, b) => baseU(a) - baseU(b));
      const xs = layoutLine(members.length, kind, centre[kind], scale);
      members.forEach((i, k) => {
        // the men furthest from the ball stand a little deeper (covering across), the line still reads straight
        const far = Math.abs(xs[k] - ref.X);
        const dy = kind === 'back' ? -clamp((far - 10) * 0.05, 0, 1.4) : kind === 'mid' ? -clamp((far - 12) * 0.08, 0, 3) : 0;
        pos[i] = { X: xs[k], Y: depthOf[kind] + dy, kind };
      });
    }
    role.forEach((r, i) => {
      if (excl.has(i)) return;
      if (r === 'screen') pos[i] = { X: 34 + bx * lerp(0.24, 0.5, near), Y: depthOf.screen, kind: r };
      else if (r === 'front2') pos[i] = { X: 34 + bx * (shift + 0.1), Y: depthOf.front2, kind: r };
    });
    return pos;
  };
  let pos = place(new Set());
  // ── pressing: first defender to the ball, second covering behind him, third in the most dangerous lane ──
  const engaged = new Set();
  // a low block still steps out to the ball once it comes towards it: the nearest midfielder engages a man carrying it
  // up to our half, as far as a mid block would (it had R1 11 and only in our half: on the counter plan nobody went
  // within 12 m of a carrier in midfield; now ~9 m, the other plans 4–5 m)
  const R1 = pressMode === 'high' ? 24 : 17;
  const zoneOK = pressMode === 'high' ? true : pressMode === 'mid' ? raw.Y < 72 : raw.Y < 57;
  const own3 = raw.Y < 35;
  const cpWin = now - ts.lostAt < (pressMode === 'high' ? 3.2 : pressMode === 'low' ? 1.2 : 2.2);
  const forced = P.presser && P.presser[0] === side && bodies[P.presser[1]] ? P.presser[1] : -1;   // the engine's ball winner goes to the ball
  const active = !P.dead && P.poss != null && P.poss !== side && (zoneOK || own3 || cpWin || forced >= 0);
  const pr = ts.press;
  if (active) {
    // meet him where he is going, not where he was
    let tgt = raw;
    if (hb && W.ball.state !== 'flight') { const v = tf(side, { x: hb.x + (hb.vx || 0) * 0.5, y: hb.y + (hb.vy || 0) * 0.5 }); tgt = { X: lerp(raw.X, v.X, 0.6), Y: lerp(raw.Y, v.Y, 0.6) }; }
    const bodyT = (i) => tf(side, bodies[i]);
    const cost = (i, spot) => {
      const b = bodies[i]; if (!b || L[i].mevki === 'GK') return 1e9;
      const bt = bodyT(i), sh = pos[i] || bt;
      let c = 0.65 * dM(bt, spot) + 0.35 * dM(sh, spot);
      if (bt.Y > spot.Y + 2) c += 4;                                   // he would chase from behind
      if (role[i] === 'back' && spot.Y > lineY + 12) c += 8;            // defenders do not leave the line for a ball far in front of it
      if (b.state === 'beaten' || b.state === 'slide') c += 10;         // just beaten / on the floor
      return c;
    };
    const pick = (spot, prev, skip) => {
      let best = -1, bc = 1e9;
      bodies.forEach((b, i) => { if (!skip.has(i)) { const c = cost(i, spot); if (c < bc) { bc = c; best = i; } } });
      if (prev >= 0 && !skip.has(prev) && bodies[prev]) { const c = cost(prev, spot); if (c < bc * 1.3 + 2) { best = prev; bc = c; } }
      return [best, bc];
    };
    let [f1, c1] = forced >= 0 ? [forced, 0] : pick(tgt, pr.first, new Set());
    if (forced < 0 && c1 > (own3 || cpWin ? 30 : R1)) f1 = -1;              // too far: the block waits
    pr.first = f1;
    if (f1 >= 0) {
      engaged.add(f1);
      const toGoal = norm({ x: goal.X - tgt.X, y: goal.Y - tgt.Y });
      const inside = tgt.X < 34 ? 1 : -1;
      // how far off him he stands: real defenders keep ~3 m until they go in (2.1 m here had every man on the ball with
      // an opponent on his toes); the man who wins the duel goes right up to him, near our goal it is tighter
      const J = forced >= 0 ? 1.5 : (pressMode === 'low' ? 3.6 : pressMode === 'high' ? 2.5 : 3) - (T.tackling === 'hard' ? 0.5 : 0) - (raw.Y < 20 ? 0.7 : 0);
      const fb = bodyT(f1), d1 = dM(fb, tgt);
      // he closes down fast, then slows and jockeys: goal-side and a little inside, showing the man outside
      const spot = { X: tgt.X + toGoal.x * J + inside * 0.7, Y: tgt.Y + toGoal.y * J };
      const hs = hb ? Math.hypot((hb.vx || 0) * MX, (hb.vy || 0) * MY) : 0;
      out[f1] = { ...pf(side, spot.X, spot.Y), mode: d1 > 9 || hs > 5 ? 'sprint' : d1 > 3.5 ? 'run' : 'jog', press: 1, free: true, look: hb ? { x: hb.x, y: hb.y } : null };
      const need2 = pressMode !== 'low' || own3 || raw.Y < 45 || hs > 4 || cpWin;
      if (need2) {
        // cover: behind the first defender on the way to goal, on the inside — or, in a counter-press, the other side of the man
        const cs = cpWin && !own3 ? { X: tgt.X - inside * 2.6, Y: tgt.Y + 1.2 } : { X: tgt.X + toGoal.x * 8.5 + inside * 3, Y: tgt.Y + toGoal.y * 8.5 };
        const [f2, c2] = pick(cs, pr.second, engaged);
        if (f2 >= 0 && c2 < 22) { engaged.add(f2); pr.second = f2; const d2 = dM(bodyT(f2), cs); out[f2] = { ...pf(side, cs.X, cs.Y), mode: d2 > 12 ? 'sprint' : d2 > 4 ? 'run' : 'jog', press: 2, free: true }; }
        else pr.second = -1;
      } else pr.second = -1;
      // a third man only in a high press, a counter-press, or with the ball central in front of the box: one on every
      // ball near our goal drew the whole block to it (3.8 defenders within 10 m of the ball, real matches 2.4)
      const need3 = own3 ? raw.Y < 23 && Math.abs(raw.X - 34) < 13 : pressMode === 'high' || cpWin;
      if (need3) {
        // the most dangerous option near the ball: close to our goal and central
        let opt = null, os = 1e9;
        opp.forEach((o, j) => {
          if (!o || j === hj || oppL[j].mevki === 'GK') return;
          const q = tf(side, o), d = dM(q, tgt);
          if (d > 25 || d < 3) return;
          const s = d + 0.3 * q.Y + 0.15 * Math.abs(q.X - 34);
          if (s < os) { os = s; opt = q; }
        });
        if (opt) {
          const lane = pressMode === 'high' && !own3
            ? (() => { const g = norm({ x: goal.X - opt.X, y: goal.Y - opt.Y }); return { X: opt.X + g.x * 1.6, Y: opt.Y + g.y * 1.6 }; })()
            : { X: lerp(tgt.X, opt.X, 0.62), Y: lerp(tgt.Y, opt.Y, 0.62) };
          const [f3, c3] = pick(lane, pr.third, engaged);
          if (f3 >= 0 && c3 < 20) { engaged.add(f3); pr.third = f3; const d3 = dM(bodyT(f3), lane); out[f3] = { ...pf(side, lane.X, lane.Y), mode: d3 > 10 ? 'sprint' : d3 > 4 ? 'run' : 'jog', press: 3, free: true }; }
          else pr.third = -1;
        } else pr.third = -1;
      } else pr.third = -1;
    } else { pr.second = -1; pr.third = -1; }
  } else { pr.first = pr.second = pr.third = -1; }
  // the lines close the gaps the pressers leave (cover and balance)
  if (engaged.size) pos = place(engaged);
  // men out of the block run back into it: a sprint for a man caught ahead of the ball while it comes at our half,
  // otherwise a run (sooner in the first seconds after losing it)
  const recovering = now - ts.lostAt < 4;
  role.forEach((r, i) => {
    if (!bodies[i] || engaged.has(i)) return;
    if (r === 'gk') { out[i] = keeper(side, C.aim, T, lineY); return; }
    const p = pos[i]; if (!p) return;
    const bt = tf(side, bodies[i]);
    const fwd = r === 'front' || r === 'front2';   // forwards jog back to the front of the block, they do not race back
    const urg = bt.Y > p.Y + 8 ? (!fwd && bt.Y > raw.Y - 4 && raw.Y < 56 && (r === 'back' || dM(bt, raw) < 28) ? 1 : recovering && !fwd ? 0.5 : 0) : 0;
    out[i] = { ...pf(side, p.X, p.Y), urg, back: r === 'back' };
  });
}

// the keeper: on the line from the ball to the goal (a little towards the near post), further off his line the
// further away the ball is; behind a high line he sweeps from the edge of his box while the ball is far away
function keeper(side, aim, T, lineY = 30) {
  const b = tf(side, aim);
  const far = Math.hypot(b.X - 34, b.Y);
  const gx = 34 + clamp((b.X - 34) * 0.12, -1.8, 1.8);
  let d = clamp(1.0 + far * 0.085, 1.0, 6.0);
  if (far > 35) d = Math.max(d, clamp((lineY - 14) * 0.8, d, T.line === 'high' ? 17 : T.line === 'low' ? 8 : 12));
  const ux = b.X - gx, uy = Math.max(0.5, b.Y), l = Math.hypot(ux, uy) || 1;
  const X = clamp(gx + (ux / l) * Math.min(d, 6), 34 - 4.3, 34 + 4.3), Y = Math.max(0.8, (uy / l) * d);
  return { ...pf(side, X, Y), mode: far < 30 ? 'run' : 'jog', back: true };
}

// ── with the ball ──
// how far in front of (+) or behind (−) the ball each line stands, by the depth of the ball (metres from our goal line).
// Set against two real tracked matches (Metrica Sports sample data, github.com/metrica-sports/sample-data: the ten
// outfield men sorted by depth, 29,000 moments of open play): with the ball at 45–60 m the side stood ~10 m too deep
// n: the man on the ball's side, f: the man on the far side
const DEPTH_AT = [10, 22, 37, 52, 67, 82, 97];
const OFFSET = {
  CB: [-2, -4, -9, -12, -17, -26, -39],
  FBf: [4, 2, -3, -6, -11, -19, -31],
  FBn: [7, 5, 2, 1, -1, -5, -15],
  DM: [5, 4, 0, -2, -6, -13, -24],
  CMn: [11, 9, 4, 2, 0, -4, -11],
  CMf: [16, 14, 11, 9, 5, 0, -9],
  AM: [24, 20, 15, 11, 7, 1, -8],
  Wn: [27, 24, 17, 13, 9, 3, -2],
  Wf: [32, 29, 21, 17, 11, 5, -2],
};
function offset(role, y) {
  const o = OFFSET[role];
  for (let k = 1; k < DEPTH_AT.length; k++) if (y < DEPTH_AT[k] || k === DEPTH_AT.length - 1) return lerp(o[k - 1], o[k], clamp((y - DEPTH_AT[k - 1]) / (DEPTH_AT[k] - DEPTH_AT[k - 1]), 0, 1));
  return 0;
}
function attack(W, P, side, out, C) {
  const { T, L, B, bodies, ts, now } = C;
  const ref = C.ref;
  const dir = T.direction || 'balanced';
  const offY = offsideLine(W, side, depth(side, W.ball)) * MY;        // the last line, metres in our frame
  // the phase from the depth of the ball, with a few metres of hysteresis at the edges (no flip-flopping shape)
  const lo = ts.phase === 'build' ? 36 : 30, hi = ts.phase === 'final' ? 65 : 71;
  const phase = (ts.phase = ref.Y < lo ? 'build' : ref.Y < hi ? 'mid' : 'final');
  const bs = ref.X < 34 ? -1 : 1;
  const counter = now < ts.counterUntil && ref.Y < 78;
  // how far up the pitch the move is about to go (read a few events ahead): the men off the ball push up with it in
  // time, as players who read the game do. Depths below are set against two real tracked matches (Metrica Sports sample
  // data): with the ball at 45–60 m the whole side stood ~10 m deeper behind it than a real one does
  const lead = P.ahead && P.ahead.side === side ? Math.max(ref.Y, lerp(ref.Y, P.ahead.v * MY, 0.7)) : ref.Y;
  // the rest defence: real back lines stand at 53–57 m when the ball is in the last 30 m (42 m here before)
  const capY = T.line === 'high' ? 62 : T.line === 'low' ? 50 : 57;
  const holderI = W.ball.owner && W.ball.owner[0] === side ? W.ball.owner[1] : P.holder && P.holder[0] === side ? P.holder[1] : -1;
  const fl = (i) => { const u = B ? B[i].poss.u : 50; return u < 45 ? -1 : u > 55 ? 1 : 0; };
  const usesFlank = (f) => dir === 'wings' || (dir === 'left' && f < 0) || (dir === 'right' && f > 0);
  const narrowFlank = (f) => dir === 'centre' || (dir === 'left' && f > 0) || (dir === 'right' && f < 0);
  const onside = (Y) => Math.min(Y, offY - 1.2);
  const set = (i, X, Y, extra) => { out[i] = { ...pf(side, clamp(X, 2, PW - 2), clamp(Y, 1.5, 103.5)), ...extra }; };
  const by = (m) => L.map((pl, i) => (bodies[i] && pl.mevki === m ? i : -1)).filter((i) => i >= 0).sort((a, b) => (B ? B[a].poss.u - B[b].poss.u : a - b));
  // a full-back on his way past the winger: the winger comes inside (one of them always gives the width)
  const overlapping = (f) => Object.entries(ts.runs).some(([k, r]) => r.kind === 'overlap' && fl(+k) === f);
  // the shape is continuous: a man's place moves with the ball, without steps where the phase changes or the ball crosses
  // the middle of the pitch (those steps sent full-backs, midfielders and wingers running 10 m to a new place and back)
  const at = (role, y = ref.Y) => y + offset(role, y);
  const near = (s1) => clamp(0.5 + (s1 * (ref.X - 34)) / 22, 0, 1);      // 1: the ball is on his side, 0: on the other
  const build = clamp((38 - ref.Y) / 12, 0, 1), last = clamp((ref.Y - 62) / 12, 0, 1);   // share of build-up / last third
  L.forEach((pl, i) => {
    if (!bodies[i]) return;
    const m = pl.mevki, f = fl(i);
    if (m === 'GK') {
      set(i, 34 + (ref.X - 34) * 0.1, clamp(4 + ref.Y * 0.17, 4, T.line === 'high' ? 22 : T.line === 'low' ? 13 : 18), { mode: 'jog', back: true });
      return;
    }
    if (m === 'CB') {
      const cbs = by('CB'), k = cbs.indexOf(i), n = cbs.length;
      const spread = n === 1 ? 0 : n === 2 ? (k ? 1 : -1) : k - 1;
      const hw = lerp(10, ref.Y < 14 ? 15 : 12, build);
      let Y = clamp(lerp(at('CB'), at('CB', lead), 0.8), 9, capY);
      if (n === 3 && spread === 0) Y -= 2;
      if (counter) Y = Math.min(Y, clamp(ref.Y - 21, 14, 46));
      set(i, 34 + spread * hw + (ref.X - 34) * lerp(0.22, 0.1, build), Y, { back: true });
      return;
    }
    if (FULL.has(m)) {
      const wb = m === 'LWB' || m === 'RWB', s1 = f || (m[0] === 'L' ? -1 : 1), n = near(s1);
      const touch = 34 + s1 * 30, inverted = dir === 'centre' && !wb;
      const X0 = inverted ? 34 + s1 * 13 : touch;                                       // building up: wide (or inside, on a plan through the middle)
      const Xn = touch - s1 * last, Xf = 34 + s1 * (wb ? (usesFlank(s1) ? 29 : lerp(29, 22, last)) : 16.5);
      let Y = lerp(at('FBf', lead), at('FBn', lead), n) + (wb ? 5 : 0) + (usesFlank(s1) ? 4 * n : 0);
      if (counter && n < 0.5) Y = Math.min(Y, ref.Y - 8);
      set(i, lerp(lerp(Xf, Xn, n), X0, build), onside(Math.max(12, Y)), {});
      return;
    }
    if (m === 'DM') {
      const dms = by('DM'), k = dms.indexOf(i), two = dms.length > 1;
      const X = 34 + (ref.X - 34) * 0.4 + (two ? (k ? 7 : -7) : 0);
      let Y = ref.Y < 14 ? 15 : clamp(at('DM', lead), 15, 76);
      if (two) Y += (k ? 3 : -3) * clamp((ref.X - 34) / 8, -1, 1);   // a double pivot is staggered, never flat
      set(i, X, Y, {});
      return;
    }
    if (m === 'CM') {
      const s1 = f || (-bs), n = near(s1);
      // the ball-side 8 is the short option inside the ball (ball central: a step to his side of it); the other one is
      // higher, between the lines, and arrives at the edge of the box
      const Xn = lerp(lerp(34 + s1 * 12, ref.X - s1 * 10, 0.55), lerp(34 + s1 * 12, ref.X, 0.4), last);
      const Xc = ref.X + s1 * 10, Xf = 34 + s1 * lerp(10, 7, last);
      const X = lerp(n > 0.5 ? lerp(Xc, Xn, (n - 0.5) * 2) : lerp(Xf, Xc, n * 2), 34 + s1 * 12 + (ref.X - 34) * 0.15, build);
      set(i, X, onside(Math.min(lerp(at('CMf', lead), at('CMn'), n), offY - 3)), {});
      return;
    }
    if (m === 'AM') {
      const ams = by('AM'), k = ams.indexOf(i), two = ams.length > 1;
      const X = 34 + (ref.X - 34) * 0.45 + (two ? (k ? 9 : -9) : 0);
      set(i, X, onside(clamp(Math.min(offY - 9, at('AM', lead)), 36, 90)), {});
      return;
    }
    if (WIDE.has(m)) {
      const s1 = f || (m[0] === 'L' ? -1 : 1), n = near(s1), deep = m === 'LM' || m === 'RM' ? 4 : 0;
      const touch = 34 + s1 * 30.5, inside = 34 + s1 * 13;
      let X, Y, extra = {};
      if (counter) { X = lerp(34 + s1 * 16, touch - s1 * 2, n); Y = clamp(ref.Y + 25, 40, offY - 1); extra = { mode: 'sprint', run: 1 }; }
      else {
        const Xn = overlapping(s1) || narrowFlank(s1) ? inside : touch - s1 * 2 * last;
        // far side: high and wide, ready for the switch; in the last third he holds the width of the box (on the wings
        // plan he stays out by the touchline)
        const Xf = narrowFlank(s1) ? 34 + s1 * 15 : lerp(touch - s1 * 1.5, 34 + s1 * (usesFlank(s1) ? 29 : 20), last);
        X = lerp(lerp(Xf, Xn, n), narrowFlank(s1) ? inside : touch, build);
        Y = clamp(lerp(at('Wf', lead), at('Wn', lead), n) - deep, 34, Math.max(34, offY - 1.2));
      }
      set(i, X, onside(Y), extra);
      return;
    }
    if (m === 'ST') {
      const sts = by('ST'), k = sts.indexOf(i), two = sts.length > 1;
      let X = 34 + (ref.X - 34) * 0.22 + (two ? (k ? 7 : -7) : 0), Y = offY - 1.2, extra = {};
      // two strikers: one stretches the line, the other drops between the lines (they swap every few seconds)
      if (two && phase !== 'build' && (Math.floor(now / 8) + k) % 2 === 0) Y = offY - 9;
      if (counter) { Y = offY - 0.9; extra = { mode: 'sprint', run: 1 }; }
      set(i, X, Y, extra);
    }
  });
  runs(W, P, side, out, C, { offY, phase, bs, holderI, fl, onside, counter });
  // the box fills for a cross: near post, far post, penalty spot, the cut-back, the edge of the box
  const crossNext = (P.next || []).some((n) => n && (n.type === 'cross' || n.type === 'cross_bad') && n.key && n.key[0] === side);
  if ((phase === 'final' && Math.abs(ref.X - 34) > 17 && ref.Y > 74) || crossNext) fillBox(W, P, side, out, C, { offY, bs, holderI });
  // (while a pass is on its way they move to where it will be received: the ball is seldom held long enough to wait)
  const recvI = W.ball.state === 'flight' && W.ball.flight && P.receiver && P.receiver.side === side && bodies[P.receiver.i] ? P.receiver.i : -1;
  if (recvI >= 0) support(side, out, C, { holderI: recvI, at: { x: W.ball.flight.tx, y: W.ball.flight.ty }, onside, phase, counter });
  else if (holderI >= 0 && bodies[holderI]) support(side, out, C, { holderI, onside, phase, counter });
  // the man on the ball: without an action of his own he keeps it, shielding, or eases forward into space
  if (holderI >= 0 && bodies[holderI]) {
    const h = tf(side, bodies[holderI]);
    let gap = 99;
    C.opp.forEach((o) => { if (o) { const q = tf(side, o); if (q.Y > h.Y) gap = Math.min(gap, dM(q, h)); } });
    // (with a clear field in front of him he brings it forward at a jog)
    const p = pf(side, h.X + (34 - h.X) * 0.04, Math.min(h.Y + (gap > 11 ? 5 : gap > 7 ? 2.5 : 0), offY - 0.5));
    out[holderI] = { ...p, mode: gap > 11 ? 'jog' : 'walk', free: true };
  }
  // the next engine event read ahead: the man about to receive shows for it, a through-ball runner starts his run
  for (const n of P.next || []) {
    if (!n || !n.to || n.to[0] !== side || n.to[1] === holderI || !bodies[n.to[1]]) continue;
    const i = n.to[1], cur = out[i] ? tf(side, out[i]) : tf(side, bodies[i]);
    if (n.type === 'pass' && n.at) {
      const e = tf(side, n.at), X = lerp(cur.X, e.X, 0.85), Y = lerp(cur.Y, e.Y, 0.85);
      out[i] = { ...pf(side, X, onside(Y)), mode: dM(tf(side, bodies[i]), { X, Y }) > 6 ? 'run' : 'jog', run: 1 };
    } else if (n.type === 'through' && n.at) {
      const e = tf(side, n.at);
      out[i] = { ...pf(side, lerp(cur.X, e.X, 0.5), offY - 4.5), mode: 'run', run: 1 };
    }
    break;
  }
  // the man the ball is going to meets it at the pace it takes to be there when it arrives (not a sprint to every pass)
  if (P.receiver && P.receiver.side === side && bodies[P.receiver.i]) {
    const rb = bodies[P.receiver.i], d = metres(rb, P.receiver.at), left = P.receiver.eta != null ? Math.max(0.25, P.receiver.eta - now - (d > 2 ? 0.35 : 0.1)) : 0.4, need = d / left;   // (he has to get going and slow down again)
    out[P.receiver.i] = { ...P.receiver.at, mode: need > 5 || d > 16 ? 'sprint' : need > 3 ? 'run' : 'jog', free: true };
  }
  if (P.runner && P.runner[0] === side && P.runner.at && bodies[P.runner[1]]) out[P.runner[1]] = { ...P.runner.at, mode: 'sprint', free: true };
}

// support: the man on the ball has three team-mates within a short pass (four on a short-passing plan): square on the
// inside, behind him (the way back) and ahead in his lane. The shape alone left him one or none within 15 m half the
// time (51 %, now 39 %; two or more 49 % → 60 %). The nearest men not on a run come, from at most 26 m away, and set off
// while the pass to him is still travelling; centre-backs only in the build-up, on a break only the midfielders (the
// forwards keep running). Where the ball is held for a second, few get there in time: that is the engine's tempo.
function support(side, out, C, S) {
  const { L, bodies, T, ts } = C;
  const h = tf(side, S.at || bodies[S.holderI]), want = T.passing === 'short' ? 4 : 3;
  const prev = ts.sup && ts.sup.h === S.holderI ? ts.sup.men : [];
  const at = (i) => (out[i] ? tf(side, out[i]) : tf(side, bodies[i]));
  let have = 0;
  const cand = [];
  L.forEach((pl, i) => {
    if (!bodies[i] || i === S.holderI || pl.mevki === 'GK') return;
    if (dM(tf(side, bodies[i]), h) < 13 && dM(at(i), h) < 15) { have++; return; }
    const o = out[i];
    if (o && (o.run || o.free)) return;
    if ((pl.mevki === 'CB' && S.phase !== 'build') || (S.counter && !MID.has(pl.mevki))) return;
    const d = dM(tf(side, bodies[i]), h);
    if (d <= 26) cand.push(i);
  });
  if (have >= want || !cand.length) { ts.sup = null; return; }
  const inside = h.X < 34 ? 1 : -1;
  const spots = [
    { X: h.X + inside * 10, Y: h.Y - 1.5 },
    { X: h.X + inside * 4, Y: h.Y - 9 },
    { X: h.X + inside * 3, Y: S.onside(h.Y + 10) },
  ].map((p) => ({ X: clamp(p.X, 3, PW - 3), Y: clamp(p.Y, 3, 102) }));
  const men = [];
  for (let n = have; n < want && cand.length; n++) {
    let best = null;
    // the man already on his way keeps the job (a 5 m edge), so nobody turns back and forth between two places
    for (const i of cand) spots.forEach((p, k) => { if (!p) return; const d = dM(tf(side, bodies[i]), p) - (prev.includes(i) ? 5 : 0); if (!best || d < best.d) best = { i, k, d }; });
    if (!best) break;
    const p = spots[best.k];
    spots[best.k] = null; cand.splice(cand.indexOf(best.i), 1);
    out[best.i] = { ...pf(side, p.X, p.Y), mode: best.d > 10 ? 'run' : 'jog', sup: 1 };
    men.push(best.i);
  }
  ts.sup = { h: S.holderI, men };
}

// timed runs off the ball. A run starts when its moment comes (a winger on the ball on the flank, a midfielder on it
// facing up, a pass just played …), lasts a few seconds and ends; each man then needs a few seconds before the next.
// Which runs a side makes, and how often, follows its plan (wings → overlaps, short passing → pass-and-move and a
// striker coming short, through balls / fast tempo / counter → runs in behind).
function runs(W, P, side, out, C, S) {
  const { T, L, bodies, ts, now } = C;
  const { offY, phase, bs, holderI, fl } = S;
  const ref = C.ref;
  for (const k of Object.keys(ts.runs)) { const r = ts.runs[k]; if (now > r.until || !bodies[k] || +k === holderI) { delete ts.runs[k]; ts.cool[k] = now + 3.5; } }
  // the passer moves on: a pass from a midfielder or forward, and he goes forward into space (a one-two comes back to
  // him when the engine has it so)
  if (holderI >= 0 && holderI !== ts.lastHolder) {
    const prev = ts.lastHolder;
    if (prev >= 0 && bodies[prev] && now - ts.holderSince < 8 && !ts.runs[prev]) {
      const m = L[prev].mevki, h = tf(side, bodies[prev]);
      const pGo = T.passing === 'short' ? 0.6 : T.passing === 'long' ? 0.25 : 0.4;
      if (!DEF.has(m) && m !== 'GK' && phase !== 'build' && dice(side, prev, Math.floor(now * 2)) < pGo) {
        const lat = h.X < 34 ? 3 : -3;
        ts.runs[prev] = { kind: 'go', until: now + 2.2, at: { X: h.X + lat, Y: h.Y + 9 }, t0: now };
      }
    }
    ts.lastHolder = holderI; ts.holderSince = now;
  }
  const active = Object.keys(ts.runs).length;
  const free = (i) => bodies[i] && i !== holderI && !ts.runs[i] && !(now < (ts.cool[i] ?? -1)) && !(P.receiver && P.receiver.side === side && P.receiver.i === i);
  const roll = (i, p) => dice(side * 31 + i, Math.floor(now / 1.6), 3) < p;
  // (a run starts when the pass is played, not only once it has arrived: the man it is going to counts as on the ball)
  const on = holderI >= 0 ? holderI : W.ball.state === 'flight' && P.receiver && P.receiver.side === side && bodies[P.receiver.i] ? P.receiver.i : -1;
  if (on >= 0 && active < 3) {
    const hm = L[on].mevki, h = holderI >= 0 ? tf(side, bodies[holderI]) : C.bp, hf = h.X < 26 ? -1 : h.X > 42 ? 1 : 0;
    const flankPlan = dir3(T.direction);
    // overlap: the full-back goes round the outside of the man on the ball on his flank
    if ((phase === 'mid' || phase === 'final') && hf && (WIDE.has(hm) || hm === 'CM' || hm === 'AM')) {
      const fb = L.findIndex((pl, i) => FULL.has(pl.mevki) && fl(i) === hf && free(i));
      const p = flankPlan === 'flank' ? 0.65 : flankPlan === 'centre' ? 0.15 : 0.4;
      if (fb >= 0 && tf(side, bodies[fb]).Y < h.Y - 2 && roll(fb, p)) ts.runs[fb] = { kind: 'overlap', until: now + 3.6, t0: now, f: hf };
      else {
        // underlap: the midfielder of that side runs the channel inside him
        const cm = L.findIndex((pl, i) => (pl.mevki === 'CM' || pl.mevki === 'AM') && fl(i) === hf && free(i));
        if (cm >= 0 && WIDE.has(hm) && roll(cm, T.creativity === 'high' ? 0.45 : 0.28)) ts.runs[cm] = { kind: 'underlap', until: now + 3, t0: now, f: hf };
      }
    }
    // a run on the shoulder of the last defender, along the line (onside until the ball is played)
    if ((phase === 'mid' ? offY < 92 : phase === 'final' && offY < 97 && !hf) && (MID.has(hm) || DEF.has(hm) || phase === 'final')) {
      const pB = T.finishing === 'through' || T.tempo === 'fast' || S.counter ? 0.55 : T.passing === 'long' ? 0.42 : 0.26;
      const cand = L.map((pl, i) => (free(i) && (pl.mevki === 'ST' || ((pl.mevki === 'LW' || pl.mevki === 'RW') && fl(i) !== bs)) ? i : -1)).filter((i) => i >= 0);
      const r = cand.find((i) => roll(i, pB));
      // on the wings plan a winger runs in behind down his own lane, along the line (cutting inside narrowed the attack)
      if (r != null) ts.runs[r] = { kind: 'behind', until: now + 2.6, t0: now, X0: tf(side, bodies[r]).X, lane: flankPlan === 'flank' && WIDE.has(L[r].mevki) };
    }
    // the last third: a midfielder breaks from the second line into the box, and with the ball on one flank the winger of
    // the other attacks the far post (the man on the ball had nobody to play it to: 1.6 in the box, two of them waiting)
    if (ref.Y > 62) {
      const deep = L.findIndex((pl, i) => (pl.mevki === 'CM' || pl.mevki === 'AM') && free(i) && tf(side, bodies[i]).Y < offY - 7 && roll(i, T.creativity === 'low' ? 0.3 : 0.45));
      if (deep >= 0) ts.runs[deep] = { kind: 'late', until: now + 2.8, t0: now, X0: tf(side, bodies[deep]).X };
      const wing = hf ? L.findIndex((pl, i) => WIDE.has(pl.mevki) && fl(i) === -hf && free(i) && roll(i, 0.5)) : -1;
      if (wing >= 0) ts.runs[wing] = { kind: 'post', until: now + 2.6, t0: now, f: -hf };
    }
    // the striker comes short to the ball (and takes a centre-back with him)
    if (phase === 'mid' && (MID.has(hm) || DEF.has(hm))) {
      const st = L.findIndex((pl, i) => pl.mevki === 'ST' && free(i));
      if (st >= 0 && roll(st, T.passing === 'short' ? 0.4 : 0.22)) ts.runs[st] = { kind: 'check', until: now + 2.2, t0: now };
    }
  }
  // where each run goes now
  for (const k of Object.keys(ts.runs)) {
    const i = +k, r = ts.runs[k];
    if (!bodies[i] || i === holderI) continue;
    const u = now - r.t0;
    let X, Y, mode = 'run';
    if (r.kind === 'go') { X = r.at.X; Y = S.onside(r.at.Y); mode = u < 1.2 ? 'sprint' : 'run'; }
    else if (r.kind === 'overlap') { X = r.f < 0 ? 3.5 : PW - 3.5; Y = S.onside(Math.max(ref.Y + 12, tf(side, bodies[i]).Y + 4)); mode = u < 1.8 ? 'sprint' : 'run'; }
    else if (r.kind === 'underlap') { X = 34 + r.f * 17.5; Y = S.onside(ref.Y + 11); mode = u < 1.5 ? 'sprint' : 'run'; }
    else if (r.kind === 'behind') { X = r.lane ? r.X0 : lerp(r.X0, 34 + (r.X0 < 34 ? -9 : 9), Math.min(1, u / 2)); Y = offY - 0.8; mode = 'run'; }
    else if (r.kind === 'late') { X = lerp(r.X0, 34 + (r.X0 < 34 ? -4 : 4), Math.min(1, u / 2)); Y = S.onside(Math.min(offY - 1.5, 94)); mode = u < 1.9 ? 'sprint' : 'run'; }
    else if (r.kind === 'post') { X = 34 + r.f * 6; Y = S.onside(Math.min(offY - 1.2, 97)); mode = u < 1.7 ? 'sprint' : 'run'; }
    else if (r.kind === 'check') { const b = tf(side, bodies[i]); X = lerp(b.X, ref.X, 0.35); Y = clamp(ref.Y + 12, 30, offY - 6); mode = u < 1 ? 'sprint' : 'run'; }
    else continue;
    out[i] = { ...pf(side, clamp(X, 2, PW - 2), clamp(Y, 2, 103)), mode, run: 1 };
  }
}
const dir3 = (d) => (d === 'wings' || d === 'left' || d === 'right' ? 'flank' : d === 'centre' ? 'centre' : 'balanced');

// a cross is coming: near post, far post, penalty spot, the cut-back and the edge of the box, each by the man whose
// job it is (the striker near post, the far winger the back post, the midfielders arriving late); men far away set off
// first so they arrive together
function fillBox(W, P, side, out, C, S) {
  const { L, bodies } = C;
  const { offY, bs, holderI } = S;
  const lim = W.ball.state === 'flight' ? 103 : offY - 0.8;
  const spots = [
    { X: 34 + bs * 4.5, Y: 99.5, pref: ['ST', 'AM', 'CM'] },
    { X: 34 - bs * 5.5, Y: 97, pref: ['LW', 'RW', 'LM', 'RM', 'ST', 'AM'] },
    { X: 34 + bs * 0.5, Y: 93.5, pref: ['ST', 'AM', 'CM', 'LW', 'RW'] },
    { X: 34 + bs * 7, Y: 87, pref: ['CM', 'AM', 'DM'] },
    { X: 34 - bs * 4, Y: 84, pref: ['CM', 'AM', 'DM'] },
  ];
  const used = new Set([holderI]);
  if (P.receiver && P.receiver.side === side) used.add(P.receiver.i);
  // 0.6: the man the engine has meeting the cross attacks the spot where it will drop (level with the last defender
  // until it is struck), whatever his usual box job — he used to be sent to his own spot and arrive after the ball
  const aer = (P.next || []).find((n) => n && n.type === 'aerial' && n.key && n.key[0] === side && n.at && n.key[1] !== holderI);
  if (aer && bodies[aer.key[1]] && !used.has(aer.key[1])) {
    const i = aer.key[1], e = tf(side, aer.at), d = dM(tf(side, bodies[i]), e);
    used.add(i);
    out[i] = { ...pf(side, clamp(e.X, 2, PW - 2), Math.min(e.Y, lim)), mode: d > 10 ? 'sprint' : 'run', run: 1 };
  }
  for (const s of spots) {
    let best = -1, bc = 1e9;
    L.forEach((pl, i) => {
      if (!bodies[i] || used.has(i) || DEF.has(pl.mevki) || pl.mevki === 'GK') return;
      const r = s.pref.indexOf(pl.mevki);
      if (r < 0) return;
      // the far winger attacks the back post (or the spot), the ball-side one the near post or the cut-back
      if (WIDE.has(pl.mevki)) { const ballSide = (pl.mevki[0] === 'L' ? -1 : 1) === bs, farPost = s.X === 34 - bs * 5.5; if (ballSide ? farPost : !(farPost || s.Y === 93.5)) return; }
      const c = r * 6 + dM(tf(side, bodies[i]), s);
      if (c < bc) { bc = c; best = i; }
    });
    if (best < 0) continue;
    used.add(best);
    const d = dM(tf(side, bodies[best]), s);
    // until the ball is in the air the runners wait staggered behind the line (near post first, the edge of the box last)
    const Y = Math.min(s.Y, lim - (W.ball.state === 'flight' ? 0 : (99.5 - s.Y) * 0.4));
    out[best] = { ...pf(side, s.X, Y), mode: d > 14 ? 'sprint' : 'run', run: 1 };
  }
}

// ── set pieces (corner, free kick, goal kick, kick-off, penalty, throw) ──
function setPiece(W, P, side, out, ball) {
  const s = P.set, L = W.lineup[side], bodies = W.bodies[side], B = W.base[side];
  const att = s.side === side;
  // a corner: each man in the box has a spot of his own (they were dealt by shirt order, i % 6 / i % 7, and two men
  // shared a spot: five pairs of markers within 2 m in every frame of the set-up)
  const inBox = (m) => (att ? (DEF.has(m) && !FULL.has(m)) || m === 'ST' || m === 'AM' || m === 'CM' : DEF.has(m) || MID.has(m) || m === 'ST');
  const boxRank = s.kind === 'corner' ? L.map((pl, i) => (bodies[i] && pl.mevki !== 'GK' && inBox(pl.mevki) ? i : -1)).filter((i) => i >= 0) : [];
  const outfield = s.kind === 'penalty' || s.kind === 'fk_wall'
    ? L.map((pl,i) => i).filter(i => bodies[i] && L[i].mevki !== 'GK' && !(att && s.taker?.[1] === i)) : [];
  // Keep the selection stable while the players move. Leave centre backs to mark.
  if (s.kind === 'fk_wall' && !att && !s.wall) {
    const goal = fromRel(side, 50, 0), d = metres(goal, s.at);
    const count = d < 21 ? 5 : d < 26 ? 4 : 3;
    const rank = i => metres(bodies[i], s.at) + (DEF.has(L[i].mevki) ? 5 : 0);
    s.wall = outfield.sort((a,b) => rank(a) - rank(b)).slice(0,count)
      .sort((a,b) => bodies[a].x - bodies[b].x);
  }
  L.forEach((pl, i) => {
    if (!bodies[i]) return;
    const m = pl.mevki, base = B[i].def;
    let p;
    if (s.kind === 'kickoff') {
      // both sides in their own half, in shape; the side not kicking off stays outside the centre circle
      let v = clamp(base.v * 0.82, 4, 46.5);
      let u = base.u;
      if (m === 'GK') v = 4;
      if (!att) { const d = Math.hypot((u - 50) * MX, (v - 50) * MY); if (d < 10.5) { const k = 10.5 / Math.max(d, 0.1); v = 50 - (50 - v) * k; u = 50 + (u - 50) * k; if (v > 47) v = 47; } }
      p = fromRel(side, u, v);
    } else if (s.kind === 'goalkick') {
      const r = att ? (m === 'GK' ? { u: 50, v: 5 } : m === 'CB' ? { u: base.u < 50 ? 30 : 70, v: 15 } : { u: base.u, v: clamp(base.v + 6, 18, 66) })
        : { u: base.u, v: clamp(base.v * 0.9 + 8, 20, 72) };
      p = fromRel(side, r.u, r.v);
      // the other side leaves the penalty area at a run: jogging out of it made the kick wait its 3 s
      if (!att) { const q = toRel(s.side, bodies[i]); if (q.v * MY < 18 && Math.abs(q.u - 50) * MX < 21.5) p.mode = 'run'; }
    } else if (s.kind === 'fk_box') {
      p = boxFreeKick(W, side, i, att, m, base, s);
    } else if (s.kind === 'corner') {
      if (m === 'GK') p = att ? fromRel(side, 50, 40) : fromRel(side, 50, 1.5);
      else if (att) {
        // near post, far post, the middle of the six-yard box, the penalty spot, arriving late, the edge of the box
        const spots = [[44, 94.5], [57, 94], [50, 92], [47, 87.5], [55, 88], [61, 85], [50, 81.5], [41, 86]];
        const k = boxRank.indexOf(i);
        p = k >= 0 ? fromRel(side, spots[k % spots.length][0], spots[k % spots.length][1] - 3 * Math.floor(k / spots.length)) : fromRel(side, base.u, clamp(base.v, 40, 62));
      } else {
        // a zone across the six-yard box, a second line in front of it, one on the edge (≥ 2.7 m apart)
        const zone = [[44, 3], [50, 4], [56, 3], [47, 8], [53, 8], [44, 12.5], [50, 12], [56, 12.5], [50, 17]];
        const k = boxRank.indexOf(i);
        p = k >= 0 ? fromRel(side, zone[k % zone.length][0], zone[k % zone.length][1] + 3 * Math.floor(k / zone.length)) : fromRel(side, base.u, 30);
      }
    } else if (s.kind === 'penalty') {
      if (m === 'GK') p = att ? fromRel(side, 50, 40) : fromRel(side, 50, 0.8);
      else {
        // Alternate the two teams across the edge of the box and around the D.
        const j = outfield.indexOf(i);
        if (j < 0) p = s.at;
        else {
          const x = (j - 4.5) * 4.1 + (att ? -1 : 1);
          const depth = Math.max(17.4, 11 + Math.sqrt(Math.max(0, 10 ** 2 - x ** 2)));
          p = { ...fromRel(s.side, 50 + x / MX, 100 - depth / MY), free: true, mode: 'run' };
        }
      }
    } else if (s.kind === 'fk_wall') {
      if (att) p = m === 'GK' ? fromRel(side, 50, 30) : fromRel(side, base.u, clamp(base.v + 10, 45, 84));
      else if (m === 'GK') p = fromRel(side, 50, 1.2);
      else {
        const goal = fromRel(side, 50, 0);
        const g = norm({ x: (goal.x - s.at.x) * MX, y: (goal.y - s.at.y) * MY });
        const n = s.wall.indexOf(i);
        if (n >= 0) {
          const offset = (n - (s.wall.length - 1) / 2) * 1.14;
          p = { x: s.at.x + (g.x * 9.55 - g.y * offset) / MX,
            y: s.at.y + (g.y * 9.55 + g.x * offset) / MY, free: true, wall: true, mode: 'run' };
        } else p = fromRel(side, base.u, clamp(base.v, 8, 30));
      }
    } else {
      p = fromRel(side, base.u, base.v);
    }
    out[i] = { ...p };
  });
  if (s.taker && s.taker[0] === side && bodies[s.taker[1]]) out[s.taker[1]] = { ...s.at, mode: 'run', free: true };
  if (s.kind === 'kickoff' && att) {   // a second player next to the ball (a striker if there is one)
    const partner = L.map((pl, i) => ({ i, m: pl.mevki })).filter((x) => bodies[x.i] && x.m !== 'GK' && !(s.taker && s.taker[1] === x.i)).sort((a, b) => (b.m === 'ST') - (a.m === 'ST') || B[b.i].def.v - B[a.i].def.v)[0];
    if (partner) out[partner.i] = { ...fromRel(side, 50 + 3.5, 48.8), mode: 'jog', free: true };
  }
  void ball;
}

// a free kick swung in from wide or deep: the defence holds a line across the edge of the box (to step up and play
// offside), the attackers wait on that line, a stride onside, to attack the delivery; the rest stay back in shape
function boxFreeKick(W, side, i, att, m, base, s) {
  const L = W.lineup[side], bodies = W.bodies[side], LINE = 15.5;
  const su = toRel(side, s.at).u, shift = (su - 50) * 0.12;
  if (m === 'GK') return att ? fromRel(side, 50, 38) : fromRel(side, 50, 2.2);
  const takerI = s.taker && s.taker[0] === side ? s.taker[1] : -1;
  const pool = L.map((pl, j) => ({ j, m: pl.mevki })).filter((x) => bodies[x.j] && x.m !== 'GK' && x.j !== takerI);
  if (att) {
    const run = pool.filter((x) => (DEF.has(x.m) && !FULL.has(x.m)) || ['ST', 'AM', 'CM', 'LW', 'RW', 'LM', 'RM'].includes(x.m)).slice(0, 6);
    const n = run.findIndex((x) => x.j === i);
    if (n >= 0) return fromRel(side, 36 + shift + (n * 28) / Math.max(1, run.length - 1), 100 - LINE - 1.2 - (n % 2) * 1.6);
    return fromRel(side, base.u, clamp(base.v, 40, 60));
  }
  const line = pool.filter((x) => DEF.has(x.m) || MID.has(x.m) || x.m === 'ST').slice(0, 8);
  const n = line.findIndex((x) => x.j === i);
  if (n >= 0) return fromRel(side, 32 + shift + (n * 36) / Math.max(1, line.length - 1), LINE);
  return fromRel(side, base.u, 30);
}

// ── goal celebration: the scorer runs to the corner flag, team-mates chase him; the other side walks back ──
function celebration(W, P, side, out) {
  const c = P.celebrate, bodies = W.bodies[side];
  if (side === c.side) {
    const scorer = W.bodies[side][c.i];
    bodies.forEach((b, i) => {
      if (!b) return;
      if (i === c.i || !scorer) out[i] = { ...c.flag, mode: 'sprint', free: true };
      else if (W.lineup[side][i].mevki === 'GK') out[i] = { x: b.x, y: b.y, mode: 'walk' };
      else { const a = (i / 11) * Math.PI * 2; out[i] = { x: scorer.x + Math.cos(a) * 2.6, y: scorer.y + Math.sin(a) * 1.8, mode: metres(b, scorer) > 12 ? 'sprint' : 'run', free: true }; }
    });
  } else {
    bodies.forEach((b, i) => { if (b) { const r = W.base[side][i].def; out[i] = { ...fromRel(side, r.u, Math.min(r.v, 45)), mode: 'walk' }; } });
  }
}

// everyone of this side out of the circle of radius r (metres) round the spot, pushed straight out from it
function keepOff(W, side, out, at, r) {
  out.forEach((o, i) => {
    if (!o || W.lineup[side][i].mevki === 'GK') return;
    const b = W.bodies[side][i];
    const bd = b ? Math.hypot((b.x - at.x) * MX, (b.y - at.y) * MY) : r;
    // a man inside the circle leaves it the shortest way, straight away from the ball (sent to his place on the far
    // side of it he ran through the circle and the kick waited for him)
    // A retreating player must also clear the circle when his former job was
    // to press the ball. Only the assigned wall has fixed legal positions.
    const from = b && bd < r && !o.wall ? b : o;
    const dx = (from.x - at.x) * MX, dy = (from.y - at.y) * MY, d = Math.hypot(dx, dy);
    if (d >= r) return;
    const ux = d > 0.1 ? dx / d : 0, uy = d > 0.1 ? dy / d : (side === 0 ? -1 : 1);
    o.x = at.x + (ux * (r + 0.4)) / MX; o.y = at.y + (uy * (r + 0.4)) / MY;
    // he gets back at a run (walking back from the ball made the kick wait 2.5 s in 37 of 69 timed-out waits)
    o.mode = bd < r - 2 ? 'sprint' : 'run'; o.urg = 1; o.free = true;
  });
}

// keep team-mates from standing on top of each other (≈ 4 m apart; opponents are kept apart by the physics)
function spacing(W, side, out, P) {
  const pts = out.map((o, i) => (o && W.bodies[side][i] ? { o, fixed: !!o.free } : null)).filter(Boolean);
  // 0.7.1 screen: at a corner 2.2 m (markers of ~1.5 m radius stood on top of each other: 5 pairs within 2 m in every
  // frame of the set-up); a wall and a celebration stay tight
  const min = P.set && P.set.kind === 'corner' ? 2.2 : P.set || P.celebrate ? 1.6 : 4;
  for (let pass = 0; pass < 3; pass++) for (let a = 0; a < pts.length; a++) for (let c = a + 1; c < pts.length; c++) {
    const A = pts[a], B2 = pts[c];
    const dx = (B2.o.x - A.o.x) * MX, dy = (B2.o.y - A.o.y) * MY, d = Math.hypot(dx, dy) || 0.01;
    if (d >= min) continue;
    const push = (min - d) / 2, nx = dx / d, ny = dy / d;
    if (!A.fixed) { A.o.x -= (nx * push * (B2.fixed ? 2 : 1)) / MX; A.o.y -= (ny * push * (B2.fixed ? 2 : 1)) / MY; }
    if (!B2.fixed) { B2.o.x += (nx * push * (A.fixed ? 2 : 1)) / MX; B2.o.y += (ny * push * (A.fixed ? 2 : 1)) / MY; }
  }
}

// keeps this side's spots at least `min` metres from every opponent (a marker stands off his man, on his side): from
// where he is and from where he is going (in the set-up they are still running to their spots)
function apart(W, side, out, min) {
  const opp = [];
  for (const q of W.bodies[1 - side]) if (q) { opp.push(q); if (q.tx !== undefined) opp.push({ x: q.tx, y: q.ty }); }
  for (let pass = 0; pass < 3; pass++) out.forEach((o, i) => {
    if (!o || o.free || o.press || !W.bodies[side][i] || W.lineup[side][i].mevki === 'GK') return;   // (the man going for the ball goes for it)
    for (const q of opp) {
      let dx = (o.x - q.x) * MX, dy = (o.y - q.y) * MY, d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.05) { dx = 0; dy = side === 0 ? -1 : 1; d = 1; }   // exactly on him: a step towards our goal
      const push = min - d;
      o.x = clamp(o.x + (dx / d) * push / MX, 1, 99); o.y = clamp(o.y + (dy / d) * push / MY, 0.6, 99.4);
    }
  });
}

// ── individual decisions on top of the team shape ──
// without the ball: near our goal each defender (and a holding midfielder) picks up the attacker in his zone,
//   goal-side of him and tighter the nearer the goal (a good marker tighter still); midfielders follow runners into
//   the box. Further out the zone matters more than the man, so the line stays a line.
// with the ball: a man near the ball whose passing lane is shut by an opponent moves a couple of metres to open it,
//   and nobody chooses a spot beyond the offside line.
// `out` holds the team-shape spots and is changed in place.
function individual(W, P, side, out, ballNow, C = null) {
  if (P.poss == null || P.celebrate || (P.set && !OPEN_SET.has(P.set.kind))) return;
  const att = P.poss === side, L = W.lineup[side], bodies = W.bodies[side], opp = W.bodies[1 - side], oppL = W.lineup[1 - side];
  const aim = C ? C.aim : (W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : ballNow);
  const busy = (i) => (P.holder && P.holder[0] === side && P.holder[1] === i) || (P.receiver && P.receiver.side === side && P.receiver.i === i) || (P.runner && P.runner[0] === side && P.runner[1] === i);
  if (!att) {
    const holderJ = W.ball.owner && W.ball.owner[0] !== side ? W.ball.owner[1] : P.holder && P.holder[0] !== side ? P.holder[1] : -1;
    const bY = tf(side, aim).Y;
    const threats = opp.map((o, j) => (o && oppL[j].mevki !== 'GK' && j !== holderJ ? { j, ...tf(side, { x: o.x + (o.vx || 0) * 0.3, y: o.y + (o.vy || 0) * 0.3 }) } : null))
      .filter((q) => q && q.Y < 36).sort((a, b) => (a.Y + 0.25 * Math.abs(a.X - 34)) - (b.Y + 0.25 * Math.abs(b.X - 34)));
    const taken = new Set();
    for (const t of threats) {
      let best = -1, bd = 1e9;
      out.forEach((o, i) => {
        if (!o || o.free || o.press || taken.has(i) || !bodies[i] || busy(i)) return;
        const m = L[i].mevki; if (m === 'GK') return;
        const back = DEF.has(m) || m === 'DM';
        const reach = back ? 14 : t.Y < 20 ? 9 : 0;   // midfielders only follow runners into the box
        if (!reach) return;
        const d = dM(tf(side, o), t); if (d < reach && d < bd) { bd = d; best = i; }
      });
      if (best < 0) continue;
      taken.add(best);
      const a = W.attrs?.[side]?.[best] || {};
      const tight = (t.Y < 18 ? 1.1 : 1.8) * (1.15 - 0.3 * ((a.mar ?? 60) / 100));
      const g = norm({ x: 34 - t.X, y: -t.Y });
      const ms = { X: t.X + g.x * tight, Y: t.Y + g.y * tight };
      const w = clamp((36 - t.Y) / 14, 0, 1) * (bY < 55 ? 1 : 0.4);
      const z = tf(side, out[best]);
      const X = lerp(z.X, ms.X, w), Y = lerp(z.Y, ms.Y, w);
      out[best] = { ...out[best], ...pf(side, X, Y), mark: w > 0.5, mode: w > 0.5 ? markPace(W, side, best, t.j, out[best]) : out[best].mode };
    }
    return;
  }
  // with the ball
  const line = offsideLine(W, side, depth(side, ballNow)) * MY - 0.9;
  const b0 = tf(side, aim);
  const foes = opp.map((o, j) => (o && oppL[j].mevki !== 'GK' ? tf(side, o) : null)).filter(Boolean);
  out.forEach((o, i) => {
    if (!o || o.free || o.run || !bodies[i] || busy(i) || L[i].mevki === 'GK') return;
    const q = tf(side, o);
    const d = dM(q, b0);
    if (d > 4 && d < 30) {
      // the lane from the ball to him: shut when an opponent stands within 1.6 m of it
      const shut = (p) => { let m = 9; for (const f of foes) m = Math.min(m, segD(f, b0, p)); return m; };
      const room = (p) => { let m = 12; for (const f of foes) m = Math.min(m, dM(f, p)); return m; };
      const b = bodies[i];
      const prev = b.dec && b.dec.att ? { X: q.X + b.dec.dx, Y: q.Y + b.dec.dy } : null;
      if (shut(q) < 1.6 || prev) {
        const cands = [q, { X: q.X + 2.5, Y: q.Y }, { X: q.X - 2.5, Y: q.Y }, { X: q.X, Y: q.Y + 2.5 }, { X: q.X, Y: q.Y - 2.5 }, { X: q.X + 3.5, Y: q.Y - 1.5 }, { X: q.X - 3.5, Y: q.Y - 1.5 }];
        if (prev) cands.push(prev);
        const score = (p) => Math.min(shut(p), 3) * 1.2 + Math.min(room(p), 6) * 0.35 - 0.25 * dM(p, q) - (p.Y > line ? 30 : 0);
        let best = q, bs = score(q);
        for (const p of cands) { const s = score(p); if (s > bs + 0.01) { bs = s; best = p; } }
        if (prev && best !== prev && bs < score(prev) + 0.5) best = prev;   // keep his choice unless clearly better
        b.dec = { att: true, dx: best.X - q.X, dy: best.Y - q.Y };
        out[i] = { ...o, ...pf(side, best.X, best.Y) };
      }
    } else if (bodies[i].dec) bodies[i].dec = null;
    const now = tf(side, out[i]);
    if (now.Y > line) out[i] = { ...out[i], ...pf(side, now.X, line) };
  });
}
// a man marking keeps pace with his man (picking the pace by distance alone left him jogging behind a sprinter)
function markPace(W, side, i, j, o) {
  const man = W.bodies[1 - side][j], b = W.bodies[side][i];
  const sp = man ? Math.hypot((man.vx || 0) * MX, (man.vy || 0) * MY) : 0, gap = b ? metres(b, o) : 0;
  return sp > 6.5 || gap > 12 ? 'sprint' : sp > 3.8 || gap > 5 ? 'run' : undefined;
}
function segD(p, a, b) {
  const dx = b.X - a.X, dy = b.Y - a.Y, L2 = dx * dx + dy * dy || 1;
  const t = clamp(((p.X - a.X) * dx + (p.Y - a.Y) * dy) / L2, 0.12, 0.92);
  return Math.hypot(p.X - a.X - t * dx, p.Y - a.Y - t * dy);
}

// Resolve converging runs before the physics has to separate team-mates.
// Keep the first presser, action participants and keeper on their assignments.
// The supporting man covers the adjacent lane without stepping up the line.
function coverLane(W, side, busy) {
  const team = W.bodies[side];
  const priority = team.map((b,i) => !b || busy.has(side + ':' + i) ||
    W.lineup[side][i].mevki === 'GK' || b.why === 'press1');
  const covered = new Set();
  for (let i=0; i<team.length; i++) for (let j=0; j<i; j++) {
    const a = team[i], b = team[j];
    if (!a || !b || priority[i] && priority[j]) continue;
    const dx = (a.x-b.x)*MX, dy = (a.y-b.y)*MY;
    if (Math.abs(dx)>10 || Math.abs(dy)>10) continue;
    const vx = ((a.vx ?? 0) - (b.vx ?? 0)) * MX, vy = ((a.vy ?? 0) - (b.vy ?? 0)) * MY;
    const t = clamp(-(dx*vx+dy*vy)/(vx*vx+vy*vy+0.01),0,0.8);
    const shared = Math.hypot((a.tx-b.tx)*MX,(a.ty-b.ty)*MY) < 2.1;
    if (!shared && Math.hypot(dx+vx*t,dy+vy*t)>1.35) continue;
    const distance = p => Math.hypot((p.tx-p.x)*MX,(p.ty-p.y)*MY);
    const second = priority[i] || (!priority[j] && distance(a)<distance(b)) ? b : a;
    if (covered.has(second)) continue;
    covered.add(second);
    const first = second === a ? b : a;
    const dir = second.x < first.x ? -1 : 1;
    const x = shared ? first.tx : first.x + (first.vx ?? 0) * t;
    second.tx = clamp(x + dir*2.8/MX,1,99);
    const back = side ? 1 : -1;
    if (shared) second.ty = clamp(first.ty + back*2.4/MY,1,99);
    else second.ty = lerp(second.y,second.ty,0.35);
    second.urgent = true;
  }
}

/**
 * Line discipline on the final targets, for everybody without a job in the action (`busy`: "side:i" keys of the
 * holder, receiver, runner, presser …):
 *   • attackers never wait in an offside position — beyond the second-last opponent and the ball they come back level;
 *     a run in behind is the director's (the receiver of a through ball is busy, so he goes)
 *   • the back line stays goal-side of an attacker who has got beyond it (a runner): when a forward is clearly past a
 *     defender's spot, that defender drops with him (except while the line springs the offside trap). A forward level
 *     with the line does not move it (the line no longer creeps back towards its goal with the strikers).
 */
export function discipline(W, P, busy) {
  if (P.set || P.celebrate || P.poss == null || P.dead) return;
  const att = P.poss, def = 1 - att;
  if (!P.trap) for (const side of [0, 1]) coverLane(W, side, busy);
  const free = (s, i) => W.bodies[s][i] && !busy.has(s + ':' + i) && W.lineup[s][i].mevki !== 'GK';
  // attackers: only while the ball is at a player's feet or rolling (a ball in flight was played when they were onside)
  if (W.ball.state !== 'flight') {
    const line = offsideLine(W, att, depth(att, W.ball)), lim = line - 0.9 / MY;
    W.bodies[att].forEach((b, i) => {
      if (!free(att, i)) return;
      const t = toRel(att, { x: b.tx, y: b.ty });
      if (t.v <= lim) return;
      const p = fromRel(att, t.u, lim); b.tx = p.x; b.ty = p.y;
      if (depth(att, b) > line && (b.mode === 'walk' || b.mode === 'jog')) { b.mode = 'run'; b.paceT = W.time || 0; }   // caught beyond it: gets back onside
    });
  }
  // defenders: goal-side of an attacker who is beyond them
  if (!(P.trap && P.trap.side === def)) {
    let deepest = 101;
    W.bodies[att].forEach((o, j) => { if (o && W.lineup[att][j].mevki !== 'GK') deepest = Math.min(deepest, depth(def, o)); });
    W.bodies[def].forEach((b, i) => {
      if (!free(def, i) || !DEF.has(W.lineup[def][i].mevki)) return;
      const t = toRel(def, { x: b.tx, y: b.ty });
      const excess = (t.v - deepest) * MY;        // metres the attacker is beyond this man's spot
      if (excess <= 0.5) return;
      const drop = Math.min((excess - 0.5) * 1.6, excess + 1.4);
      const v = Math.max(3, t.v - drop / MY);
      const p = fromRel(def, t.u, v); b.tx = p.x; b.ty = p.y;
      if (depth(def, b) > deepest && b.mode !== 'sprint') { b.mode = 'run'; b.paceT = W.time || 0; }
    });
  }
}

export { BOX, individual as decideIndividually, GOAL_HALF };
