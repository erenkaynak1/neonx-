// Draft XI 2D — director: engine events → physical actions on the pitch (prompt §4–§6 visualised, §1 separation).
// The match engine has already decided everything; the director turns each logged event into an action. Rules that
// keep it believable:
//   • the ball only moves when a player touches it: a pass, cross, clearance or shot waits until the kicker is at
//     the ball (he runs to it first); headers are struck by the player who won the header; loose balls are run onto,
//     never pulled to a player; a save is made where the keeper can reach.
//   • dead balls: a ball still on the pitch is carried to the spot by the taker; a ball out of play is replaced
//     at the spot (as a ball boy would); a corner is always preceded by the ball going out over the goal line.
//   • kick-offs start from both halves in shape (taker and partner on the ball, the other side outside the circle).
// Several engine events can share one timestamp (cross → header → miss); durations therefore come from the action
// and the distance, not from the log clock, and an outcome event is played inside its shot.
import { MX, MY, clamp, lerp, metres, rng, GOAL_HALF, fromRel, fromEngine } from './saha.mjs?v=2';
import { kick, giveBall, setState, runDistance, runTime, leaveSpeed, rollTime, rollOut, restOf, ballIn } from './fizik.mjs?v=20270102-06da';
import { updateTargets, discipline, offsideLine } from './taktik.mjs?v=20270102-1d34';
import { applyChanges } from './durum.mjs?v=20270102-1d34';

