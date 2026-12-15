// Draft XI 2D — tactical engine (prompt §1 Tactical Engine, §3, §7, §8).
// Gives every player a target and a pace each decision tick. Movement is never "run at the ball": it comes from
// the team's shape (formation slots, line height, block width), the phase of play and the player's position on
// the field, adjusted by the team's tactic settings (the same settings the match engine uses):
//   without the ball — a flat back line that steps up and drops with the ball and the line height; the block slides
//   towards the ball by the closed area; the nearest player presses goal-side and shows the carrier outside, the
//   next one covers behind him, a high press sends a third onto the nearest passing option; in the last third the
//   defenders pick up runners (zone + man); the keeper sits on the line between ball and goal centre.
//   with the ball — centre-backs split in build-up, the holding midfielder screens, wide players give width (or
//   tuck in for "centre"), full-backs push on the ball side and overlap for "wings", the two closest team-mates
//   offer a safe and a forward angle, the striker holds the last line and runs in behind on through-ball / fast /
//   counter plans, crosses fill near post, far post and the penalty spot.
// Player roles are not used: behaviour follows the position the player plays (the user's decision).
import { FORMATIONS, zonePoint } from '../../engine/formations.mjs?v=2';
import { MX, MY, clamp, lerp, toRel, fromRel, onPitch, metres, GOAL_HALF, BOX } from './saha.mjs?v=2';
import { speedOf } from './fizik.mjs?v=8';

const DEF = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB']), FULL = new Set(['LB', 'RB', 'LWB', 'RWB']);
const WIDE = new Set(['LM', 'RM', 'LW', 'RW']), MID = new Set(['DM', 'CM', 'AM']);

/** Formation slots → base positions in the team frame (u lateral, v depth), with and without the ball. */
export function basePositions(formation, lineup) {
  const tpl = Object.fromEntries((FORMATIONS[formation] || FORMATIONS['4-3-3']).map((s) => [s[0], s]));
  return lineup.map((pl) => {
    const s = tpl[pl.slot] || [pl.slot, '', pl.mevki, 'C3', 'C3'];
    const a = zonePoint(s[3]), d = zonePoint(s[4]);
    return { poss: { u: a.x / 6.8, v: a.y / 10.5 }, def: { u: d.x / 6.8, v: d.y / 10.5 } };
  });
}

/**
 * W: { bodies[side][i], ball, lineup[side][i] {id, mevki}, base[side][i], tactic[side], minute }
 * P (from the director): { poss, holder: [side,i] | null, receiver: {side,i,at} | null, runner: [side,i] | null,
 *   presser: [side,i] | null, set: { kind, side, at } | null, celebrate: { side, i } | null, dead: bool, counter: bool }
 */
export function updateTargets(W, P) {
  const ball = { x: W.ball.x, y: W.ball.y };
  for (let side = 0; side < 2; side++) {
    const out = W.bodies[side].map(() => null);
    if (P.celebrate) celebration(W, P, side, out);
    else if (P.set && !OPEN_SET.has(P.set.kind)) setPiece(W, P, side, out, ball);
    else if (P.poss === side) attack(W, P, side, out, ball);
    else defend(W, P, side, out, ball);
    // a throw-in or a free kick out on the pitch is taken in the shape of open play (both sides pick up their men as in
    // play): only the taker goes to the ball
    const open = P.set && OPEN_SET.has(P.set.kind);
    if (open && P.set.taker?.[0] === side && W.bodies[side][P.set.taker[1]] && !(P.holder && P.holder[0] === side && P.holder[1] === P.set.taker[1])) out[P.set.taker[1]] = { ...P.set.at, mode: 'run', free: true };
    individual(W, P, side, out, ball);
    spacing(W, side, out, P);
    // a free kick: the other side gives the ball 9.15 m until it is taken
    if (P.set && (P.set.kind === 'fk' || P.set.kind === 'fk_wall' || P.set.kind === 'fk_box') && P.set.side !== side) keepOff(W, side, out, P.set.at, 9.15);
    W.bodies[side].forEach((b, i) => {
      const o = out[i];
      if (!o || !b) return;
      // people, not a rigid block: each player in shape drifts a little on his own slow rhythm (the back line much less,
      // so it stays a line); players in the action (sprinting / free) and set pieces are left exactly where they are sent
      if (!P.set && !P.celebrate && !o.free && !o.mark && o.mode !== 'sprint' && W.lineup[side][i].mevki !== 'GK') {
        const t = W.time || 0, ph = (side * 11 + i) * 1.7, back = DEF.has(W.lineup[side][i].mevki);
        o.x += (Math.sin(t * (0.23 + (i % 4) * 0.04) + ph) * (back ? 0.9 : 1.8)) / MX;
        o.y += (Math.cos(t * (0.19 + (i % 3) * 0.05) + ph * 0.7) * (back ? 0.4 : 1.4)) / MY;
      }
      const p = onPitch(o, o.free ? -1 : 0.8);
      b.tx = p.x; b.ty = p.y;
      b.mode = holdPace(b, o.mode || paceFor(b, p), W.time || 0);
      b.marking = !!o.mark;   // the director leaves a marker's target alone (no engine blend)
      b.lookX = ball.x; b.lookY = ball.y;
    });
  }
}