// m/s along the path, on average. A pass on the ground is weighted to come up to its man at a pace he can take (7–9 m/s),
// so it is struck harder the longer it is: 5 m leaves the foot at 9 m/s, 20 m at 17, 30 m at 21 (fizik.mjs has the grass
// that slows it). The averages are those of two real tracked matches (Metrica Sports: 8.5 m/s over 4–8 m, 10.7 over
// 8–12, 13 over 17–24, 14.2 over 24–35). A through ball is a softer one, for a man on the run to catch up with
const weight = (arrive) => (d) => { const D = Math.max(1.5, d), ve = arrive(D); return D / rollTime(leaveSpeed(D, ve), ve); };
const PAS = weight((d) => clamp(6.6 + 0.12 * d, 7, 9)), ARA = weight(() => 6.5);
const EASY = weight(() => 7.5), SOFT = weight(() => 3.5);   // played so that a man on the move gets there; the softest a pass may be
const SPEED = { short: PAS, long: 18, cross: 19, clear: 22, through: ARA, dead: weight(() => 4.5) };
const vAt = (v, d) => (typeof v === 'function' ? v(d) : v);
// shot speed by kind (it used to be 26 m/s for every shot): a header 11–15, a one-on-one placed 16–22, a penalty
// 20–25, from inside the box 19–27, from distance 24–31 m/s
const shotSpeed = (type, r) => (type === 'head' ? 11 + 4 * r : type === 'one' ? 16 + 6 * r : type === 'pen' ? 20 + 5 * r : type === 'out' ? 24 + 7 * r : 19 + 8 * r);
const OUTCOME = new Set(['miss', 'goal', 'save', 'post', 'block']);
// events where the ball changes sides: the side that had it keeps its shape until the winner actually has the ball
// (the engine logs the event for the winner, the duel / interception / race is still to be played on the screen)
const TURN = new Set(['tackle', 'press_win', 'lost_control', 'intercept', 'loose_ball', 'second_ball', 'chase_lost', 'keeper_rush', 'aerial']);
const REACH = 1.1;        // metres: a player at the ball can play it
const SWING = 0.14;       // seconds: the leg goes back before a pass or a shot
const CUT_FAR = 15;       // metres: a set-piece taker further than this from the spot is set up under a short cut
const inPlay = (p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100;

export function createDirector(S, W, hooks) {
  const id2 = (id) => { const w = S.where[id]; return w ? [w.side, w.i] : null; };
  const body = (key) => (key ? W.bodies[key[0]][key[1]] : null);
  const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1];
  const owns = (key) => same(W.ball.owner, key);
  // he can play it: the ball at his feet (a man running with it has to catch up with his last touch first)
  const atBall = (key) => { const b = body(key); return !!b && (owns(key) ? metres(b, W.ball) < 1.25 : W.ball.state !== 'flight' && metres(b, W.ball) < REACH); };
  const R = rng((S.r.digest ? parseInt(String(S.r.digest).slice(0, 8), 16) : 7) || 7);
  let beats = [], bi = 0, bt = 0, tick = 0, ctl = null, onDone = null, beatDur = 0.4;
  const timers = [];
  const later = (fn, t) => timers.push({ at: bt + t, fn });

  // ── plan a highlight ──
  function play(h, done) {
    onDone = done;
    beats = [];
    for (let k = h.a; k <= h.b; k++) {
      const e = S.E[k];
      if (OUTCOME.has(e.type) && S.E[k - 1]?.type === 'shot') continue; // played inside its shot
      beats.push(k);
    }
    bi = -1; bt = 0; timers.length = 0;
    W.ts = null;                       // the team state (line height, block, runs) starts afresh with the move
    applyChanges(S, W.lineup, h.a - 1); hooks.reshape?.();   // positions changed by a red card in the cut before
    const first = S.E[h.a];
    const kickoff = first.type === 'possession' && first.how === 'kickoff';
    // players sent off before this highlight leave the pitch
    const off = new Set(S.E.slice(0, h.a + 1).filter((e) => e.type === 'foul' && e.card === 'red').map((e) => e.p));
    // the move starts from the moment before its first event: frame k is written after event k (after a pass the ball is
    // already at the receiver), so the frame before has the ball with the man who plays it
    const ON_BALL = new Set(['pass', 'through', 'carry', 'dribble', 'shot', 'cross', 'cross_bad', 'clear', 'pass_bad', 'corner_short']);
    const before = !kickoff && h.a > 0 && ON_BALL.has(first.type);   // a claim (possession, keeper …) starts from its own frame
    const f = before ? S.F[h.a - 1] : S.F[h.a];
    for (let s = 0; s < 2; s++) W.bodies[s].forEach((b, i) => {
      if (!b) return;
      if (off.has(W.lineup[s][i].id)) { W.bodies[s][i] = null; return; }
      const q = f.p[s][i];
      if (q && !kickoff) { b.x = b.px = b.tx = q.x; b.y = b.py = b.ty = q.y; }
      b.vx = b.vy = 0; b.state = '';
    });
    const prev = h.a > 0 ? S.holder[h.a - 1] : null;
    resetBall(kickoff ? { x: 50, y: 50 } : f.b);
    ctl = { poss: TURN.has(first.type) && h.a > 0 ? S.poss[h.a - 1] : S.poss[h.a], holder: null, receiver: null, runner: null, presser: null, set: null, celebrate: null, dead: false, counter: false, gate: null, next: null, duel: null };
    if (kickoff) ctl.set = { kind: 'kickoff', side: first.team, at: { x: 50, y: 50 }, taker: id2(first.p) };
    // the man the engine has on the ball (the last holder, else the player of the first touch) starts on it: the move
    // must not open with him sprinting back from his place in the shape while everybody waits
    const firstKey = !kickoff && ON_BALL.has(first.type) ? id2(first.p) : null;
    const pinned = !kickoff ? (prev && id2(prev)) || firstKey : null;
    if (pinned && body(pinned) && metres(body(pinned), f.b) < 30) ctl.holder = pinned;
    W.k = h.a;
    // still under the dim of the cut: everybody steps into shape (kick-off formation, or the tactical shape around
    // the engine's positions), and the previous holder keeps the ball only if he is next to it
    updateTargets(W, ctl);
    if (!kickoff) discipline(W, ctl, new Set());   // under the cut too: nobody starts the move offside
    const k = kickoff ? 1 : 0.7;
    for (const team of W.bodies) for (const b of team) if (b) { b.x = b.px = lerp(b.x, b.tx, k); b.y = b.py = lerp(b.y, b.ty, k); }
    // nobody starts from a standstill: each man is already moving the way the engine has him going
    const f1 = S.F[Math.min(S.F.length - 1, before ? h.a : h.a + 1)];
    for (let s = 0; s < 2; s++) W.bodies[s].forEach((b, i) => {
      const q = !kickoff && f1.p[s][i]; if (!b || !q) return;
      const ex = (q.x - b.x) * MX, ey = (q.y - b.y) * MY, d = Math.hypot(ex, ey), v = Math.min(3.5, d * 0.8);
      if (d > 0.3) { b.vx = (ex / d) * v / MX; b.vy = (ey / d) * v / MY; b.face = Math.atan2(ey, ex); }
    });
    const pk = kickoff ? id2(first.p) : ctl.holder || (prev && id2(prev)), pb = pk && body(pk);
    if (pb && (kickoff || same(pk, ctl.holder) || metres(pb, W.ball) < 2.5)) {
      if (kickoff) { pb.x = pb.px = 50; pb.y = pb.py = 50 + (first.team === 0 ? -0.8 : 0.8); pb.face = first.team === 0 ? Math.PI / 2 : -Math.PI / 2; }
      else { pb.x = pb.px = W.ball.x - (Math.cos(pb.face) * 0.62) / MX; pb.y = pb.py = W.ball.y - (Math.sin(pb.face) * 0.62) / MY; pb.tx = pb.x; pb.ty = pb.y; }   // still under the dim
      giveBall(W.ball, pk); ctl.holder = pk;
      W.ball.x = W.ball.px = pb.x + (Math.cos(pb.face) * 0.62) / MX; W.ball.y = W.ball.py = pb.y + (Math.sin(pb.face) * 0.62) / MY;
    }
    next();
  }
  // a player takes the ball in open play: he has it, and his side has it
  function take(key) { giveBall(W.ball, key); ctl.holder = key; ctl.claim = null; ctl.poss = key[0]; }
  // the next engine events, read ahead for the shape: who is about to receive a pass (he shows for it), who runs onto a
  // through ball (he starts his run), a cross coming (the box fills)
  function lookahead(k) {
    const out = [];
    for (let j = k + 1; j < Math.min(S.E.length, k + 3); j++) {
      const x = S.E[j];
      if (['foul', 'offside', 'half_time', 'full_time', 'goal', 'corner', 'possession'].includes(x.type)) break;
      const to = x.to ? id2(x.to) : null;
      const key = id2(x.p);
      // 0.6: the man who will meet a cross in the air: the engine has him where it drops (he starts his run before it is struck)
      const at = to ? S.F[j].p[to[0]][to[1]] : x.type === 'aerial' && x.q != null && key ? S.F[j].p[key[0]][key[1]] : null;
      out.push({ type: x.type, key, to, at });
    }
    return out;
  }
  // how long the receiver has the ball at his feet before he passes it on. The engine logs the actions, not the looking up
  // in between: every pass left the moment the last one had arrived, so the ball pinged about faster than anybody could
  // follow and the team never caught up with its own attack. He takes longer with room round him and on a patient plan,
  // plays it quickly under pressure or at a fast tempo, and not at all slower on a break
  function onTheBall(k, key, at) {
    const n = S.E[k + 1], side = key[0], T = W.tactic?.[side] || {};
    if (!n || n.type !== 'pass' || id2(n.p)?.[0] !== side || ctl.set || (W.ts?.[side]?.counterUntil ?? -99) > (W.time || 0)) return 0;
    let near = 99;
    for (const o of W.bodies[1 - side]) if (o) near = Math.min(near, metres(o, at));
    const base = T.tempo === 'patient' ? 0.75 : T.tempo === 'fast' ? 0.12 : 0.42;
    return base * clamp((near - 1.5) / 6, 0.2, 1) * (0.7 + 0.6 * dice(k));
  }
  const dice = (k) => { let h = Math.imul(k + 11, 2654435761); h ^= h >>> 15; return (h >>> 0) / 4294967296; };   // the same match always looks the same
  // how far up the pitch this move gets in the next few events, as long as the same side keeps the ball: its back line
  // and its late runners set off with the move instead of after it
  function ahead(k) {
    const side = ctl.poss; let v = -1;
    for (let j = k; side != null && j < Math.min(S.E.length, k + 5); j++) {
      if (S.poss[j] !== side || ['goal', 'half_time', 'full_time'].includes(S.E[j].type)) break;
      v = Math.max(v, rel(side, S.F[j].b).v);
    }
    return v < 0 ? null : { side, v };
  }
  function resetBall(p, fresh = false) { const b = W.ball; b.x = b.px = p.x; b.y = b.py = p.y; b.z = b.pz = 0; b.flight = null; b.trail = []; b.state = 'dead'; b.owner = null; b.vx = b.vy = b.vz = 0; b.q = 1; b.net = null; if (fresh) b.fresh = 0.45; }

  function next() {
    bi++;
    if (bi >= beats.length) { const d = onDone; onDone = null; beats = []; d?.(); return; }
    bt = 0; timers.length = 0;
    const k = beats[bi];
    W.k = k;
    begin(k);
    retarget();
  }

  // ── gates: an action that needs a player at the ball waits for him ──
  // touch(key, fn): run fn (which starts the action and returns its duration) once `key` can play the ball.
  // est: roughly how long the wait takes (a man running to the ball), so the rest of the pitch keeps moving meanwhile
  const estFor = (key) => { const b = key && body(key); return b ? metres(b, W.ball) / (b.top * 0.8) + 0.5 : 2; };
  function touch(key, fn) {
    if (!key || !body(key) || atBall(key)) return fn();
    ctl.gate = { key, cond: () => atBall(key), then: fn, until: bt + 6, est: estFor(key) };
    return null; // the beat lasts until the gate opens
  }
  function waitUntil(cond, then, key = null, timeout = 4, soft = false) { ctl.gate = { key, cond, then, until: bt + timeout, est: key ? estFor(key) : Math.min(timeout, 2), soft }; return null; }
  // where `key` can be when a ball sent towards `spot` at `speed` gets there: the ball is played into his path, never to
  // a spot he cannot reach (the engine's spot, cut short along his run when he is too far from it)
  function into(key, spot, speed) {
    let b = key && body(key); if (!b || !spot) return spot;
    if (metres(b, spot) < 0.5) return { ...spot };
    // running hard the other way he has to pull up first: he sets off from where he can stop
    const vx = b.vx * MX, vy = b.vy * MY, sp = Math.hypot(vx, vy), dx = (spot.x - b.x) * MX, dy = (spot.y - b.y) * MY;
    if (sp > 2.5 && vx * dx + vy * dy < 0.5 * sp * Math.hypot(dx, dy)) { const s = sp / 10; b = { ...b, x: clamp(b.x + b.vx * s, 1, 99), y: clamp(b.y + b.vy * s, 1, 99), vx: 0, vy: 0 }; }
    const d = Math.max(0.1, metres(b, spot));
    const dir = { x: ((spot.x - b.x) * MX) / d, y: ((spot.y - b.y) * MY) / d };
    // the spot moves towards him until the ball and the man arrive together (the ball's time depends on the spot)
    let p = { ...spot };
    for (let n = 0; n < 3; n++) {
      const dm = metres(W.ball, p), T = Math.max(0.35, dm / vAt(typeof speed === 'function' ? EASY : speed, dm)), R = reachIn(b, Math.max(0.1, T - 0.35), dir) + 0.6;
      if (d <= R) return n ? p : { ...spot };
      const k = R / d; p = { x: b.x + (spot.x - b.x) * k, y: b.y + (spot.y - b.y) * k };
    }
    return p;
  }
  // how far a man gets in T seconds from how he is moving now, the way the physics moves him: a moment to react, then
  // he accelerates along his acceleration–speed profile (fizik.mjs runDistance) to his top speed (the old guess, 85 % of top speed from the
  // first instant, sent passes 5–12 m beyond the man they were for)
  function reachIn(b, T, dir) {
    const v = Math.max(0, b.vx * MX * dir.x + b.vy * MY * dir.y);
    return runDistance(b, T, v, 0.1);
  }
  // the seconds until he can play a ball at p (from a stride away)
  function timeTo(b, p) {
    const d = metres(b, p) - 0.6; if (d <= 0) return 0;
    const ux = ((p.x - b.x) * MX) / (d + 0.6), uy = ((p.y - b.y) * MY) / (d + 0.6);
    // (turning, getting up to pace and slowing down again take him 0.3–0.45 s more than a flat run: measured)
    return runTime(b, d, b.vx * MX * ux + b.vy * MY * uy) + Math.min(0.42, 0.1 + 0.06 * d);
  }

  // where the ball has to go after event k: to the player who touches it next, where the engine has him then (the
  // engine does not move its ball for every action, e.g. crosses and headers, but it always knows the next toucher)
  const TOUCHER = { pass: 'p', through: 'p', possession: 'p', intercept: 'p', aerial: 'p', shot: 'p', clear: 'p', carry: 'p', dribble: 'p',
    loose_ball: 'p', second_ball: 'p', keeper_rush: 'p', save: 'p', block: 'p', cross: 'p', cross_bad: 'p', corner_short: 'p', chase_lost: 'p', fk_wall: 'p',
    claim: 'p', punch: 'p' };
  // Choose the loose-ball meeting point on the original touch. After
  // landing, grass friction alone slows it; the winner closes the gap.
  function rebound(k, fallback, speed) {
    const next = S.E[k+1];
    if (!['loose_ball','second_ball','chase_lost'].includes(next?.type)) return fallback;
    const key = id2(next.p);
    return key ? into(key, fallback, speed) : fallback;
  }
  function landing(k, fallback) {
    return rebound(k, landingOf(k, fallback).at, 14);
  }
  function landingOf(k, fallback) {
    for (let j = k + 1; j < Math.min(S.E.length, k + 5); j++) {
      const x = S.E[j];
      if (['foul', 'offside', 'corner', 'half_time', 'full_time', 'goal', 'miss', 'post'].includes(x.type)) break;
      const key = TOUCHER[x.type] && id2(x[TOUCHER[x.type]]);
      if (!key) continue;
      // the engine logs each event after it happened: a mover (carry, dribble) was where the previous frame has him
      const fr = ['carry', 'dribble'].includes(x.type) ? S.F[j - 1] : S.F[j];
      const q = fr.p[key[0]][key[1]], b = fr.b;
      if (q) return { at: metres(q, b) < 3 ? { ...b } : { ...q }, key };
    }
    return { at: fallback || { ...(S.F[k + 1] || S.F[k]).b }, key: null };
  }
  // a ball nobody receives (a bad pass, a clearance): it lands where its next toucher can get to
  const landReach = (k, speed) => () => { const L = landingOf(k); return L.key ? into(L.key, L.at, speed) : L.at; };
  // where player `id` is in event k's own frame (the engine writes the frame after the event: a pass's receiver,
  // a carrier at the end of his run, a shooter where he shoots from)
  const atNow = (k, id) => { const w = id2(id); const q = w && S.F[k].p[w[0]][w[1]]; return q ? { ...q } : landing(k); };
  const atNext = atNow;

  // a ball nobody has yet (a header, a clearance, a parry, a deflection) is not laid down where the next man plays it:
  // it comes down short of that, bounces and runs on towards it, slowing all the way. Returns the time it is in the air
  function loose(dest, dur, kind, h = 0, by = null) {
    const B = W.ball, L = metres(B, dest), onEnd = null;
    if (by && body(by)) ctl.meet = Object.assign([by[0], by[1]], { at: { ...dest }, eta: W.time + dur });   // he goes for it as soon as it is played
    if (L < 1) { kick(B, dest, dur, kind, h, onEnd); return dur; }
    if (kind === 'ground') { const v = Math.min(20, leaveSpeed(L, 2)), T = Math.max(dur, rollTime(v, 2)); kick(B, dest, T, 'ground', 0, onEnd); return Math.min(T, dur + 0.4); }
    let on = 0;
    for (let n = 0; n < 4; n++) { const v = ((L - on) / dur) * 0.42; on = Math.min(0.5 * L, v * Math.min(1, 0.45 * Math.sqrt(h)) + rollOut(v * 0.7, 1.8)); }
    const k = (L - on) / L, T = Math.max(0.35, dur * (0.35 + 0.65 * k));
    kick(B, { x: B.x + (dest.x - B.x) * k, y: B.y + (dest.y - B.y) * k }, T, kind, h, onEnd);
    return T;
  }

  // ── event → action ──
  function begin(k) {
    const e = S.E[k], fN = S.F[k + 1] || S.F[k];
    hooks.event(k);
    const to = fN.b;
    const actor = id2(e.p);
    const nextE = S.E[k + 1];
    ctl.windup = null; ctl.carryFast = false; ctl.claim = null; ctl.meet = null; ctl.contest = null; ctl.trap = null; ctl.receiver = null; ctl.runner = null; ctl.presser = null; ctl.dead = false; ctl.gate = null; ctl.carryTo = null; ctl.duel = null;
    // the side in possession: after the event — except where the ball still has to be won (then when the winner has it)
    if (!TURN.has(e.type) || ctl.poss == null) ctl.poss = S.poss[k];
    ctl.next = lookahead(k); ctl.ahead = ahead(k);
    // somebody plays this ball next, out on the pitch: it must not run off it
    ctl.live = !!nextE && !!TOUCHER[nextE.type] && !(nextE.type === 'possession' && !['won', 'second', 'loose', 'intercept', 'tackle', 'press', 'chase', 'keeper'].includes(nextE.how));
    // a set piece lasts until it is taken: a corner until the delivery, a free kick at goal / penalty until the shot
    if (ctl.set) {
      const keep = (ctl.set.kind === 'corner' && ['cross', 'cross_bad', 'corner_short'].includes(e.type))
        || (['fk_wall', 'penalty'].includes(ctl.set.kind) && ['shot', 'goal', 'miss', 'save', 'fk_wall'].includes(e.type))
        || (ctl.set.kind === 'fk_box' && ['aerial', 'cross', 'cross_bad'].includes(e.type))
        || (['kickoff', 'goalkick', 'fk', 'throw'].includes(ctl.set.kind) && e.type === 'pass' && ctl.setFresh);
      if (!keep) { ctl.set = null; ctl.setHeader = null; }
    }
    ctl.setFresh = false;
    ctl.celebrate = null;
    // a kicked ball: the kicker must be on it; returns the beat length once the ball is on its way
    // `plan` (0.6 deliveries): { dur, spin, goalY } — the time in the air and the swing the engine gave the ball
    const flight = (kicker, kind, speed, h = 0, receiverId = null, destIn = to, end = null, z1 = 0, meet = null, plan = null) => touch(kicker, () => aimThen(kicker, typeof destIn === 'function' ? null : destIn, () => {
      const rcv = receiverId && id2(receiverId);
      // where it goes is decided when it is struck: into the receiver's path (a header duel keeps the delivery spot)
      const dest = typeof destIn === 'function' ? destIn() : rcv && !meet ? into(rcv, destIn, speed) : destIn;
      const dist = metres(W.ball, dest);
      let dur = plan?.dur ? clamp(plan.dur, 0.3, 3.2) : clamp(dist / vAt(speed, dist), kind === 'air' ? 0.7 : 0.35, 4);
      // a ball in the air averages at most 26 m/s over the ground (a driven corner), a ground ball 22 m/s (it leaves the
      // foot at 1.3×). The engine times a set-piece delivery from where the taker stood, not from the flag, and a long ball
      // was capped at 2.8 s: a 40 m corner flew 0.6 s at 70 m/s, a 70 m roll at 36 m/s
      dur = Math.max(dur, dist / (kind === 'air' ? 26 : 22));
      // weighted for the man it is for: when he needs a moment longer to get there it is played softer (or hangs longer)
      const by = rcv || plan?.by || null, rb = by && !meet ? body(by) : null;
      if (rb) dur = clamp(timeTo(rb, dest) + 0.05, dur, kind === 'air' ? dur * 1.3 : Math.max(dur, dist / SOFT(dist)));
      // a ball met in the air hangs long enough for the men going for it to get there (an engine delivery at most a
      // second longer than it gave it: the engine already checked who could get there in its time)
      if (meet) for (const m of meet) { const b = m && body(m); if (b) dur = Math.max(dur, Math.min(plan?.dur ? plan.dur + 0.7 : 4.5, metres(b, dest) / (b.top * 0.75) + 0.6)); }   // from a standing start, braking at the end
      if (rcv) ctl.receiver = { side: rcv[0], i: rcv[1], at: { ...dest }, eta: W.time + dur };
      if (rcv && ctl.runner && same(ctl.runner, rcv)) ctl.runner.at = { ...dest };
      if (kicker) setState(body(kicker), 'kick', 0.25);
      // Scale loft to distance and time aloft, keeping short crosses below long switches.
      const apex = kind === 'air' ? Math.min(h, dist * 0.24, 9.81 * dur * dur / 8) : h;
      if (ctl.set?.kind !== 'throw') hooks.cue({ kind: 'kick', far: dist, air: kind === 'air' });   // (a throw-in is thrown)
      kick(W.ball, dest, dur, kind, apex, () => { if (rcv) claim(rcv); end?.(); }, z1, plan?.spin ? swing(W.ball, dest, plan.spin, plan.goalY) : null);
      if (rb && kind === 'ground') { W.ball.flight.who = by; W.ball.flight.wait = () => timeTo(rb, dest); }
      tick = 1;   // he sets off with the ball, not at the next decision tick
      ctl.holder = null;
      return dur + (rcv ? 0.25 + onTheBall(k, rcv, dest) : 0.1);
    }));
    // aerial duel: both go up, the winner heads it on to the next toucher (or keeps it)
    const header = () => {
      const loser = id2(e.vs), land = nextE && nextE.type !== 'shot' ? (e.dest ? rebound(k, fromEngine(e.dest[0], e.dest[1]), 16) : landing(k)) : null;
      [actor, loser].forEach((x) => setState(body(x), 'jump', 0.55));
      ctl.inAir = false;
      if (nextE?.type === 'clear' && nextE.p === e.vs) return 0.12;   // the defender beat him to it: his clearance is the header
      if (actor) ctl.poss = actor[0];   // the header decides who has it now
      if (land && actor) return loose(land, clamp(metres(W.ball, land) / 12, 0.4, 1.4), 'air', 1.4, landingOf(k).key) + 0.1;
      if (nextE?.type === 'shot' && nextE.shotType === 'head') { ctl.headerShot = true; return 0.02; }   // heads it at goal
      if (actor) take(actor);
      return 0.45;
    };
    // the delivery is met in the air: a cross / corner / long ball flies to the duel and arrives at head height
    const HEAD_Z = 2.3;
    // 0.6: the engine struck the cross itself (cross-duel.mjs) — where it drops, how high, how long it hangs, how it
    // swings, and who meets it: the attacker in the duel, a defender cutting it out on its way (at the height it was
    // when it reached him), the keeper coming for it, the first defender, or nobody (it runs out). The screen flies
    // exactly that ball and sends the man who meets it there in time
    const delivery = (duel) => {
      const why = e.why, meetKey = nextE && TOUCHER[nextE.type] ? id2(nextE.p) : null;
      let dest = fromEngine(e.land[0], e.land[1]), z1 = 0, dur = e.eta / 10, h = e.apex / 10, meet = null, end = null;
      if (duel) {
        dest = atNow(k + 1, nextE.p); z1 = HEAD_Z; meet = [meetKey]; end = () => { ctl.inAir = true; };
        const l = id2(nextE.vs);
        if (meetKey) ctl.receiver = { side: meetKey[0], i: meetKey[1], at: { ...dest }, eta: W.time + dur };
        if (l && body(l)) ctl.duel = Object.assign([l[0], l[1]], { at: { ...dest } });
      } else if (why === 'cut' && e.cut) {
        // cut out on its way: where the defender is on the line of the ball (the engine's cut point when he is not
        // near the line), at the height the ball has there and after that share of its flight
        const full = fromEngine(e.land[0], e.land[1]), cb = meetKey && body(meetKey);
        const lx = (full.x - W.ball.x) * MX, ly = (full.y - W.ball.y) * MY, L2 = lx * lx + ly * ly || 1;
        let u = cb ? clamp((((cb.x - W.ball.x) * MX) * lx + ((cb.y - W.ball.y) * MY) * ly) / L2, 0.15, 0.85) : 0.5;
        const onLine = { x: W.ball.x + (full.x - W.ball.x) * u, y: W.ball.y + (full.y - W.ball.y) * u };
        if (!cb || metres(cb, onLine) > 6) { const c = fromEngine(e.cut[0], e.cut[1]); dest = c; u = clamp(Math.sqrt((((c.x - W.ball.x) * MX) ** 2 + ((c.y - W.ball.y) * MY) ** 2) / L2), 0.15, 0.85); }
        else dest = onLine;
        z1 = clamp(4 * h * u * (1 - u), 0.6, 2.6); dur = Math.max(0.45, dur * u); h *= 0.6;
      }
      else if (why === 'claim' || why === 'punch') z1 = 2.4;
      else if (why === 'short') z1 = 1.3;
      if (!duel && meetKey && why !== 'out') ctl.meet = Object.assign([meetKey[0], meetKey[1]], { at: { ...dest }, eta: W.time + dur });
      // the engine's apex is the top of the flight above the grass; the physics adds the climb to the height it is met at
      h = Math.max(0.6, h - z1 / 2);
      return flight(actor, 'air', SPEED.cross, h, null, dest, end, z1, meet, { dur, spin: e.spin, goalY: e.team === 0 ? 100 : 0 });
    };
    // a late runner still gets his head on it (as it drops) once he is there
    const headerWhenThere = () => (!actor || !body(actor) || metres(body(actor), W.ball) < 1.6 ? header()
      : waitUntil(() => metres(body(actor), W.ball) < 1.6, () => header(), actor, 6));
    ctl.afterFlight = null;
    let dur = 0.4;
    switch (e.type) {
      case 'possession': {
        ctl.setFresh = true;
        const spot = S.F[k].b;
        if (e.how === 'kickoff') { ctl.set = { kind: 'kickoff', side: e.team, at: { x: 50, y: 50 }, taker: actor }; ctl.holder = actor; dur = 1.4; }
        else if (e.how === 'freekick') {
          const r = rel(e.team, spot);
          ctl.set = { kind: r.v > 62 && Math.abs(r.u - 50) < 26 ? 'fk_wall' : 'fk', side: e.team, at: { ...spot }, taker: actor };
          // taken once the other side has given the ball its 9.15 m (a little patience, not for ever)
          const given = () => W.bodies[1 - e.team].every((b) => !b || metres(b, spot) >= 9.15);
          const setup = ctl.set.kind === 'fk_wall' ? 2.2 : 0.9;
          dur = restart(actor, spot, setup, () => (given() ? setup : waitUntil(given, () => 0.5, null, 4)));
        } else if (e.how === 'throw') {
          // the ball went out over the touchline: a new ball, the thrower goes to the line and throws it in
          const at = { x: spot.x < 50 ? 0.4 : 99.6, y: clamp(spot.y, 2, 98) };
          ctl.set = { kind: 'throw', side: e.team, at, taker: actor };
          dur = restart(actor, at, 0.7);
        } else if (e.how === 'goalkick_short' || e.how === 'goalkick') {
          const at = fromRel(e.team, 50, 5.2);
          ctl.set = { kind: 'goalkick', side: e.team, at, taker: actor };
          // the kick waits (a little) for the other side to leave the penalty area
          const boxClear = () => W.bodies[1 - e.team].every((b, i) => { if (!b || W.lineup[1 - e.team][i].mevki === 'GK') return true; const r = rel(e.team, b); return r.v * MY > 17 || Math.abs(r.u - 50) * MX > 20.6; });
          dur = restart(actor, at, 1.0, () => (boxClear() ? 1.0 : waitUntil(boxClear, () => 0.5, null, 4)));   // 3 s ran out with the last man a stride from the line
        } else if (e.how === 'goalkick_long' && actor && body(actor)) {
          // the engine logs a long goal kick with the man who gets it: the keeper strikes it up to him (the striker used
          // to be sent back to take it himself)
          const gi = W.lineup[e.team].findIndex((pl, i) => pl.mevki === 'GK' && body([e.team, i])), gk = gi >= 0 ? [e.team, gi] : null;
          const at = fromRel(e.team, 50, 5.2);
          ctl.set = { kind: 'goalkick', side: e.team, at, taker: gk }; ctl.setFresh = false;
          dur = restart(gk, at, 1.0, () => { const d = flight(gk, 'air', SPEED.long, 11, e.p, atNow(k, e.p)); ctl.set = null; return d; });
        } else {
          dur = 0.3;
          if (actor && body(actor) && W.ball.state !== 'flight') claim(actor);
        }
        break;
      }
      case 'pass':
        if (ctl.set?.kind === 'throw') { ctl.set = null; dur = flight(actor, 'air', 11, 1.6, e.to, atNext(k, e.to)); break; }   // thrown in: a short lob
        dur = e.kind === 'long' ? flight(actor, 'air', SPEED.long, 7 + R() * 5, e.to, atNext(k, e.to)) : flight(actor, 'ground', SPEED.short, 0, e.to, atNext(k, e.to)); break;
      case 'corner_short': ctl.set = null; dur = flight(actor, 'ground', SPEED.short, 0, nextE?.p, landing(k)); break;
      case 'pass_bad': {
        // out of play for a throw-in: it runs over the touchline where the engine has the throw; otherwise it lands
        // where the man who picks it up can get to
        const thr = nextE?.type === 'possession' && nextE.how === 'throw' ? S.F[k + 1].b : null;
        const dest = thr ? { x: thr.x < 50 ? -1.6 : 101.6, y: clamp(thr.y, 2, 98) } : landReach(k, e.kind === 'long' ? SPEED.long : SPEED.short);
        const by = thr ? null : landingOf(k).key;   // the man who picks it up
        dur = e.kind === 'long' ? flight(actor, 'air', SPEED.long, 7, null, dest) : flight(actor, 'ground', SPEED.short, 0, null, dest, by ? () => claim(by) : null, 0, null, { by });
        break;
      }
      case 'through': {
        const rc = id2(e.to);
        const target = { ...S.F[k].b };
        const release = () => {
          ctl.windup = null;
          if (rc) {
            ctl.runner = Object.assign([...rc], { at: target });
            ctl.contest = rival(rc, target);
          }
          // Aim during the run. A second turn after the onside check would
          // let the forward cross the line before the ball leaves the foot.
          return flight(actor, 'ground', SPEED.through, 0, e.to,
            () => into(rc, target, SPEED.through));
        };
        if (!actor || !body(actor) || !rc || !body(rc)) dur = release();
        else dur = touch(actor, () => {
          if (!owns(actor) && atBall(actor)) take(actor);
          body(actor).aim = { ...target, until: W.time + 0.85 };
          const start = bt;
          ctl.windup = { rc, target };
          // Let the runner accelerate before release. For a runner already on
          // the line, check back first and wait for an onside passing window.
          return waitUntil(() => bt - start >= 0.85 && atBall(actor) && onsideMargin(rc) >= 0.1,
            release, null, 3);
        });
        break;
      }
      case 'intercept': {
        // the pass is played by its passer and cut out by the interceptor where the engine says
        const thief = actor, cut = thief ? atNext(k, e.p) : to;
        if (thief) { ctl.presser = thief; ctl.receiver = { side: thief[0], i: thief[1], at: { ...cut } }; }
        const passer = id2(e.from) || W.ball.owner;
        dur = flight(passer, 'ground', SPEED.short, 0, null, thief ? () => into(thief, cut, SPEED.short) : cut, () => { if (thief) { setState(body(thief), 'lunge', 0.35); claim(thief); } }, 0, null, { by: thief });
        break;
      }
      case 'carry': case 'dribble': {
        if (actor && !owns(actor)) claim(actor);
        ctl.holder = actor;
        const runTo = atNow(k, e.p);
        ctl.carryTo = { ...runTo };
        dur = clamp(metres(W.ball, runTo) / 6.2, e.type === 'dribble' ? 1.2 : 0.8, 3.2);
        if (e.type === 'dribble') {
          const d = id2(e.past);
          if (d) {   // the defender comes to him, they meet (shoulder to shoulder), then he is gone
            ctl.presser = d;
            later(() => { if (body(d) && metres(body(d), W.ball) < 3.5) { setState(body(d), 'duel', 0.35); setState(body(actor), 'duel', 0.35); hooks.cue({ kind: 'duel', team: actor[0] }); } }, dur * 0.3);
            later(() => setState(body(d), 'beaten', 0.8), dur * 0.5);
          }
        }
        break;
      }
      case 'tackle': case 'press_win': case 'lost_control': {
        // the winner has to get to the ball carrier: the duel happens when he arrives
        const winner = e.type === 'lost_control' ? id2(e.by) : actor;
        if (!winner || !body(winner)) { dur = 0.5; break; }
        ctl.presser = winner;
        if (W.ball.owner && !same(W.ball.owner, winner) && metres(body(winner), W.ball) > 9) {
          const w = body(winner); ctl.carryTo = { x: lerp(W.ball.x, w.x, 0.5), y: lerp(W.ball.y, w.y, 0.5) };   // he carries it on, into the tackle
        }
        // he closes the carrier down; on contact they battle for it (shoulder to shoulder, the carrier shielding) for
        // half a second, then the winner comes away with it — a slide tackle, a poke or the carrier losing his touch
        dur = waitUntil(() => metres(body(winner), W.ball) < 2.4, () => {
          if (metres(body(winner), W.ball) > 3.8) {   // he never got there in time: the ball breaks loose and runs to him (within a lunge he still gets a foot to it)
            const d = clamp(metres(W.ball, body(winner)) / 11, 0.3, 1.4); kick(W.ball, { x: body(winner).x, y: body(winner).y }, d, 'ground', 0, () => claim(winner));
            ctl.poss = winner[0]; return d + 0.3;
          }
          const carrier = W.ball.owner && !same(W.ball.owner, winner) ? W.ball.owner : null;
          setState(body(winner), 'duel', 0.6); if (carrier) setState(body(carrier), 'duel', 0.6);
          hooks.cue({ kind: 'duel', team: winner[0] });
          later(() => {
            setState(body(winner), e.type === 'tackle' ? 'slide' : 'lunge', 0.45);
            if (carrier && body(carrier)) setState(body(carrier), 'beaten', 0.6);
            giveBall(W.ball, winner); ctl.holder = winner; ctl.poss = winner[0];
          }, 0.55);
          return 1.05;
        }, winner, Math.max(3.5, metres(body(winner), W.ball) / (body(winner).top * 0.7) + 1.2));
        break;
      }
      case 'loose_ball': case 'second_ball': case 'chase_lost': {
        // nobody touches the ball here: the player runs onto it where it is (or where it is rolling)
        // a race: the engine's winner runs onto it, the nearest man of the other side goes for it too and arrives a
        // stride late (a lunge if he is close) — the engine settled it between exactly these two
        if (actor) { claim(actor); ctl.contest = e.type === 'chase_lost' ? id2(e.on) : rival(actor, W.ball); }
        dur = actor ? waitUntil(() => owns(actor), () => {
          const c = ctl.contest; ctl.contest = null;
          if (c && body(c) && metres(body(c), W.ball) < 3.2) { setState(body(c), 'lunge', 0.4); hooks.cue({ kind: 'duel', team: actor[0] }); }
          return 0.3;
        }, actor, Math.max(3.5, metres(body(actor), W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : W.ball) / (body(actor).top * 0.65) + 2.2)) : 0.6;   // time to get there (from a standing start, braking at the ball: at 80 % of his top speed the wait ran out a stride from it)
        break;
      }
      case 'aerial': {
        // both go up for it; the winner heads it on to where the engine says it lands next
        const loser = id2(e.vs);
        const land = nextE && nextE.type !== 'shot' ? landing(k) : null;
        const fall = W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : { x: W.ball.x, y: W.ball.y };
        if (loser && body(loser)) ctl.duel = Object.assign([loser[0], loser[1]], { at: fall });
        // the ball has to reach the duel first: a long goal kick / clearance the engine logs only as the header
        const spot = actor && S.F[k].p[actor[0]][actor[1]] ? { ...S.F[k].p[actor[0]][actor[1]] } : { x: W.ball.x, y: W.ball.y };
        if (metres(W.ball, spot) > 8) {
          // kicked by whoever had it: the holder, else the last holder of the side in possession, else their nearest man
          let kicker = W.ball.owner || ctl.holder || (S.holder[k - 1] && id2(S.holder[k - 1]));
          if (!kicker) { const side = S.poss[k - 1] ?? 0; let bd = 1e9; W.bodies[side].forEach((b, i) => { if (b) { const d = metres(b, W.ball); if (d < bd) { bd = d; kicker = [side, i]; } } }); }
          if (actor) ctl.receiver = { side: actor[0], i: actor[1], at: { ...spot } };
          if (loser && body(loser)) ctl.duel = Object.assign([loser[0], loser[1]], { at: { ...spot } });
          const fromCorner = ['corner', 'foul'].includes(S.E[k - 1]?.type);
          const send = () => (e.eta ? flight(kicker, 'air', SPEED.cross, Math.max(0.6, e.apex / 10 - HEAD_Z / 2), null, spot, () => {}, HEAD_Z, [actor], { dur: e.eta / 10, spin: e.spin, goalY: e.team === 0 ? 100 : 0 })
            : flight(kicker, 'air', fromCorner ? SPEED.cross : SPEED.long, fromCorner ? 6 + R() * 2 : 11, null, spot, () => {}, HEAD_Z, [actor]));
          // a dead ball is not struck before the man who meets it is in the box (at most 6 s of dead time)
          const away = () => !!(ctl.set && e.eta && actor && body(actor) && metres(body(actor), spot) > 4);
          if (away()) { ctl.setHeader = Object.assign([actor[0], actor[1]], { at: { ...spot } }); dur = waitUntil(() => !away(), () => send() ?? null, null, 6, true); }
          else dur = send();
          ctl.afterFlight = () => headerWhenThere();
          break;
        }
        dur = ctl.inAir ? headerWhenThere() : touchLoose(actor, () => header());
        break;
      }
      case 'clear': {
        const toCorner = nextE?.type === 'corner', prevT = S.E[k - 1]?.type;
        const dest = toCorner ? outBehind(1 - e.team, W.ball.x) : e.dest ? rebound(k, fromEngine(e.dest[0], e.dest[1]), SPEED.clear) : landReach(k, SPEED.clear);
        if (['aerial', 'cross_bad', 'cross'].includes(prevT) || W.ball.state === 'flight' || W.ball.z > 0.6) {
          // a ball coming in is met first time where it drops — headed or hooked away, behind for a corner when he can
          // only get a touch on it; no settling it and calmly kicking it out
          dur = touchLoose(actor, () => {
            const D = typeof dest === 'function' ? dest() : dest, high = W.ball.z > 0.8 || prevT !== 'cross_bad';
            setState(body(actor), high ? 'jump' : 'slide', 0.45);
            const d = clamp(metres(W.ball, D) / (toCorner ? 15 : 20), 0.35, 2.2), up = toCorner ? 1.8 + R() * 2.5 : 8 + R() * 5; ctl.holder = null;
            if (!toCorner) return loose(D, d, 'air', Math.min(up, 1.3 * d * d + 0.6), landingOf(k).key) + 0.1;
            kick(W.ball, D, d, 'air', up);
            return d + 0.1;
          });
        } else dur = flight(actor, 'air', SPEED.clear, 12, null, dest);
        break;
      }
      case 'cross': case 'cross_bad': {
        const deliver = () => {
          const duel = e.type === 'cross' && nextE?.type === 'aerial';
          if (e.land) return delivery(duel);
          const tgt = !duel && nextE && ['aerial', 'shot'].includes(nextE.type) ? nextE.p : null;
          const turned = e.type === 'cross_bad' && nextE?.type === 'clear' && S.E[k + 2]?.type === 'corner';
          const dest = e.type === 'cross_bad' && nextE?.type === 'corner' ? outBehind(e.team, W.ball.x < 50 ? 70 + R() * 15 : 15 + R() * 15) : duel || turned ? atNow(k + 1, nextE.p) : landing(k);
          if (turned) { const c = id2(nextE.p); if (c) ctl.receiver = { side: c[0], i: c[1], at: { ...dest } }; }
          if (duel) { const w = id2(nextE.p), l = id2(nextE.vs); if (w) ctl.receiver = { side: w[0], i: w[1], at: { ...dest } }; if (l && body(l)) ctl.duel = Object.assign([l[0], l[1]], { at: { ...dest } }); }
          return flight(actor, 'air', SPEED.cross, 5 + R() * 3, tgt, dest, duel ? () => { ctl.inAir = true; } : null, duel ? HEAD_Z : 0, duel ? [id2(nextE.p)] : null);
        };
        // an open-play cross is struck where the engine has the crosser (wide, in the last 35 m): if the ball is short of
        // that he takes it down the flank first, at a run
        const from = actor && !ctl.set && W.ball.state !== 'flight' && owns(actor) ? atNow(k, e.p) : null;
        // 0.6: he crosses when the man who will meet it can get there in its flight (at most 2.5 s of shaping up):
        // the engine checked that he could; on the screen he may still be on his way into the box (a counter: up to 3.5 s)
        const runner = e.type === 'cross' && e.eta && nextE?.type === 'aerial' && !ctl.set ? id2(nextE.p) : null, rAt = runner ? atNow(k + 1, nextE.p) : null;
        const late = () => { const b = runner && body(runner); return !!b && metres(b, rAt) / (b.top * 0.8) + 0.4 > e.eta / 10 + 0.4; };
        // a defender who cuts it out is in its lane when it is struck (he closed it; the crosser hit it into him)
        const cutter = e.why === 'cut' && e.cut && nextE?.type === 'clear' ? id2(nextE.p) : null, cAt = cutter ? fromEngine(e.cut[0], e.cut[1]) : null;
        const offLane = () => { const b = cutter && body(cutter); return !!b && metres(b, cAt) > 3; };
        const strike = () => {
          if (late()) { ctl.receiver = { side: runner[0], i: runner[1], at: { ...rAt }, eta: W.time + 1.5 }; return waitUntil(() => !late(), () => deliver() ?? null, actor, 3.5, true); }
          if (offLane()) { ctl.meet = Object.assign([cutter[0], cutter[1]], { at: { ...cAt }, eta: W.time + 1 }); return waitUntil(() => !offLane(), () => deliver() ?? null, actor, 2.2, true); }
          return deliver() ?? null;
        };
        if (from && metres(W.ball, from) > 4) {
          ctl.carryTo = { ...from }; ctl.carryFast = metres(W.ball, from) > 14;   // a long way down the flank: flat out
          dur = waitUntil(() => owns(actor) && metres(body(actor), from) < 1.6, () => { ctl.carryTo = null; ctl.carryFast = false; return strike(); }, actor, 8);
        } else dur = strike();
        break;
      }
      case 'claim': {
        // the keeper came for it and takes it at full stretch where it drops
        dur = touchLoose(actor, () => { if (actor && body(actor)) { setState(body(actor), 'jump', 0.5); giveBall(W.ball, actor); ctl.holder = actor; ctl.poss = actor[0]; hooks.cue({ kind: 'duel', team: actor[0] }); } return 0.9; });
        break;
      }
      case 'punch': {
        // he cannot hold it in the traffic: punched clear (or behind for a corner)
        const out2 = nextE?.type === 'corner' ? outBehind(1 - e.team, W.ball.x) : e.dest ? rebound(k, fromEngine(e.dest[0], e.dest[1]), 16) : landing(k);
        dur = touchLoose(actor, () => {
          if (actor && body(actor)) setState(body(actor), 'jump', 0.45);
          const d = clamp(metres(W.ball, out2) / 16, 0.45, 2), up = 3.5 + R() * 3; ctl.holder = null;
          if (nextE?.type !== 'corner') return loose(out2, d, 'air', Math.min(up, 1.3 * d * d + 0.6), landingOf(k).key) + 0.1;
          kick(W.ball, out2, d, 'air', up);
          return d + 0.1;
        });
        break;
      }
      case 'cross_block': {
        // the cross hits the defender in front of the crosser and deflects (behind for a corner, or loose)
        const crosser = W.ball.owner, blocker = actor;
        const deliver = () => {
          const bl = blocker && body(blocker);
          // Deflect at the defender, never at a made-up spot in front of
          // the winger. Lead the sliding player only for the short flight.
          const lead = bl ? Math.min(0.28, metres(bl,W.ball)/18) : 0;
          const bp = bl ? { x: clamp(bl.x + bl.vx*lead,0,100), y: clamp(bl.y + bl.vy*lead,0,100) } : { x: W.ball.x, y: W.ball.y };
          const after = nextE?.type === 'corner' ? outBehind(S.poss[k - 1] ?? 1 - e.team, W.ball.x) : landing(k);
          if (bl) setState(bl, 'slide', 0.5);
          const hit = Math.max(metres(W.ball, bp) / 18, 0.15), defl = Math.max(metres(bp, after) / 13, 0.4);   // a deflection loses pace
          kick(W.ball, bp, hit, 'ground', 0, () => { if (nextE?.type === 'corner') kick(W.ball, after, defl, 'ground'); else loose(after, defl, 'ground', 0, landingOf(k).key); });
          return hit + defl + 0.1;
        };
        // as for a cross: he takes it down the flank into the crossing position first, the defender coming across to him
        const from = crosser && W.ball.state !== 'flight' && owns(crosser) ? S.F[k].p[crosser[0]]?.[crosser[1]] : null;
        if (from && metres(W.ball, from) > 4) {
          ctl.carryTo = { ...from };
          if (blocker && body(blocker)) ctl.presser = blocker;
          dur = waitUntil(() => owns(crosser) && metres(body(crosser), from) < 1.6, () => { ctl.carryTo = null; return touch(crosser, deliver) ?? null; }, crosser, 8);
        } else dur = touch(crosser, deliver);
        break;
      }
      case 'corner': {
        const at = { x: W.ball.x < 50 ? 0.6 : 99.4, y: rel(e.team, W.ball).v > 50 === (e.team === 0) ? 99.4 : 0.6 };
        at.y = e.team === 0 ? 99.4 : 0.6;
        ctl.set = { kind: 'corner', side: e.team, at, taker: actor };
        // the ball has gone out over the goal line: a new ball at the corner flag, the taker runs over to it
        resetBall(at, true);
        // whoever wins the header (often a centre back come up) takes his place in the box before it is taken
        const hw = nextE?.type === 'aerial' && id2(nextE.p);
        // (his own field: the taker's run to the ball uses the receiver)
        if (hw && body(hw)) ctl.setHeader = Object.assign([hw[0], hw[1]], { at: atNow(k + 1, nextE.p) });
        const ready = () => !hw || !body(hw) || !ctl.setHeader || metres(body(hw), ctl.setHeader.at) < 3;
        setUpUnderCut(actor, at);
        dur = actor && body(actor) ? waitUntil(() => metres(body(actor), at) < 1.2 && ready(), () => { placeAt(at, actor); return 1.6; }, actor, 10) : 2.2;
        break;
      }
      case 'keeper_rush': {
        if (!actor || !body(actor)) { dur = 0.8; break; }
        // The engine records the interception instead of a through-pass event.
        // Show the ball leaving the passer, then wait for physical possession.
        const collect = () => {
          claim(actor);
          const hold = () => {
            if (owns(actor)) { ctl.presser = null; return 0.65; }
            // A late arrival must not consume the next event (possibly a goal).
            return waitUntil(() => owns(actor), hold, actor, estFor(actor) + 3);
          };
          return hold();
        };
        const passer = W.ball.owner;
        if (passer && passer[0] !== actor[0] && metres(body(actor), W.ball) > 2) {
          const keeper = body(actor);
          const lead = Math.min(0.45, 9 / metres(keeper, W.ball));
          const meet = { x: lerp(keeper.x,W.ball.x,lead), y: lerp(keeper.y,W.ball.y,lead) };
          ctl.afterFlight = collect;
          dur = flight(passer, 'ground', SPEED.through, 0, e.p, meet);
        } else dur = collect();
        break;
      }
      case 'foul': {
        ctl.dead = true; ctl.holder = null;
        if (W.ball.state === 'held') { W.ball.state = 'dead'; W.ball.owner = null; }
        hooks.cue({ kind: 'whistle', card: e.card });
        if (e.card === 'red') { applyChanges(S, W.lineup, k); hooks.reshape?.(); }
        if (actor) setState(body(actor), 'slide', 0.5);
        dur = e.card ? 2.0 : 1.3;
        // a free kick swung into the box (the engine logs the delivery itself, the header or the bad cross): the box is
        // set up as for a corner and the best dead-ball kicker stands over it — it is not just hit from where it lies
        if (nextE && ['aerial', 'cross', 'cross_bad'].includes(nextE.type)) {
          const A = 1 - e.team;
          let taker = nextE.type !== 'aerial' && id2(nextE.p)?.[0] === A ? id2(nextE.p) : null;
          if (!taker) { let best = -1; W.lineup[A].forEach((pl, i) => { const v = W.attrs?.[A]?.[i]?.lon ?? 50; if (body([A, i]) && pl.mevki !== 'GK' && v > best) { best = v; taker = [A, i]; } }); }
          const fb = S.F[k].b;   // where the engine has the foul (its box free kicks are from the last 35 m)
          const at = { x: clamp(fb.x, 1, 99), y: clamp(fb.y, 1, 99) };
          ctl.set = { kind: 'fk_box', side: A, at, taker }; ctl.setFresh = true;
          const pause = dur;
          const hw = nextE.type === 'aerial' && id2(nextE.p);
          if (hw && body(hw)) ctl.setHeader = Object.assign([hw[0], hw[1]], { at: atNow(k + 1, nextE.p) });
          const ready = () => !hw || !body(hw) || !ctl.setHeader || metres(body(hw), ctl.setHeader.at) < 3;
          // (a centre back coming up from his own half jogs up for it: dead time, played faster)
          dur = restart(taker, at, 1.4, () => (ready() ? pause : waitUntil(ready, () => 0.4, null, 9, true)));
        }
        break;
      }
      case 'offside': {
        // the engine's offside is a through ball to a runner who went too early: show exactly that — the runner is past
        // the second-last defender when the ball is played, the line is drawn, then the flag
        const att = e.team, def = 1 - att, passer = W.ball.owner || ctl.holder;
        const whistle = () => { ctl.dead = true; if (W.ball.state === 'held') { W.ball.state = 'dead'; W.ball.owner = null; } hooks.cue({ kind: 'offside' }); };
        if (!actor || !body(actor) || !passer || !body(passer) || passer[0] !== att) { whistle(); dur = 1.3; break; }
        const lineNow = () => { const vs = W.bodies[def].map((b) => (b ? rel(att, b).v : null)).filter((v) => v != null).sort((a, b) => b - a); return vs[1] ?? 90; };
        const ru = clamp(rel(att, body(actor)).u, 12, 88);
        // the back line holds and steps up a metre (the trap): it does not drop with the runner
        ctl.trap = { side: def, att, v: lineNow() - 1 };
        const spot = fromRel(att, ru, Math.min(96, ctl.trap.v + 3 + R() * 2));
        ctl.receiver = { side: actor[0], i: actor[1], at: spot };
        dur = waitUntil(() => rel(att, body(actor)).v > lineNow() + 1.5, () => touch(passer, () => {
          const line = lineNow();
          hooks.cue({ kind: 'oline', y: fromRel(att, 50, line).y });
          const rr = rel(att, body(actor));   // played into his run, a few metres ahead of where he is now
          globalThis.__offLog?.push({ line: line.toFixed(1), runnerV: rr.v.toFixed(1), who: W.lineup[actor[0]][actor[1]].mevki });
          const tb = fromRel(att, clamp(rr.u, 6, 94), Math.min(97, rr.v + 6)); kick(W.ball, tb, clamp(metres(W.ball, tb) / vAt(SPEED.short, metres(W.ball, tb)), 0.7, 2.4), 'ground');
          setState(body(passer), 'kick', 0.25); ctl.holder = null;
          later(whistle, 0.45);
          return 1.5;
        }), null, Math.min(8, metres(body(actor), spot) / (body(actor).top * 0.75) + 1));   // no gate key: he runs to his spot, not to the ball
        break;
      }
      case 'fk_wall': {
        const spot = foulSpot(k);
        ctl.set = { kind: 'fk_wall', direct: true, side: e.team, at: spot, taker: actor };
        dur = restart(actor, spot, 1.6, () => touch(actor, () => shot(k, 'wall')));
        break;
      }
      case 'shot': {
        // the shot is taken where the engine has the shooter (its distance matches the engine's own): if the ball is
        // not there yet he takes it there first
        const from = atNow(k, e.p);
        const go = () => aimThen(actor, fromRel(e.team, 50, 100), () => shot(k, nextE?.type || 'miss'));
        if (ctl.headerShot) { ctl.headerShot = false; dur = go(); break; }
        if (actor && metres(W.ball, from) > 2.5 && W.ball.state !== 'flight') {
          claim(actor); ctl.carryTo = { ...from }; ctl.carryFast = true;   // drives into the shooting position at pace
          dur = waitUntil(() => owns(actor) && metres(body(actor), from) < 1.5, () => { ctl.carryTo = null; ctl.carryFast = false; return touch(actor, go) ?? 0.3; }, actor, 10);
        } else dur = touch(actor, go);
        break;
      }
      case 'goal': case 'miss': case 'save': case 'post': case 'block':
        if (e.type === 'goal' && e.own) { const df = id2(e.p); dur = touch(df, () => shot(k, 'goal', true)); break; }   // 0.7: off the defender into his own net
        // a direct free kick or penalty (no 'shot' event before it)
        if (e.type === 'goal' || e.shotType === 'pen' || e.shotType === 'fk' || e.kind === 'fk' || e.kind === 'penalty') {
          let taker = id2(e.type === 'save' ? e.by : e.p);
          // Engine 0.7.1 omits the taker on a saved free kick. Mirror its long-shot ranking.
          if (!taker && e.kind === 'fk') {
            const side = 1 - e.team;
            let best = -1;
            W.lineup[side].forEach((p,i) => {
              const value = W.attrs?.[side]?.[i]?.lon ?? 50;
              if (p.mevki !== 'GK' && body([side,i]) && value > best) { best = value; taker = [side,i]; }
            });
          }
          if (e.shotType === 'pen' || e.kind === 'penalty') {
            const as = e.type === 'save' ? 1 - e.team : e.team;
            ctl.set = { kind: 'penalty', side: as, at: fromRel(as, 50, 89.5), taker };
            dur = restart(taker, ctl.set.at, 1.4, () => touch(taker, () => shot(k, e.type, true)));
          } else {
            const spot = foulSpot(k), as = e.type === 'save' ? 1 - e.team : e.team;
            ctl.set = { kind: 'fk_wall', direct: true, side: as, at: spot, taker };
            dur = restart(taker, spot, 1.6, () => touch(taker, () => shot(k, e.type, true)));
          }
        } else dur = 0.5;
        break;
      case 'reshape': applyChanges(S, W.lineup, k); hooks.reshape?.(); dur = 0.05; break;
      case 'half_time': case 'full_time': ctl.dead = true; dur = 1.2; break;
      default: dur = 0.4;
    }
    beatDur = dur == null ? Infinity : dur;
  }

  // the man of the other side who goes for the same ball: the nearest one not much closer to it than `key` (the
  // engine's winner must get there first)
  function rival(key, at) {
    const k = body(key); if (!k) return null;
    const side = 1 - key[0], dk = metres(k, at);
    let best = null, bd = 18;
    W.bodies[side].forEach((b, i) => { if (!b || W.lineup[side][i].mevki === 'GK') return; const d = metres(b, at); if (d < bd && d > dk - 1.5) { bd = d; best = [side, i]; } });
    return best;
  }

  // a loose / dropping ball: the player has to reach it (within header reach) before he plays it
  function touchLoose(key, fn) {
    if (!key || !body(key)) return fn();
    if (W.ball.state !== 'flight' && metres(body(key), W.ball) < 1.8) return fn();
    ctl.receiver = { side: key[0], i: key[1], at: { x: W.ball.x, y: W.ball.y } };
    return waitUntil(() => W.ball.state !== 'flight' && metres(body(key), W.ball) < 1.8, fn, key, 7);
  }

  // restart from a dead ball: a ball that left the pitch is replaced at the spot, a ball still on it is carried
  // there by the taker; the taker then stands over it and the set-up time runs; `then` (optional) takes over after
  function foulSpot(k) {
    const p = S.E[k-1]?.type === 'foul' ? S.F[k-1].b : W.ball;
    return { x: p.x, y: p.y };
  }
  function restart(taker, spot, setup, then = null) {
    if (ctl.set?.kind === 'fk_wall' || ctl.set?.kind === 'penalty') {
      // A broadcast cut covers the dead-ball repositioning. The ball stays pinned
      // during the visible preparation, even for a shot with a continuation.
      ctl.holder = null;
      later(() => resetBall(spot), 0.45);
      setUpUnderCut(taker, spot, true);
      const ready = () => bt >= (ctl.set.direct || ctl.set.kind === 'penalty' ? 2.4 : 0.95) && W.bodies[1-ctl.set.side].every(b => !b || metres(b, spot) >= 9.15);
      return waitUntil(ready, () => { placeAt(spot, taker); return then(); }, null, 5);
    }
    const finish = () => (then ? then() : setup);
    // On a distant foul restart the referee puts a new ball down during the
    // cut. Don't send the taker away from the spot after a still-moving ball.
    if (ctl.set?.kind === 'fk' && taker && body(taker) &&
        (metres(body(taker), spot) > CUT_FAR || metres(W.ball, spot) > 4)) {
      ctl.holder = null;
      later(() => resetBall(spot), 0.45);
      setUpUnderCut(taker, spot, true);
      return waitUntil(() => bt >= 0.95, () => { placeAt(spot,taker); return finish(); }, null, 1.2);
    }
    const far = taker && body(taker) && metres(body(taker), spot) > CUT_FAR && metres(body(taker), W.ball) > CUT_FAR;
    // play was stopped with the ball running on (an offside, a foul on the run): nobody chases it 15 m and walks it back,
    // a ball is put on the spot
    const stray = W.ball.state !== 'held' && metres(W.ball, spot) > 6;
    if (!inPlay(W.ball) || W.ball.state === 'dead' && !taker || far || stray) {
      const replacing = (far || stray) && inPlay(W.ball);
      if (replacing) later(() => { resetBall(spot, true); ctl.claim = null; ctl.receiver = null; }, 0.45);   // the ball is put on the spot (under the cut when far)
      else resetBall(spot, !inPlay(W.ball));   // a new ball (fades in)
      if (!taker || !body(taker)) return setup;
      setUpUnderCut(taker, spot);
      return waitUntil(() => (!replacing || bt >= 0.45) && metres(body(taker), spot) < 1.2, () => { placeAt(spot); return finish(); }, taker, 9);
    }
    if (!taker || !body(taker)) { resetBall(spot); return setup; }
    if (metres(W.ball, spot) < 1.5) { resetBall(spot, metres(W.ball, spot) > 0.8); setUpUnderCut(taker, spot); return waitUntil(() => metres(body(taker), spot) < 1.2, () => { placeAt(spot, taker); return finish(); }, taker, 9); }
    // carry: take the ball, walk it to the spot, put it down
    claim(taker);
    ctl.carryTo = { ...spot };
    return waitUntil(() => owns(taker) && metres(body(taker), spot) < 0.9, () => { placeAt(spot, taker); ctl.carryTo = null; return finish(); }, taker, 6);
  }
  // a broadcast cut while a set piece is set up and its taker is far from the spot: the picture dips for a moment and
  // everybody is in place when it comes back (nobody is seen running 40 m to take a corner or a throw-in)
  function setUpUnderCut(taker, spot, force = false) {
    if (!taker || !body(taker) || (!force && metres(body(taker), spot) < CUT_FAR)) return;
    hooks.fade?.(0.9);
    later(() => {
      W.ts = null;
      updateTargets(W, ctl);
      const put = (b, p) => { b.x = b.px = b.tx = b.sx = p.x; b.y = b.py = b.ty = b.sy = p.y; b.vx = b.vy = 0; };
      for (const team of W.bodies) for (const b of team) if (b) put(b, { x: b.tx, y: b.ty });
      const r = ctl.receiver && W.bodies[ctl.receiver.side][ctl.receiver.i];
      if (r && ctl.receiver.at) put(r, ctl.receiver.at);
      const tb = body(taker); if (tb) put(tb, spot);
    }, 0.45);
  }
  // the ball sits on the spot, the taker stands just behind it (he will run onto it when he plays it)
  function placeAt(spot, taker = null) {
    resetBall(spot);
    if (taker) giveBall(W.ball, taker);
    W.ball.x = W.ball.px = spot.x; W.ball.y = W.ball.py = spot.y;
    if (taker) { W.ball.state = 'held'; W.ball.owner = taker; W.ball.pin = true; }   // it stays on the spot until it is played
  }
  // before he plays it he shapes his body to it: a pass or a shot behind his back is struck once he has turned (a few
  // tenths of a second at most); facing the right way already, it goes at once
  function aimThen(key, p, fn) {
    const b = key && body(key);
    if (!b || !p || ctl.set || W.ball.state === 'flight') return fn();
    const a = Math.atan2((p.y - b.y) * MY, (p.x - b.x) * MX);
    const off = () => { let d = a - b.face; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
    // the leg goes back before the ball goes: a ball that left without a swing looked as if it had moved by itself
    const swing = () => { b.aim = { x: p.x, y: p.y, until: W.time + SWING }; const t0 = bt; return waitUntil(() => bt - t0 >= SWING - 0.01, fn, null, SWING, true); };
    if (off() < 1.5) return swing();
    b.aim = { x: p.x, y: p.y, until: W.time + 0.45 }; b.lookX = p.x; b.lookY = p.y;
    return waitUntil(() => off() < 1.0, swing, null, 0.35, true);   // a short wait: if he cannot turn in time he plays it anyway
  }
  const outOfPlay = (p) => p.x < -0.4 || p.x > 100.4 || p.y < -0.3 || p.y > 100.3;
  // where play restarts for a ball that went out at p and is now `key`'s side's: over a goal line a goal kick (own
  // line) or the corner flag's side of the box edge, over a touchline the line itself
  function restartSpot(key, p) {
    if (p.y < 0 || p.y > 100) {
      const own = (p.y < 0) === (key[0] === 0);
      return own ? fromRel(key[0], clamp(rel(key[0], p).u < 50 ? 40 : 60, 30, 70), 5.2) : { x: clamp(p.x, 0.6, 99.4), y: p.y < 0 ? 0.6 : 99.4 };
    }
    return { x: p.x < 50 ? 0.4 : 99.6, y: clamp(p.y, 2, 98) };
  }
  // a point just over the goal line that `att` attacks, on the side of x (never inside the goal mouth)
  function outBehind(att, x) {
    let u = clamp(x + (R() - 0.5) * 16, 4, 96);
    if (Math.abs(u - 50) < GOAL_HALF + 2) u = 50 + Math.sign(u - 50 || 1) * (GOAL_HALF + 3 + R() * 4);
    return { x: u, y: att === 0 ? 101.8 : -1.8 };
  }

  // the ball is never handed to a player far from it: he runs to it and takes it when he gets there
  // a ball that has stopped is taken from a stride away (the foot reaches for it); a moving one when he is on it
  const reach = () => (W.ball.state === 'dead' ? 1.7 : 1.15);
  // a rolling ball is met where it will be when he gets there, not chased where it was
  function meetPoint(key) {
    const b = body(key), B = W.ball;
    if (!b || B.state !== 'roll') return B;
    for (let t = 0; t <= 3; t += 0.15) { const p = ballIn(B, t); if (timeTo(b, p) <= t + 0.05) return p; }
    return restOf(B);
  }
  function claim(key) {
    const b = body(key);
    if (!b) return;
    // the ball is out of play (behind the goal, over the touchline): nobody runs out to fetch it — a new ball is put
    // down where play restarts (a goal kick from the six-yard box, a throw from the line) and he takes it there
    if (W.ball.state !== 'flight' && outOfPlay(W.ball)) {
      const spot = restartSpot(key, W.ball);
      resetBall(spot, true);
      if (metres(b, spot) > CUT_FAR) setUpUnderCut(key, spot);
    }
    if (metres(b, W.ball) < reach() && W.ball.state !== 'flight') take(key);
    else { ctl.claim = key; ctl.receiver = { side: key[0], i: key[1], at: { x: W.ball.x, y: W.ball.y } }; }
  }
  const rel = (side, p) => (side === 0 ? { u: p.x, v: p.y } : { u: 100 - p.x, v: 100 - p.y });

  // shot + outcome as one action: the keeper moves to the ball, a save is made within his reach, a goal goes in
  function shot(k, outcome, direct = false) {
    const e = S.E[k];
    const att = e.type === 'save' && direct ? 1 - e.team : e.team;
    const shooter = (direct && ctl.set?.taker) || id2(direct && e.type === 'save' ? e.by : e.p) || id2(e.p);
    const keeperKey = W.lineup[1 - att].findIndex((pl, i) => pl.mevki === 'GK' && W.bodies[1 - att][i]);
    const gk = keeperKey >= 0 ? [1 - att, keeperKey] : null;
    const g = gk && body(gk);
    const goalY = att === 0 ? 100 : 0, inY = att === 0 ? 100.9 : -0.9, lineY = att === 0 ? 99.2 : 0.8;
    const head = e.shotType === 'head';
    let tx, ty = goalY, h = head ? 0.25 : 0.6;   // a header starts high (where it was met) and goes down
    const side = R() < 0.5 ? -1 : 1, vShot = shotSpeed(e.shotType, R());
    const est = clamp(metres(W.ball, { x: 50, y: goalY }) / vShot, 0.25, 1.3);
    const reachU = (1.4 + 4.2 * est) / MX;                       // how far the keeper can get across in that time
    const kx = g ? g.x : 50;
    if (outcome === 'goal') {
      // out of the keeper's reach when possible, otherwise into the far corner
      const far = kx < 50 ? 1 : -1;
      tx = 50 + far * (GOAL_HALF - 0.8 - R() * 1.5);
      if (Math.abs(tx - kx) < reachU * 0.8) tx = 50 + far * (GOAL_HALF - 0.6);
      ty = inY;
    } else if (outcome === 'save') tx = clamp(kx + side * R() * (1.2 / MX), 50 - GOAL_HALF - 1, 50 + GOAL_HALF + 1); // within a dive of where he stands
    else if (outcome === 'post') tx = 50 + side * GOAL_HALF;
    else if (outcome === 'block') {
      // the blocker steps into the line of the shot, between the ball and the goal
      const bl = id2(S.E[k + 1]?.p); const bp = bl && body(bl) ? body(bl) : W.ball;
      tx = lerp(W.ball.x, bp.x, 0.85); ty = lerp(W.ball.y, bp.y, 0.85);
      if (bl) { ctl.blocker = bl; ctl.receiver = { side: bl[0], i: bl[1], at: { x: tx, y: ty } }; later(() => setState(body(bl), 'slide', 0.5), 0.12); }   // he throws himself in front of it
    }
    else if (outcome === 'wall') {
      const wall = ctl.set.wall || [];
      const blocker = W.bodies[1-att][wall[Math.floor(wall.length/2)]];
      tx = blocker?.x ?? 50; ty = blocker?.y ?? goalY;
    }
    else { tx = 50 + side * (GOAL_HALF + 1 + R() * 6); ty = att === 0 ? 100.8 : -0.8; h = R() < 0.4 ? 2.6 : 0.8; } // wide or over
    if (outcome === 'save') ty = g ? clamp(g.y, 0.8, 99.2) : lineY;   // met where the keeper stands
    const d = metres(W.ball, { x: tx, y: ty });
    const fly = clamp(d / vShot, 0.25, 1.6);
    if (shooter) setState(body(shooter), head ? 'jump' : 'kick', 0.35);
    hooks.cue({ kind: 'shot', head });
    ctl.holder = null;
    const after = S.E[k + (direct ? 1 : 2)];
    const toCorner = after?.type === 'corner';
    // what comes off the keeper, the post or the blocker flies at most 24 m/s, a deflection rolls at most 18 m/s (their
    // times were capped at 1.3–1.5 s: a long shot blocked out for a corner 67 m away crossed the pitch at 60 m/s)
    kick(W.ball, { x: tx, y: ty }, fly, 'shot', h, () => {
      if (outcome === 'goal') { hooks.cue({ kind: 'net' }); W.ball.state = 'dead'; W.ball.net = { x: W.ball.vx * MX * 2, y: W.ball.vy * MY * 2 }; W.ball.vx = W.ball.vy = 0; }
      else if (outcome === 'save') {
        hooks.cue({ kind: 'save' });
        if ((e.kind === 'hold' || (e.kind === 'penalty' && !e.parry)) && gk) { claim(gk); return; }
        const rb = toCorner ? { x: 50 + side * (GOAL_HALF + 2 + R() * 3), y: att === 0 ? 101.8 : -1.8 } : landing(direct ? k : k + 1, { x: tx + side * 6, y: att === 0 ? 92 : 8 });
        const d = Math.max(clamp(metres(W.ball, rb) / 16, 0.45, 1.3), metres(W.ball, rb) / 24); if (toCorner) kick(W.ball, rb, d, 'air', 2.2); else loose(rb, d, 'air', 1.2, landingOf(direct ? k : k + 1).key);   // parried (round the post for a corner)
      } else if (outcome === 'post') { hooks.cue({ kind: 'post' }); const rb = landing(direct ? k : k + 1, { x: 50, y: att === 0 ? 90 : 10 }); loose(rb, Math.max(clamp(metres(W.ball, rb) / 15, 0.5, 1.4), metres(W.ball, rb) / 24), 'air', 1.0, landingOf(direct ? k : k + 1).key); }
      else if (outcome === 'block') { hooks.cue({ kind: 'block' }); const rb = toCorner ? outBehind(att, tx) : landing(direct ? k : k + 1, { x: W.ball.x, y: W.ball.y }); const d = Math.max(clamp(metres(W.ball, rb) / 14, 0.45, 1.5), metres(W.ball, rb) / 18); if (toCorner) kick(W.ball, rb, d, 'ground'); else loose(rb, d, 'ground', 0, landingOf(direct ? k : k + 1).key); }   // a deflection loses pace
      else W.ball.state = 'dead';
    });
    // the keeper reads the shot: moves along his line towards it and dives when it is close
    if (g && outcome !== 'wall' && outcome !== 'block') {
      ctl.receiver = outcome === 'save' ? { side: gk[0], i: gk[1], at: { x: tx, y: ty } }
        : { side: gk[0], i: gk[1], at: { x: lerp(g.x, clamp(tx, 50 - GOAL_HALF, 50 + GOAL_HALF), outcome === 'goal' ? 0.5 : 1), y: att === 0 ? 98.6 : 1.4 } };
      later(() => setState(body(gk), Math.abs(tx - g.x) > 1.6 ? (tx > g.x ? 'diveR' : 'diveL') : 'set', 0.9), fly * 0.45);
    }
    if (outcome === 'goal') {
      const scorer = id2(direct ? e.p : S.E[k + 1].p) || shooter;
      later(() => {
        hooks.goal(direct ? k : k + 1);
        const flagX = (scorer && body(scorer) ? body(scorer).x : 50) < 50 ? 4 : 96;
        ctl.celebrate = scorer ? { side: scorer[0], i: scorer[1], flag: { x: flagX, y: att === 0 ? 96 : 4 } } : null;
        ctl.set = null; ctl.receiver = null; retarget();
      }, fly + 0.15);
      return fly + 5.2;
    }
    if (!direct && OUTCOME.has(outcome)) later(() => hooks.event(k + 1), fly);
    return fly + (outcome === 'save' || outcome === 'post' ? 0.9 : 0.7);
  }

  // ── per physics step ──
  function step(dt) {
    if (!beats.length) return;
    bt += dt; tick += dt;
    for (let n = timers.length - 1; n >= 0; n--) if (timers[n].at <= bt) { const t = timers.splice(n, 1)[0]; t.fn(); }
    if (ctl.gate) {
      const g = ctl.gate;
      if (g.cond() || bt > g.until) {
        if (!g.cond() && !g.soft) globalThis.__gateLog?.push({ ev: S.E[W.k].type, set: ctl.set?.kind, k: W.k, who: g.key && W.lineup[g.key[0]][g.key[1]].mevki, d: g.key && body(g.key) ? metres(body(g.key), W.ball).toFixed(1) : null, ball: W.ball.state }); // test aid
        ctl.gate = null;
        const d = g.then();
        if (ctl.gate == null) beatDur = typeof d === 'number' ? bt + d : bt + 0.3;
      }
    }
    if (ctl.claim) {
      const b = body(ctl.claim);
      if (!b) ctl.claim = null;
      else if (W.ball.state !== 'flight' && metres(b, W.ball) < reach()) { take(ctl.claim); ctl.receiver = null; }
    }
    keepLive();
    if (tick >= 0.2) { tick = 0; retarget(); }
    drive();
    if (bt >= beatDur) {
      if (ctl.afterFlight) { const f = ctl.afterFlight; ctl.afterFlight = null; const d = f(); beatDur = d == null ? Infinity : bt + d; return; }
      next();
    }
  }

  // a rolling ball that a player is about to collect (a pass into his path, a loose ball he goes for) stays in play:
  // where it would stop beyond the line, the grass takes a little more pace off it so it stops just inside — the man it
  // is meant for no longer chases it out behind the goal or over the touchline. A ball meant to go out (a wide shot, a
  // ball over the line for a throw, a corner) has nobody collecting it and is left alone.
  function keepLive() {
    const B = W.ball;
    if (B.state !== 'roll' || !(ctl.claim || ctl.receiver || ctl.gate?.key || ctl.live) || outOfPlay(B)) return;
    const r = restOf(B), lim = (c, to, lo, hi) => (to > hi ? Math.max(0, hi - c) / (to - c) : to < lo ? Math.max(0, c - lo) / (c - to) : 1);
    const k = Math.min(lim(B.x, r.x, 0.8, 99.2), lim(B.y, r.y, 0.6, 99.4));
    if (k >= 1) return;
    const v = Math.hypot(B.vx * MX, B.vy * MY);
    // just down from the air the bounce takes the pace off it; bouncing on, a little more with every step
    if (B.fell || B.z > 0) { const c = B.fell ? 0.75 * k : 0.97; B.fell = false; B.vx *= c; B.vy *= c; }
    else B.q = clamp(rollOut(v) / Math.max(0.1, metres(B, r) * k), B.q || 1, 12);
  }
  // a delivery's swing as a lateral offset (metres) for the physics: an inswinger (spin > 0) bends towards the goal it
  // attacks, an outswinger away from it; more spin, more bend (at most 9 % of the length)
  function swing(from, dest, spin, goalY) {
    const dx = (dest.x - from.x) * MX, dy = (dest.y - from.y) * MY, L = Math.hypot(dx, dy);
    if (L < 3) return null;
    const gx = (50 - (from.x + dest.x) / 2) * MX, gy = (goalY - (from.y + dest.y) / 2) * MY;
    const towards = Math.sign(-dy * gx + dx * gy) || 1;
    return towards * Math.sign(spin) * Math.min(L * 0.09, (L * Math.abs(spin)) / 1000);
  }
  function onsideMargin(key) {
    const side = key[0];
    const line = Math.max(50, offsideLine(W, side, rel(side,W.ball).v));
    return (line - rel(side,body(key)).v) * MY;
  }
  // Action participants and the ball carrier move with priority over the shape.
  function drive() {
    const go = (key, p, mode = 'sprint') => { const b = body(key); if (b) { b.tx = p.x; b.ty = p.y; b.mode = mode; b.urgent = true; b.why = 'drive'; } };
    if (ctl.windup) {
      const { rc, target } = ctl.windup, b = body(rc), sign = rc[0] ? -1 : 1;
      const margin = onsideMargin(rc);
      const speed = Math.max(0, sign * b.vy * MY);
      const space = margin - 0.45 - speed * speed / 12;
      const depth = space < 0 ? Math.min(-2,space) : Math.min(9, space + 1);
      go(rc, { x: lerp(b.x,target.x,0.25), y: b.y + sign * depth / MY });
    }
    // the man who meets a delivery (a keeper coming, a defender cutting it out) gets there when the ball does
    if (ctl.meet && body(ctl.meet) && ctl.meet.at) { const d = metres(body(ctl.meet), ctl.meet.at), left = Math.max(0.25, ctl.meet.eta - W.time); go(ctl.meet, ctl.meet.at, d / left > 4 || d > 12 ? 'sprint' : 'run'); }
    if (ctl.claim && W.ball.state !== 'flight') go(ctl.claim, meetPoint(ctl.claim));
    // the man a ball is on its way to pushes off at once
    for (const key of [ctl.claim, W.ball.flight?.who, ctl.receiver && [ctl.receiver.side, ctl.receiver.i]]) { const b = body(key); if (b) b.burst = b.clock + 0.1; }
    // the man who loses the header still goes up for it
    if (ctl.duel && body(ctl.duel) && ctl.duel.at) go(ctl.duel, ctl.duel.at, metres(body(ctl.duel), ctl.duel.at) > 6 ? 'sprint' : 'run');
    // the rival in a race goes for the ball (or where it is rolling to), stopping a stride short of it
    if (ctl.contest && body(ctl.contest)) {
      const c = body(ctl.contest), p = W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : meetPoint(ctl.contest);
      const d = metres(c, p), k = d > 1.3 ? (d - 1.1) / d : 0;
      go(ctl.contest, { x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k });
    }
    // to a ball in play he sprints; to a dead ball (a set piece, a throw) he runs — nobody sprints to take a throw-in
    if (ctl.gate?.key && !owns(ctl.gate.key)) go(ctl.gate.key, W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : meetPoint(ctl.gate.key), ctl.set || ctl.dead || W.ball.state === 'dead' && ctl.setFresh ? 'run' : 'sprint');
    // the man on the ball takes it where the action needs it: to a set piece's spot at a jog, into a shooting position
    // at pace, down the flank to cross at a run (a waiting gate used to turn every one of these into a jog)
    if (ctl.carryTo && W.ball.owner && body(W.ball.owner)) go(W.ball.owner, ctl.carryTo, ctl.set || ctl.dead ? 'jog' : ctl.carryFast ? 'sprint' : 'run');
  }

  function retarget() {
    if (!ctl) return;
    if (W.ball.owner) ctl.holder = W.ball.owner;
    updateTargets(W, ctl);
    // off the ball everybody follows the team's shape (taktik.mjs); the engine's own off-ball positions are no longer
    // mixed in — they pulled single players out of the lines. The men in the action go where the engine has them.
    const busy = new Set([ctl.holder, ctl.windup?.rc, ctl.presser, ctl.claim, ctl.meet, ctl.setHeader, ctl.contest, ctl.duel, ctl.gate?.key, ctl.receiver && [ctl.receiver.side, ctl.receiver.i], ctl.runner].filter(Boolean).map((x) => x[0] + ':' + x[1]));
    discipline(W, ctl, busy);   // nobody waits offside, the back line stays goal-side of the deepest forward
    if (ctl.trap) {
      const { side, att, v } = ctl.trap;
      W.bodies[side].forEach((b, i) => {
        if (!b || W.lineup[side][i].mevki === 'GK' || rel(att, b).v < v - 6) return;
        const t = fromRel(att, rel(att, { x: b.tx, y: b.ty }).u, v); b.tx = t.x; b.ty = t.y; b.mode = 'run'; b.paceT = W.time;
      });
    }
    drive();
  }

  // dead time (a set piece being set up, a player walking to a restart) is played faster, never skipped
  // (a man running to a ball in open play is not dead time: speeding the clock up then made him look like he flew)
  const hurry = () => !!(ctl && ctl.gate && (ctl.set || ctl.dead));
  return { play, step, get active() { return beats.length > 0; }, get ctl() { return ctl; }, get hurry() { return hurry(); } };
}
export { MX, MY };