const OPEN_SET = new Set(['throw', 'fk']);
// everyone of this side out of the circle of radius r (metres) round the spot, pushed straight out from it
function keepOff(W, side, out, at, r) {
  out.forEach((o, i) => {
    if (!o || W.lineup[side][i].mevki === 'GK') return;
    const dx = (o.x - at.x) * MX, dy = (o.y - at.y) * MY, d = Math.hypot(dx, dy);
    if (d >= r) return;
    const ux = d > 0.1 ? dx / d : 0, uy = d > 0.1 ? dy / d : (side === 0 ? -1 : 1);
    o.x = at.x + (ux * (r + 0.4)) / MX; o.y = at.y + (uy * (r + 0.4)) / MY;
  });
}

// a man speeds up at once but eases off only after holding a pace for a moment: the pace no longer flips between run
// and sprint every decision tick (it did for one change in ten frames, mostly markers), which read as surging
const LV = { walk: 0, jog: 1, run: 2, sprint: 3 };
function holdPace(b, want, t) {
  const cur = b.mode in LV ? b.mode : 'jog';
  if (want === cur) return cur;
  if (LV[want] < LV[cur] && t - (b.paceT ?? -9) < 0.8) return cur;
  b.paceT = t;
  return want;
}

// pace from the distance to cover: no sprinting to stand in shape (a man out of position runs back; only one caught
// 30 m out of it sprints) — the sprints belong to the men in the action (the ball, the press, the run in behind)
// hysteresis: stay at the current pace unless the distance is clearly past the next threshold (no flicker at a boundary)
function paceFor(b, p) {
  const d = Math.hypot((p.x - b.x) * MX, (p.y - b.y) * MY);
  const want = d > 30 ? 'sprint' : d > 8 ? 'run' : d > 2.5 ? 'jog' : 'walk';
  const lv = { walk: 0, jog: 1, run: 2, sprint: 3 }, cur = b.mode in lv ? b.mode : 'jog';
  if (Math.abs(lv[want] - lv[cur]) !== 1) return want;
  const edge = { 'walk-jog': 2.5, 'jog-run': 8, 'run-sprint': 30 }[lv[want] > lv[cur] ? `${cur}-${want}` : `${want}-${cur}`];
  return Math.abs(d - edge) < 1.5 ? cur : want;
}

// ── individual decisions ──
// The team shape (attack / defend above) gives every player an anchor: where his role puts him right now. Each
// player not in the action then decides for himself where to stand: he weighs his anchor and a ring of nearby spots
// (wider for forwards, tighter for defenders) and takes the best one for his job, judged with his own attributes.
//   with the ball   — space from the nearest opponent (more for a good positioner), an open passing lane from the
//                     ball (more for a midfielder with vision), ground gained, not offside, not on a team-mate's toes;
//                     midfielders stay at a passing distance from the ball, defenders stay near their place
//   without it      — his zone, goal-side of the attacker he picks up (tighter near our goal, more for a good marker),
//                     standing in a passing lane from the ball (more for a good tackler), the back line's depth (more
//                     for a disciplined positioner), not too far from the team
// A new spot is taken only when it is clearly better than the one he chose last time (no dithering between two).
const RING = Array.from({ length: 6 }, (_, k) => [Math.cos((k * Math.PI) / 3 + 0.3), Math.sin((k * Math.PI) / 3 + 0.3)]);
function segMetres(p, a, b) {
  const ax = a.x * MX, ay = a.y * MY, dx = b.x * MX - ax, dy = b.y * MY - ay, L = dx * dx + dy * dy || 1;
  const t = clamp(((p.x * MX - ax) * dx + (p.y * MY - ay) * dy) / L, 0, 1);
  return Math.hypot(p.x * MX - ax - t * dx, p.y * MY - ay - t * dy);
}
function individual(W, P, side, out, ballNow) {
  if ((P.set && !OPEN_SET.has(P.set.kind)) || P.celebrate || P.poss == null) return;
  const att = P.poss === side, L = W.lineup[side], bodies = W.bodies[side], oppL = W.lineup[1 - side];
  const attrs = W.attrs?.[side] || [];
  const ball = W.ball.state === 'flight' && W.ball.flight ? { x: W.ball.flight.tx, y: W.ball.flight.ty } : ballNow;   // where it is going
  const holderJ = P.holder && P.holder[0] !== side ? P.holder[1] : -1;
  // opponents where they will be in a moment (a defender goes to where his man is going, not where he was)
  const foes = W.bodies[1 - side].map((o, j) => (o && oppL[j].mevki !== 'GK' ? { x: o.x + (o.vx || 0) * 0.35, y: o.y + (o.vy || 0) * 0.35, j } : null)).filter(Boolean);
  const busy = (i) => (P.holder && P.holder[0] === side && P.holder[1] === i) || (P.receiver && P.receiver.side === side && P.receiver.i === i) || (P.runner && P.runner[0] === side && P.runner[1] === i);
  const line = att ? offsideLine(W, side, depth(side, ballNow)) : 0;
  const bDepth = depth(side, ball);
  // without the ball: who picks up whom (back line first, each from his anchor), the line depth and the team's centre
  const assign = {};
  let lineDepth = 0, cx = 0, cy = 0, n = 0;
  if (!att) {
    const taken = new Set();
    const order = L.map((pl, i) => i).filter((i) => out[i] && !out[i].free && out[i].mode !== 'sprint' && L[i].mevki !== 'GK')
      .sort((x, y) => (DEF.has(L[x].mevki) ? 0 : L[x].mevki === 'DM' ? 1 : 2) - (DEF.has(L[y].mevki) ? 0 : L[y].mevki === 'DM' ? 1 : 2));
    for (const i of order) {
      // a runner in our last third is picked up from further away (nobody is left free near our goal)
      let best = null, bd = 1e9;
      for (const f of foes) {
        if (f.j === holderJ || taken.has(f.j)) continue;
        const reach = DEF.has(L[i].mevki) ? (depth(side, f) < 40 ? 22 : 15) : (depth(side, f) < 40 ? 15 : 11);
        const d = metres(out[i], f); if (d < reach && d < bd) { bd = d; best = f; }
      }
      if (best) { taken.add(best.j); assign[i] = best; }
    }
    const lineDs = L.map((pl, i) => (out[i] && DEF.has(pl.mevki) ? depth(side, out[i]) : null)).filter((v) => v != null).sort((x, y) => x - y);
    lineDepth = lineDs.length ? lineDs[Math.floor(lineDs.length / 2)] : 0;
  }
  out.forEach((o, i) => { if (o && L[i].mevki !== 'GK') { cx += o.x; cy += o.y; n++; } });
  const centre = { x: cx / Math.max(1, n), y: cy / Math.max(1, n) };
  const goal = fromRel(side, 50, 0);

  out.forEach((o, i) => {
    const b = bodies[i], m = L[i].mevki;
    if (!o || !b || o.free || o.mode === 'sprint' || m === 'GK' || busy(i)) return;
    const role = DEF.has(m) ? 'def' : MID.has(m) ? 'mid' : 'fwd', a = attrs[i] || {}, k = (v) => 0.6 + 0.8 * ((v ?? 60) / 100);
    const anchor = { x: o.x, y: o.y };
    const R = att ? (role === 'def' ? 3 : role === 'mid' ? 4.5 : 5.5) : (role === 'def' ? 2.5 : 3.5);
    let score;
    if (att) {
      const w = role === 'fwd' ? { A: 0.1, S: 0.9 * k(a.posn), L: 0.7, P: 0.25 } : role === 'mid' ? { A: 0.16, S: 0.6, L: 1.0 * k(a.vis), P: 0.12 } : { A: 0.4, S: 0.35, L: 0.5, P: 0.02 };
      score = (q) => {
        let s = -w.A * metres(q, anchor), near = 9;
        for (const f of foes) near = Math.min(near, metres(q, f));
        s += w.S * near;
        const db = metres(q, ball);
        if (db > 4 && db < 35) { let lane = 4; for (const f of foes) lane = Math.min(lane, segMetres(f, ball, q)); s += w.L * lane; }
        s += w.P * (depth(side, q) - depth(side, anchor)) * MY;
        if (depth(side, q) > line - 0.9 / MY) s -= 30;
        if (role === 'mid') s -= 0.15 * Math.max(0, Math.abs(db - 14) - 6);
        for (let j = 0; j < out.length; j++) { if (j === i || !out[j]) continue; const d = metres(q, out[j]); if (d < 7) s -= 1.2 * (7 - d); }
        return s;
      };
    } else {
      const own3 = bDepth < 40;
      const w = role === 'def' ? { A: 0.25, M: 0.9 * k(a.mar) * (own3 ? 1.4 : 1), L: 0.5 * k(a.tac), Ln: 0.35 * k(a.posn) } : role === 'mid' ? { A: 0.3, M: 0.5 * k(a.mar), L: 0.8 * k(a.tac), Ln: 0 } : { A: 0.45, M: 0.25, L: 0.6, Ln: 0 };
      const f0 = assign[i];
      let gs = null;
      if (f0) { const g = norm({ x: (goal.x - f0.x) * MX, y: (goal.y - f0.y) * MY }), t = own3 ? 1.4 : 2.4; gs = { x: f0.x + (g.x * t) / MX, y: f0.y + (g.y * t) / MY }; }
      const lanes = foes.filter((f) => f.j !== holderJ && metres(f, ball) < 25);
      score = (q) => {
        let s = -w.A * metres(q, anchor);
        if (gs) s -= w.M * metres(q, gs);
        for (const f of lanes) { const d = segMetres(q, ball, f); if (d < 2.5) s += w.L * (2.5 - d); }
        if (w.Ln) s -= w.Ln * Math.abs(depth(side, q) - lineDepth) * MY;
        s -= 0.2 * Math.max(0, metres(q, centre) - 22);
        for (let j = 0; j < out.length; j++) { if (j === i || !out[j]) continue; const d = metres(q, out[j]); if (d < 5) s -= 1.0 * (5 - d); }
        return s;
      };
    }
    const cands = [anchor];
    for (const [cxr, cyr] of RING) { cands.push({ x: anchor.x + (cxr * R) / MX, y: anchor.y + (cyr * R) / MY }); cands.push({ x: anchor.x + (cxr * 2 * R) / MX, y: anchor.y + (cyr * 2 * R) / MY }); }
    if (!att) {
      // the spots a defender actually thinks of: goal-side of his man (and halfway there), and across the nearest passing lanes
      const f0 = assign[i];
      if (f0) { const g = norm({ x: (goal.x - f0.x) * MX, y: (goal.y - f0.y) * MY }), t = bDepth < 40 ? 1.4 : 2.4, gs = { x: f0.x + (g.x * t) / MX, y: f0.y + (g.y * t) / MY }; cands.push(gs, { x: lerp(anchor.x, gs.x, 0.5), y: lerp(anchor.y, gs.y, 0.5) }); }
      foes.filter((f) => f.j !== holderJ && metres(f, ball) < 25).sort((p, q) => metres(p, anchor) - metres(q, anchor)).slice(0, 2).forEach((f) => {
        const ax = ball.x * MX, ay = ball.y * MY, dx = f.x * MX - ax, dy = f.y * MY - ay, Lq = dx * dx + dy * dy || 1;
        const t = clamp(((anchor.x * MX - ax) * dx + (anchor.y * MY - ay) * dy) / Lq, 0.25, 0.85);
        cands.push({ x: (ax + t * dx) / MX, y: (ay + t * dy) / MY });
      });
    }
    let prev = null;
    if (b.dec && b.dec.att === att) { prev = { x: anchor.x + b.dec.dx / MX, y: anchor.y + b.dec.dy / MY }; cands.push(prev); }
    let best = anchor, bs = -1e9;
    for (const q of cands) { if (q.x < 1 || q.x > 99 || q.y < 1 || q.y > 99) continue; const s = score(q); if (s > bs) { bs = s; best = q; } }
    if (prev && best !== prev) { const sp = score(prev); if (bs < sp + 0.5) { best = prev; bs = sp; } }   // keep his choice unless clearly better
    b.dec = { att, dx: (best.x - anchor.x) * MX, dy: (best.y - anchor.y) * MY };
    out[i] = { ...o, x: best.x, y: best.y };
    // a man marking keeps pace with his man: he runs when his man runs (picking the pace by distance alone left him
    // jogging a few metres behind a sprinting forward)
    const f0 = !att && assign[i];
    if (f0 && metres(best, f0) < 4.5) {
      const man = W.bodies[1 - side][f0.j], sp = man ? Math.hypot((man.vx || 0) * MX, (man.vy || 0) * MY) : 0, gap = metres(b, best);
      out[i].mark = true;
      if (sp > 6.5 || gap > 12) out[i].mode = 'sprint'; else if (sp > 3.5 || gap > 4) out[i].mode = 'run';
    }
  });
}

// a slow personal clock (−1 … 1) for one player: each man picks his own moments, no two move in step
const rhythm = (W, side, i, period) => Math.sin(((W.time || 0) * 2 * Math.PI) / period + ((side * 11 + i) * 2.399) % (2 * Math.PI));
// depth in a side's frame (0 own goal … 100 opponent goal)
const depth = (side, p) => (side === 0 ? p.y : 100 - p.y);
/** the attacking side's offside line in its own frame: second-last opponent (keeper included) or the ball if further on */
function offsideLine(W, att, ballV) {
  const vs = W.bodies[1 - att].map((o) => (o ? depth(att, o) : null)).filter((v) => v != null).sort((x, y) => y - x);
  return Math.max(vs[1] ?? 100, ballV);
}

// ── without the ball ──
function defend(W, P, side, out, ball) {
  // a pass to an opponent: the defence reads where it is going (the line, the press and the marker go there)
  if (W.ball.state === 'flight' && P.receiver && P.receiver.side !== side && P.receiver.at) ball = { x: P.receiver.at.x, y: P.receiver.at.y };
  const T = W.tactic[side] || {}, b = toRel(side, ball), L = W.lineup[side], B = W.base[side], bodies = W.bodies[side];
  const lineBase = T.line === 'low' ? 18 : T.line === 'high' ? 36 : 27;
  // the back line follows the depth of the ball but stays goal-side of it; crosses from the flank drop it to the six-yard box
  let lineV = clamp(lineBase + (b.v - 50) * 0.34, 6.5, Math.max(6.5, b.v - 4.5));
  const wideDanger = (b.u < 20 || b.u > 80) && b.v < 30;
  if (wideDanger) lineV = Math.min(lineV, 9);
  const midV = lineV + (T.press === 'high' ? 14 : 12.5), fwdV = lineV + (T.press === 'low' ? 21 : T.press === 'high' ? 33 : 27);
  const shift = T.closed === 'centre' ? 0.34 : T.closed === 'wings' ? 0.58 : 0.46;
  const width = T.closed === 'centre' ? 0.6 : 0.76;
  const cu = 50 + (b.u - 50) * shift;
  L.forEach((pl, i) => {
    if (!bodies[i]) return;
    const m = pl.mevki, base = B[i].def;
    if (m === 'GK') { out[i] = keeper(side, ball, T); return; }
    const v = DEF.has(m) ? lineV : m === 'DM' ? lineV + 6.5 : base.v > 52 || m === 'ST' ? fwdV : midV;
    let u = cu + (base.u - 50) * (DEF.has(m) ? width + 0.06 : width);
    if (FULL.has(m) && Math.sign(base.u - 50) === Math.sign(b.u - 50) && Math.abs(b.u - 50) > 25) u = lerp(u, b.u, 0.35); // full-back steps out to the winger
    else if (Math.sign(base.u - 50) !== Math.sign(b.u - 50) && Math.abs(b.u - 50) > 22) u = lerp(u, 50, DEF.has(m) ? 0.3 : 0.2); // Patch 4: weak side tucks in (the far full-back / winger cover the centre, not the touchline)
    out[i] = { ...fromRel(side, u, v) };
  });
  // pressure, cover and press triggers
  const nPress = T.press === 'high' ? 3 : T.press === 'low' ? 1 : 2;
  const range = T.press === 'high' ? 30 : T.press === 'low' ? 13 : 20;   // metres from the ball
  const cand = L.map((pl, i) => ({ i, d: bodies[i] && pl.mevki !== 'GK' ? metres(bodies[i], ball) : 1e9 })).sort((x, y) => x.d - y.d);
  const ownHalf = b.v < 50;
  const goal = fromRel(side, 50, 0);
  const toGoal = norm({ x: (goal.x - ball.x) * MX, y: (goal.y - ball.y) * MY });
  if (P.presser && P.presser[0] === side) cand.unshift({ i: P.presser[1], d: 0, forced: true });
  const engaged = new Set();
  if (P.poss !== null && P.poss !== side && !P.dead) {
    const first = cand[0];
    if (first && (first.d < range || ownHalf || first.forced)) {
      // a man running with the ball is met where he will be, not chased from behind: aim ahead of him (lead time from
      // how far away the defender is), goal-side and a little inside so he is shown towards the touchline
      const o = W.ball.owner, ob = o && W.bodies[o[0]]?.[o[1]];
      const lead = (d) => (ob ? clamp(d / 7, 0, 1.1) : 0);
      const ahead = (d) => ({ x: ball.x + (ob ? ob.vx * lead(d) : 0), y: ball.y + (ob ? ob.vy * lead(d) : 0) });
      const inside = (50 - toRel(side, ball).u) > 0 ? 1 : -1;
      const a1 = ahead(first.d);
      const p = { x: a1.x + (toGoal.x * 1.5 + (side === 0 ? inside : -inside) * 0.6) / MX, y: a1.y + (toGoal.y * 1.5) / MY };
      out[first.i] = { ...p, mode: first.d > 6 || (ob && speedOf(ob) > 5) ? 'sprint' : 'run' }; engaged.add(first.i);   // closes down fast, then jockeys
      const second = cand.find((c) => !engaged.has(c.i));
      if (second && (nPress >= 2 || ob && speedOf(ob) > 4) && second.d < range + 12) {   // cover: behind the presser, on the line to goal (always when he is running at them)
        const a2 = ahead(second.d);
        out[second.i] = { x: a2.x + (toGoal.x * 6) / MX, y: a2.y + (toGoal.y * 6) / MY, mode: ob && speedOf(ob) > 6 ? 'sprint' : 'run' }; engaged.add(second.i);
      }
      if (nPress >= 3 && b.v > 40) {                          // high press: a third player jumps the nearest passing option
        const opp = W.bodies[1 - side];
        const holder = P.holder && P.holder[0] !== side ? opp[P.holder[1]] : null;
        const option = opp.map((o, j) => ({ o, j, d: o && (!holder || o !== holder) ? metres(o, ball) : 1e9 })).filter((x) => W.lineup[1 - side][x.j].mevki !== 'GK').sort((x, y) => x.d - y.d)[0];
        const third = option && cand.filter((c) => !engaged.has(c.i)).sort((x, y) => metres(bodies[x.i], option.o) - metres(bodies[y.i], option.o))[0];
        if (third && option.d < 25) { out[third.i] = { x: option.o.x + (toGoal.x * 1.2) / MX, y: option.o.y + (toGoal.y * 1.2) / MY, mode: metres(bodies[third.i], option.o) > 10 ? 'sprint' : 'run' }; engaged.add(third.i); }
      }
    }
  }
  // every man without a job in the press has his own opponent: the zone tells him where to stand, the attacker in it
  // tells him how. Defenders and the holding midfielder pick up the attacker nearest their spot goal-side and a step
  // inside (tighter the nearer our goal); midfielders stand in the line between their man and the ball (cover shadow),
  // so a pass to him has to go through them. Back line first, so the most dangerous runners are taken by defenders.
  if (b.v < 72) {
    const opp = W.bodies[1 - side], taken = new Set();
    const holderJ = P.holder && P.holder[0] !== side ? P.holder[1] : -1;
    const order = L.map((pl, i) => i).filter((i) => !engaged.has(i) && out[i] && L[i].mevki !== 'GK')
      .sort((x, y) => (DEF.has(L[x].mevki) ? 0 : L[x].mevki === 'DM' ? 1 : 2) - (DEF.has(L[y].mevki) ? 0 : L[y].mevki === 'DM' ? 1 : 2));
    for (const i of order) {
      const m = L[i].mevki, back = DEF.has(m) || m === 'DM';
      if (!back && b.v > 62) continue;                     // forwards and midfielders far up the pitch stay in the block
      const reach = back ? (b.v < 40 ? 13 : 10) : 8;
      let best = -1, bd = reach;
      opp.forEach((o, j) => { if (!o || taken.has(j) || j === holderJ || W.lineup[1 - side][j].mevki === 'GK') return; const d = metres(o, out[i]); if (d < bd) { bd = d; best = j; } });
      if (best < 0) continue;
      taken.add(best);
      const o = opp[best];
      let man, w;
      if (back) {
        const g = norm({ x: (goal.x - o.x) * MX, y: (goal.y - o.y) * MY });
        const tight = b.v < 40 ? 1.4 : 2.6;                 // close in the last third, a yard off further out
        man = { x: o.x + (g.x * tight) / MX, y: o.y + (g.y * tight) / MY };
        w = b.v < 40 ? 0.75 : b.v < 55 ? 0.55 : 0.35;
      } else {
        const t = norm({ x: (ball.x - o.x) * MX, y: (ball.y - o.y) * MY });
        man = { x: o.x + (t.x * 2.4) / MX, y: o.y + (t.y * 2.4) / MY };
        w = 0.42;
      }
      out[i] = { x: lerp(out[i].x, man.x, w), y: lerp(out[i].y, man.y, w) };
    }
  }
}

function keeper(side, ball, T) {
  const b = toRel(side, ball);
  const depth = clamp(1.6 + (b.v / 100) * (T.line === 'high' ? 16 : 10), 1.6, T.line === 'high' ? 17 : 11);
  // on the line between the ball and the centre of the goal
  const k = depth / Math.max(depth, b.v);
  const u = 50 + (b.u - 50) * Math.min(0.55, k * 1.2);
  return { ...fromRel(side, clamp(u, 50 - GOAL_HALF - 2, 50 + GOAL_HALF + 2), depth), mode: b.v < 25 ? 'run' : 'jog' };
}

// ── with the ball ──
function attack(W, P, side, out, ball) {
  const T = W.tactic[side] || {}, b = toRel(side, ball), L = W.lineup[side], B = W.base[side], bodies = W.bodies[side];
  const phase = b.v < 36 ? 'build' : b.v < 66 ? 'mid' : 'final';
  // the opponent's offside line, measured from their players (in our frame): nobody waits beyond it
  const lastLine = offsideLine(W, side, b.v);
  const dir = T.direction || 'balanced';
  const ballSide = b.u < 50 ? -1 : 1;
  const flank = (u) => (u < 50 ? -1 : 1);
  const usesFlank = (u) => dir === 'wings' || (dir === 'left' && u < 50) || (dir === 'right' && u >= 50);
  const nST = L.filter((pl) => pl.mevki === 'ST').length;
  let stSeen = 0;
  L.forEach((pl, i) => {
    if (!bodies[i]) return;
    const m = pl.mevki, base = B[i].poss;
    let u = base.u, v = base.v;
    if (m === 'GK') { const d = clamp(3 + b.v * 0.12, 3, T.line === 'high' ? 19 : 13); out[i] = { ...fromRel(side, 50 + (b.u - 50) * 0.08, d), mode: 'jog' }; return; }
    if (m === 'CB') {
      u = phase === 'build' ? 50 + (base.u - 50) * 1.75 : 50 + (base.u - 50) * 1.15 + (b.u - 50) * 0.18;
      v = clamp(b.v - (phase === 'build' ? 13 : 25), 9, T.line === 'high' ? 58 : T.line === 'low' ? 42 : 50);
    } else if (FULL.has(m)) {
      const onBall = flank(base.u) === ballSide;
      const wb = m === 'LWB' || m === 'RWB' ? 4 : 0;
      u = flank(base.u) < 0 ? (phase === 'build' ? 11 : 7) : (phase === 'build' ? 89 : 93);
      if (phase === 'build') v = b.v - 2 + wb;
      else if (phase === 'mid') v = onBall ? b.v + (usesFlank(base.u) ? 7 : 0) + wb : b.v - 9 + wb;
      else v = onBall && usesFlank(base.u) ? Math.min(90, b.v + 3 + wb) : onBall ? b.v - 7 + wb : Math.max(45, b.v - 20 + wb); // overlap on the "wings" plan
      if (dir === 'centre') u = lerp(u, 50, 0.18);
    } else if (m === 'DM') {
      u = 50 + (b.u - 50) * 0.32; v = clamp(b.v - 11, 17, 64);
    } else if (m === 'CM') {
      u = 50 + (base.u - 50) * 0.9 + (b.u - 50) * 0.32; v = clamp(b.v + (base.v - 50) * 0.45 - 1, 22, 78);
      // in the final third a central midfielder picks his moment to arrive late at the edge of the box
      if (phase === 'final' && rhythm(W, side, i, 7.5) > 0.35) { u = lerp(u, 50 + (base.u - 50) * 0.5, 0.6); v = Math.min(lastLine - 1.5, 83); }
    } else if (m === 'AM') {
      // between the lines: drifts across to the side of the ball, sometimes drops to collect
      u = 50 + (b.u - 50) * 0.3 + rhythm(W, side, i, 9) * 6; v = clamp(lastLine - (rhythm(W, side, i, 6) > 0.5 ? 14 : 9), 42, 86);
    } else if (WIDE.has(m)) {
      const narrow = dir === 'centre' || (dir === 'left' && base.u >= 50) || (dir === 'right' && base.u < 50);
      u = flank(base.u) < 0 ? (narrow ? 24 : 6) : (narrow ? 76 : 94);
      v = clamp(b.v + 9, 38, lastLine - 1);
      if (phase === 'final' && flank(base.u) !== ballSide) { u = flank(base.u) < 0 ? 38 : 62; v = Math.max(v, 84); } // far-side winger attacks the back post
    } else if (m === 'ST') {
      // a striker on his own clock: he either stretches the line (on the shoulder of the last defender, drifting into
      // the channel between centre-back and full-back) or comes short to show for the ball. A quick one, or a team
      // playing through balls / fast / on the counter, spends longer on the shoulder; he never waits offside — the run
      // in behind is made when the ball is played (the director sends him then).
      const spread = nST > 1 ? (stSeen++ === 0 ? -8 : 8) : 0;
      const runner = bodies[i].top > 8.2 || T.finishing === 'through' || T.tempo === 'fast' || P.counter;
      const r = rhythm(W, side, i, runner ? 6.5 : 5.5);
      const show = phase !== 'build' && r < (runner ? -0.55 : -0.15);
      const channel = (spread || (i % 2 ? 1 : -1)) > 0 ? 1 : -1;
      u = 50 + spread + (b.u - 50) * (show ? 0.42 : 0.22) + (show ? 0 : channel * 5 * Math.max(0, r));
      v = show ? clamp(lastLine - 12, 45, 84) : clamp(lastLine - 1.2, 52, 95);
    }
    out[i] = { ...fromRel(side, u, v) };
  });
  // the box fills for a cross: near post, far post, penalty spot, edge of the box
  if (phase === 'final' && (b.u < 19 || b.u > 81) && b.v > 64) {
    const near = b.u < 50 ? 44 : 56, far = b.u < 50 ? 59 : 41;
    const spots = [[near, 94.5], [far, 92.5], [50, 87.5], [50 + (b.u < 50 ? 9 : -9), 79]];
    const pool = L.map((pl, i) => ({ i, m: pl.mevki })).filter((x) => bodies[x.i] && ['ST', 'AM', 'CM', 'LW', 'RW', 'LM', 'RM'].includes(x.m) && !(P.holder && P.holder[0] === side && P.holder[1] === x.i));
    const order = pool.sort((x, y) => (x.m === 'ST' ? -2 : WIDE.has(x.m) ? -1 : 0) - (y.m === 'ST' ? -2 : WIDE.has(y.m) ? -1 : 0));
    spots.forEach(([u, v], n) => { const x = order[n]; if (x) out[x.i] = { ...fromRel(side, u, v), mode: 'run' }; });
  }
  // two support angles around the ball: one safe (behind and to the side), one forward diagonal
  const holderIdx = P.holder && P.holder[0] === side ? P.holder[1] : -1;
  if (!P.dead) {
    const pool = L.map((pl, i) => ({ i, m: pl.mevki, d: bodies[i] && i !== holderIdx ? metres(bodies[i], ball) : 1e9 }))
      .filter((x) => x.m !== 'GK' && x.m !== 'ST' && !(x.m === 'CB' && phase !== 'build') && (!P.receiver || P.receiver.side !== side || P.receiver.i !== x.i))
      .sort((x, y) => x.d - y.d).slice(0, 2);
    const lat = b.u < 50 ? 1 : -1;  // support from the inside
    const angles = [[lat * 9, -6], [lat * -7, 11]];
    pool.forEach((x, n) => {
      if (x.d > 32) return;
      const p = fromRel(side, b.u + angles[n][0] / MX, b.v + angles[n][1] / MY);
      out[x.i] = { x: lerp(out[x.i].x, p.x, 0.75), y: lerp(out[x.i].y, p.y, 0.75), mode: 'run' };
    });
  }
  // the man on the ball and the man the ball is going to
  // the man on the ball keeps it moving at a jog (a carry or a drive at goal is the director's, at pace)
  if (holderIdx >= 0 && bodies[holderIdx]) out[holderIdx] = { x: ball.x, y: ball.y, mode: 'jog', free: true };
  // the receiver goes to meet the ball at the pace it takes to be there when it arrives (not a sprint to every pass)
  if (P.receiver && P.receiver.side === side && bodies[P.receiver.i]) {
    const rb = bodies[P.receiver.i], d = metres(rb, P.receiver.at), left = P.receiver.eta != null ? Math.max(0.25, P.receiver.eta - (W.time || 0)) : 0.4, need = d / left;
    out[P.receiver.i] = { ...P.receiver.at, mode: need > 5 || d > 16 ? 'sprint' : need > 3 ? 'run' : 'jog', free: true };
  }
  if (P.runner && P.runner[0] === side && P.runner.at && bodies[P.runner[1]]) out[P.runner[1]] = { ...P.runner.at, mode: 'sprint' };
}

// ── set pieces (corner, free kick, goal kick, kick-off, penalty, throw) ──
function setPiece(W, P, side, out, ball) {
  const s = P.set, L = W.lineup[side], bodies = W.bodies[side], B = W.base[side];
  const att = s.side === side;
  const T = W.tactic[side] || {};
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
    } else if (s.kind === 'fk_box') {
      p = boxFreeKick(W, side, i, att, m, base, s);
    } else if (s.kind === 'corner') {
      const goalV = att ? 100 : 0;
      if (m === 'GK') p = att ? fromRel(side, 50, 40) : fromRel(side, 50, 1.5);
      else if (att) {
        const n = i % 6;
        const spots = [[44, 93], [53, 94], [58, 91], [47, 88], [50, 82], [61, 85]];
        p = (DEF.has(m) && !FULL.has(m)) || m === 'ST' || m === 'AM' || m === 'CM' ? fromRel(side, spots[n][0], spots[n][1]) : fromRel(side, base.u, clamp(base.v, 40, 62));
      } else {
        const n = i % 7;
        const zone = [[44, 4], [50, 4.5], [56, 4], [47, 9], [53, 9], [45, 13], [55, 13]];
        p = DEF.has(m) || MID.has(m) || m === 'ST' ? fromRel(side, zone[n][0], zone[n][1]) : fromRel(side, base.u, 30);
      }
      void goalV;
    } else if (s.kind === 'penalty') {
      if (m === 'GK') p = att ? fromRel(side, 50, 40) : fromRel(side, 50, 0.8);
      else { const n = i % 8; p = fromRel(side, 34 + n * 4.5, att ? 79 : 21); if (!att) p = fromRel(side, 34 + n * 4.5, 19.5); else p = fromRel(side, 34 + n * 4.5, 80); }
    } else if (s.kind === 'fk_wall') {
      // defending wall 9.15 m from the ball on the line to goal; attackers on the edge of the box
      if (att) p = m === 'GK' ? fromRel(side, 50, 30) : fromRel(side, base.u, clamp(base.v + 10, 45, 84));
      else if (m === 'GK') p = fromRel(side, 50, 1.2);
      else {
        const goal = fromRel(side, 50, 0);
        const g = norm({ x: (goal.x - s.at.x) * MX, y: (goal.y - s.at.y) * MY });
        const w = { x: s.at.x + (g.x * 9.15) / MX, y: s.at.y + (g.y * 9.15) / MY };
        const n = i % 4, perp = { x: -g.y, y: g.x };
        p = DEF.has(m) && n < 4 && i % 3 === 0 ? { x: w.x + (perp.x * (n - 1.5) * 0.7) / MX, y: w.y + (perp.y * (n - 1.5) * 0.7) / MY } : fromRel(side, base.u, clamp(base.v, 8, 30));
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
  void T;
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
    const flag = c.flag;
    bodies.forEach((b, i) => {
      if (!b) return;
      if (i === c.i) out[i] = { ...flag, mode: 'sprint', free: true };
      else if (W.lineup[side][i].mevki === 'GK') out[i] = { x: b.x, y: b.y, mode: 'walk' };
      else { const a = (i / 11) * Math.PI * 2; out[i] = { x: scorer.x + Math.cos(a) * 2.6, y: scorer.y + Math.sin(a) * 1.8, mode: metres(b, scorer) > 12 ? 'sprint' : 'run', free: true }; }
    });
  } else {
    bodies.forEach((b, i) => { if (b) { const r = W.base[side][i].def; out[i] = { ...fromRel(side, r.u, Math.min(r.v, 45)), mode: 'walk' }; } });
  }
}

// keep team-mates from standing on top of each other (≈ 4 m apart, 2 m for opponents is handled by physics)
function spacing(W, side, out, P) {
  const pts = out.map((o, i) => (o && W.bodies[side][i] ? { o, fixed: !!o.free } : null)).filter(Boolean);
  for (let pass = 0; pass < 3; pass++) for (let a = 0; a < pts.length; a++) for (let c = a + 1; c < pts.length; c++) {
    const A = pts[a], C = pts[c];
    const dx = (C.o.x - A.o.x) * MX, dy = (C.o.y - A.o.y) * MY, d = Math.hypot(dx, dy) || 0.01;
    const min = P.set || P.celebrate ? 1.6 : 4;
    if (d >= min) continue;
    const push = (min - d) / 2, nx = dx / d, ny = dy / d;
    if (!A.fixed) { A.o.x -= (nx * push * (C.fixed ? 2 : 1)) / MX; A.o.y -= (ny * push * (C.fixed ? 2 : 1)) / MY; }
    if (!C.fixed) { C.o.x += (nx * push * (A.fixed ? 2 : 1)) / MX; C.o.y += (ny * push * (A.fixed ? 2 : 1)) / MY; }
  }
}

/**
 * Line discipline on the final targets (after the director has mixed in the engine's own positions), for everybody
 * without a job in the action (`busy`: "side:i" keys of the holder, receiver, runner, presser …):
 *   • attackers never wait in an offside position — beyond the second-last opponent and the ball they come back level;
 *     a run in behind is the director's (the receiver of a through ball is busy, so he goes)
 *   • the back line stays goal-side of the deepest attacker: when a forward goes deeper, the line drops with him
 *     (except while it springs the offside trap)
 */
export function discipline(W, P, busy) {
  if (P.set || P.celebrate || P.poss == null || P.dead) return;
  const att = P.poss, def = 1 - att;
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
  // defenders: goal-side of the deepest attacker
  if (!(P.trap && P.trap.side === def)) {
    let deepest = 101;
    W.bodies[att].forEach((o, j) => { if (o && W.lineup[att][j].mevki !== 'GK') deepest = Math.min(deepest, depth(def, o)); });
    const cap = Math.max(3, deepest - 1.4 / MY);
    W.bodies[def].forEach((b, i) => {
      if (!free(def, i) || !DEF.has(W.lineup[def][i].mevki)) return;
      const t = toRel(def, { x: b.tx, y: b.ty });
      if (t.v <= cap) return;
      const p = fromRel(def, t.u, cap); b.tx = p.x; b.ty = p.y;
      if (depth(def, b) > deepest && b.mode !== 'sprint') { b.mode = 'run'; b.paceT = W.time || 0; }
    });
  }
}

const norm = (v) => { const d = Math.hypot(v.x, v.y) || 1; return { x: v.x / d, y: v.y / d }; };
export { BOX, individual as decideIndividually };
