// Draft XI engine 0.6 — the cross as one opposed contest (dual-agent), from the crosser's first touch to the second ball.
//
// Before 0.6 a cross was two detached rolls: "accurate?" against a fixed bar, then a header duel at one of three fixed
// spots that did not know how good the delivery was. The keeper never came for a ball, no defender read the flight and
// a headed clearance went the same distance whoever headed it. Here every phase is driven by the people involved:
//
//   1. pressure   the nearest defender closing the crosser down (distance, his tackling / marking / pace against the
//                 crosser's technique) plus the defending side's closed-area plan → pressure 0…1000, and the block
//   2. delivery   the crosser picks the zone where his side has the aerial edge (vision sharpens the choice) and strikes
//                 it: execution_quality q 0…1000 (crossing − pressure ± contact), error_radius, aim / landing point,
//                 whipped or floated, horizontal speed, apex, spin and the time of flight (eta)
//   3. flight     defenders standing on the line of a low, whipped ball can cut it out if it passes within their jump
//                 reach (height + heading); a floated ball goes over them but hangs longer
//   4. keeper     a ball dropping near goal that the keeper can reach in its flight time is claimed / punched against the
//                 delivery and the traffic around it (aerial command, positioning, height); a keeper who comes and misses
//                 leaves the goal open
//   5. box        only players who can reach the landing point in the flight time contest it: the attacker (heading,
//                 nearness) against the man marking him (heading, strength, anticipation, height) and the numbers there;
//                 the delivery quality helps the attacker and sets the quality of his header
//   6. clearance  distance from the clearer's heading and strength, direction and corner chance from how clean the win was
//
// The resolver is pure: integer maths and the match's own seeded RNG, in a fixed draw order, so both phones of an online
// match get the same result. It returns a plan; match.mjs logs the events (with the delivery's numbers, which the 2D
// director then flies exactly) and moves the match on.
import { prob, weightedC as weighted } from './core.mjs?v=2';
import { PITCH_W, PITCH_L } from './formations.mjs';

// 0.7: cut, claim and aerial bars re-centred for contests decided on values pulled halfway to 72 (core.mjs weightedC) and
// the better deliveries (baseDiff 120): keepers took 2.5 % of crosses (0.6: 15 %), defenders cut out 28 % (16 %) and the
// first contact was a team-mate's 12 % of the time (18 %)
/** balance coefficients of the cross duel (versioned with the engine; the balance Worker only reads / proposes them) */
export const CROSS_BALANCE = Object.freeze({
  blockB: -1386,        // = bForBase(2500): a defender within 2 m gets a body in front of the cross (unchanged from 0.5)
  baseDiff: 120,        // crossing a moving ball on the run is hard: q starts this far below the crosser's rating (0.7: 250 → 120, the crosser's rating is pulled towards 72 now)
  pressureK: 35,        // % of pressure taken off the execution quality
  setPieceQ: 60,        // a dead ball is struck unhurried
  noise: 80,            // ± contact noise on q
  errBase: 30, errK: 180,  // error radius at 30 m, dm: (errBase·10 + (1000 − q)·errK/100) / 10 — q 950 → 3.9 m, 750 → 7.5 m, 400 → 13.8 m
  cutB: 1300,           // milli-logit: reading a whipped ball on its way past (0.7: 400 → 1300, see above)
  claimB: 100,          // keeper claim difficulty (0.7: 1700 → 100, see above)
  comeSix: 6000,        // he comes for a six-yard-box ball he expects to take this often (/10 000)…
  comeOut: 8000,        // …and further out only when he is clearly the master of it
  aerialB: 700,         // attacker header vs his marker (0.7: 2050 → 1450, see above; 0.10: → 700, the 40 m block puts more men around the landing point and a team-mate met only 15 % of crosses)
  freeB: 500,           // a free header (nobody got to him): he still has to meet it cleanly
  qHeader: 30,          // % of (q − 500) added to the attacker in the duel
});

const K_DUEL = 85, K_AIR = 110;
const W_CROSS = { cro: 85, vis: 15 }, W_COMPOSE = { cro: 50, vis: 30, str: 20 }, W_CLOSE = { tac: 40, mar: 30, pac: 30 };
const W_AIR = { hed: 70, str: 30 }, W_AIR_ATK = { hed: 60, str: 25, posn: 15 }, W_READ = { mar: 60, posn: 40 };
const W_CUT = { mar: 50, posn: 30, hed: 20 }, W_CMD = { ghd: 55, gpos: 30, ref: 15 }, W_CLEAR = { hed: 70, str: 30 };
// 16 compass directions, ×1000 (integer: no trigonometry at run time)
const DIR16 = [[1000, 0], [924, 383], [707, 707], [383, 924], [0, 1000], [-383, 924], [-707, 707], [-924, 383], [-1000, 0], [-924, -383], [-707, -707], [-383, -924], [0, -1000], [383, -924], [707, -707], [924, -383]];
const GOAL_X = PITCH_W >> 1;

function isqrt(n) { if (n <= 0) return 0; let x = n, y = (x + 1) >> 1; while (y < x) { x = y; y = (x + Math.trunc(n / x)) >> 1; } return x; }
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const d2 = (a, b) => isqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
/** distance from p to segment a→b, and how far along it the closest point is (0…1000) */
function along(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
  if (!L2) return { d: d2(p, a), u: 0 };
  const u = clamp(Math.trunc((((p.x - a.x) * dx + (p.y - a.y) * dy) * 1000) / L2), 0, 1000);
  return { d: d2(p, { x: a.x + Math.trunc((dx * u) / 1000), y: a.y + Math.trunc((dy * u) / 1000) }), u };
}
/** top running speed, dm/s (same 6.0–9.5 m/s scale as the engine's movement) */
const speedOf = (p) => 60 + Math.trunc((35 * (p.a.pac ?? 60)) / 99);
/** deciseconds a player needs to get to a point (a reaction of 0.4 s first) */
const timeTo = (p, pos, pt) => 4 + Math.trunc((d2(pos, pt) * 10) / speedOf(p));
/** how high he can head the ball, dm: standing reach (1.25 × height) plus a jump from heading / strength */
const jumpReach = (p) => Math.trunc(((p.player.height || 180) * 125) / 1000) + 3 + Math.trunc(((p.a.hed ?? 50) + (p.a.str ?? 50)) / 50);
/** ball height (dm) at fraction u (0…1000) of a flight with the given apex */
const heightAt = (apex, u) => Math.trunc((4 * apex * u * (1000 - u)) / 1000000);

/**
 * Resolve a cross from the first touch to the end of the first contact.
 * @param {object} c
 *   rng            the match RNG (makeRng)
 *   kind           'open' | 'corner' | 'fk'
 *   crosser        engine player { a, cur, player:{ foot, height } }
 *   weakFootPen    ×10 penalty the match already drew for his weaker foot
 *   attackTactic   tactic of the crossing side; defenseTactic: of the defending side
 *   defPts         closed-area tactic points of the defence for this contest (match.mjs defPoints(…,'cross'))
 *   attackers      outfield team-mates (crosser excluded); defenders: outfield opponents; gk: the defending keeper
 *   rel            (abs point) → point relative to the attacking side (attacks towards y = PITCH_L)
 * @returns {object} plan (all points relative to the attacking side, dm; times in deciseconds)
 */
export function resolveCrossDuel(c) {
  const { rng, kind, crosser, attackTactic: AT = {}, defenseTactic: DT = {}, attackers, defenders, gk, rel } = c;
  const B = CROSS_BALANCE, setPiece = kind !== 'open';
  const pos = (p) => rel(p.cur);
  const C = pos(crosser);
  const plan = { kind, pressure: 0, presser: null, verdict: null };

  // ── 1. pressure on the crosser (and the block) ──
  let presser = null, bd = 1e9;
  for (const d of defenders) { const x = d2(pos(d), C); if (x < bd) { bd = x; presser = d; } }
  if (!setPiece && presser) {
    const closeness = clamp(Math.trunc(((60 - bd) * 1000) / 60), 0, 1000);   // 0 from 6 m away, 1000 on top of him
    const duelEdge = clamp(500 + weighted(presser.a, W_CLOSE) - weighted(crosser.a, W_COMPOSE), 150, 900);
    plan.pressure = clamp(Math.trunc((closeness * duelEdge) / 1000) + (c.defPts || 0) * 12 + (DT.press === 'high' ? 60 : DT.press === 'low' ? -40 : 0), 0, 1000);
    plan.presser = presser;
    if (bd < 20) {
      const pBl = prob(weighted(presser.a, { mar: 60, pac: 40 }), weighted(crosser.a, W_CROSS), K_DUEL, B.blockB);
      if (rng.roll() < pBl) { plan.verdict = 'block'; plan.blocker = presser; return plan; }
    }
  }

  // ── 2. delivery: zone, execution quality, error, landing, flight ──
  const nearSide = C.x < GOAL_X;
  const ZONES = setPiece
    ? [['near', { x: 280, y: 990 }], ['spot', { x: 340, y: 940 }], ['far', { x: 410, y: 975 }]]
    : [['near', { x: nearSide ? 290 : 390, y: 990 }], ['spot', { x: 340, y: 935 }], ['far', { x: nearSide ? 400 : 280, y: 975 }]];
  // who is around each zone: a cross-finishing plan commits an extra runner (men arriving from 65 m, not 70 m)
  const boxLine = AT.finishing === 'cross' ? 650 : 700;
  const inPlay = attackers.filter((p) => setPiece || pos(p).y > boxLine);
  const edge = (z) => {
    let a = 0, d = 0;
    for (const p of inPlay) a = Math.max(a, weighted(p.a, W_AIR_ATK) - Math.trunc(d2(pos(p), z) / 4));
    for (const p of defenders) d = Math.max(d, weighted(p.a, W_AIR) + Math.trunc(weighted(p.a, W_READ) / 10) - Math.trunc(d2(pos(p), z) / 4));
    return a - d;
  };
  const vis = crosser.a.vis ?? 50;
  const zw = ZONES.map(([, z]) => Math.max(10, 100 + Math.trunc((edge(z) * vis) / 150)));
  let zi = rng.int(zw.reduce((s, w) => s + w, 0));
  let pick = 0; for (; pick < zw.length - 1; pick++) { zi -= zw[pick]; if (zi < 0) break; }
  const [zone, aim] = ZONES[pick];
  const S = weighted(crosser.a, W_CROSS) - (c.weakFootPen || 0);
  const q = clamp(S - B.baseDiff - Math.trunc((plan.pressure * B.pressureK) / 100) + (setPiece ? B.setPieceQ : 0) + rng.int(2 * B.noise + 1) - B.noise, 0, 1000);
  const D0 = Math.max(100, d2(C, aim));
  const err = Math.trunc(((B.errBase * 10 + Math.trunc(((1000 - q) * B.errK) / 100)) * clamp(D0, 150, 450)) / 3000);
  const [ux, uy] = DIR16[rng.int(16)], rr = Math.trunc((err * rng.int(1001)) / 1000);
  // under pressure the miss is short (he cannot get under it), not just anywhere
  const shortBias = Math.trunc((plan.pressure * err) / 2000);
  const land = {
    x: aim.x + Math.trunc((ux * rr) / 1000) + Math.trunc(((C.x - aim.x) * shortBias) / D0),
    y: aim.y + Math.trunc((uy * rr) / 1000) + Math.trunc(((C.y - aim.y) * shortBias) / D0),
  };
  const D = Math.max(60, d2(C, land));
  const whip = q >= 500 && zone !== 'far';
  const vh = (whip ? 230 : 165) + Math.trunc((q - 500) / 25);                 // horizontal speed, dm/s
  const eta = clamp(Math.trunc((D * 10) / vh), 6, 30);                        // deciseconds in the air
  const apex = Math.min(Math.trunc(D / 4), whip ? 22 + Math.trunc((1000 - q) / 60) : 45 + Math.trunc((1000 - q) / 40));
  // inswinger (+) when he crosses with the foot of the far side, outswinger (−) otherwise; a better contact bends more
  const foot = crosser.player.foot === 'L' ? -1 : 1, inswing = (nearSide ? foot : -foot) > 0;
  const spin = (inswing ? 1 : -1) * (30 + Math.trunc(q / 25));
  Object.assign(plan, { zone, aim, q, err, land, D, style: whip ? 'whip' : 'float', vh, eta, apex, spin, from: C });

  // where it ends up
  if (land.y >= PITCH_L - 2 || land.x < 5 || land.x > PITCH_W - 5) { plan.verdict = 'out'; return plan; }
  const firstDef = () => defenders.reduce((best, p) => (d2(pos(p), land) < d2(pos(best), land) ? p : best), defenders[0]);
  if (land.y < 840 || D < 110) { plan.verdict = 'short'; plan.clearer = firstDef(); plan.clear = clearance(c, plan, plan.clearer, land, true); return plan; }

  // ── 3. flight: a defender on its line can cut out a ball that passes within his jump reach ──
  if (!setPiece) {
    const lane = defenders.map((p) => ({ p, ...along(pos(p), C, land) }))
      .filter((o) => o.u >= 150 && o.u <= 800 && o.d <= 25 + Math.min(30, Math.trunc((speedOf(o.p) * Math.trunc((eta * o.u) / 1000)) / 10)))
      .filter((o) => heightAt(apex, o.u) <= jumpReach(o.p))
      .sort((a, b) => a.u - b.u);
    if (lane.length) {
      const o = lane[0];
      const pCut = prob(weighted(o.p.a, W_CUT), q, K_DUEL, B.cutB + o.d * 20);
      if (rng.roll() < pCut) {
        const cutAt = { x: C.x + Math.trunc(((land.x - C.x) * o.u) / 1000), y: C.y + Math.trunc(((land.y - C.y) * o.u) / 1000) };
        Object.assign(plan, { verdict: 'cut', cutter: o.p, cutAt, cutZ: heightAt(apex, o.u), cutEta: Math.trunc((eta * o.u) / 1000) });
        plan.clear = clearance(c, plan, o.p, cutAt, true);
        return plan;
      }
    }
  }

  // who can get to the landing point in the flight time (everyone at a set piece: they are set up in the box)
  const reach = (p, extra = 0) => setPiece || timeTo(p, pos(p), land) <= eta + extra;
  const atkIn = inPlay.filter((p) => reach(p, 4));
  const defIn = defenders.filter((p) => reach(p, 8));
  const near200 = (list) => list.filter((p) => d2(pos(p), land) < 200).length;
  const traffic = atkIn.filter((p) => d2(pos(p), land) < 30).length + defIn.filter((p) => d2(pos(p), land) < 30).length;
  // the attacker who goes for it: heading² × nearness (set pieces bring the tall centre backs up: CB 1.6×)
  const aw = (p) => { const cb = setPiece && p.mevki === 'CB'; const near = cb ? 1000 : Math.max(150, 1000 - Math.trunc((d2(pos(p), land) * 1000) / 400)); return Math.trunc(((p.a.hed * p.a.hed * near) / 1000) * (cb ? 16 : 10) / 10); };
  const ranked = atkIn.map((p) => [p, aw(p)]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  let atk = null;
  if (ranked.length) { let r = rng.int(ranked.reduce((s, x) => s + Math.max(1, x[1]), 0)); for (const [p, w] of ranked) { r -= Math.max(1, w); if (r < 0) { atk = p; break; } } atk ||= ranked[ranked.length - 1][0]; }
  const bestAtkAir = atk ? weighted(atk.a, W_AIR_ATK) : 500;

  // ── 4. the keeper ──
  plan.gkCame = false;
  if (gk) {
    const g = pos(gk);
    const central = Math.abs(land.x - GOAL_X) <= 150;
    const inTime = timeTo(gk, g, land) <= eta + 4;
    const command = weighted(gk.a, W_CMD) + ((gk.player.height || 188) - 188) * 4;
    const opp = Math.trunc((q + bestAtkAir) / 2);
    // he judges it: he comes only for a ball he expects to take — one dropping into his six-yard box at better than
    // even odds, further out only when he is clearly the master of it — so a keeper who comes usually gets there,
    // and one who misjudges it (the roll) leaves his goal open
    const pClaim = prob(command, opp, K_AIR, B.claimB + traffic * 250 + (land.y < 990 ? 700 : 0));
    const sixYard = land.y >= 990 && Math.abs(land.x - GOAL_X) <= 100;
    const comes = inTime && (sixYard ? pClaim >= B.comeSix : central && land.y >= 945 && pClaim >= B.comeOut);
    if (comes) {
      plan.gkCame = true;
      const r = rng.roll();
      plan.gkP = pClaim;
      if (r < pClaim) {
        if (r < Math.trunc((pClaim * 6) / 10) || !atk) { plan.verdict = 'claim'; return plan; }
        plan.verdict = 'punch';
        const pd = 150 + Math.trunc(command / 10), [px, py] = DIR16[[4, 3, 5][rng.int(3)]];
        // a punch under pressure goes behind one time in four
        plan.clear = { to: { x: clamp(land.x + Math.trunc((px * pd) / 1000), 10, PITCH_W - 10), y: clamp(land.y - Math.trunc((py * pd) / 1000), 10, PITCH_L - 10) }, corner: rng.int(4) === 0 };
        return plan;
      }
      // he came and did not get there: whoever wins the header has an open goal in front of him
    }
  }

  // ── 5. the box: attacker against the man marking him ──
  if (!atk) { plan.verdict = 'nobody'; plan.clearer = defIn[0] || firstDef(); plan.clear = clearance(c, plan, plan.clearer, land, true); return plan; }
  const markers = defenders.filter((p) => defIn.includes(p) || d2(pos(p), pos(atk)) <= 40).sort((a, b) => d2(pos(a), pos(atk)) - d2(pos(b), pos(atk)));
  const df = markers[0] || null;
  const qb = Math.trunc(((q - 500) * B.qHeader) / 100);
  let pA;
  if (!df) pA = prob(weighted(atk.a, W_AIR_ATK) + qb, 700, K_AIR, B.freeB);
  else {
    const hDiff = (atk.player.height || 180) - (df.player.height || 180);
    const antic = Math.trunc(((weighted(df.a, W_READ) - weighted(atk.a, { posn: 100 })) * 30) / 100);
    const nd = near200(defIn), na = near200(atkIn);
    pA = prob(weighted(atk.a, W_AIR_ATK) + qb, weighted(df.a, W_AIR) + antic, K_AIR,
      B.aerialB - hDiff * 14 + clamp(nd - na, -3, 5) * 650 - (plan.gkCame ? 500 : 0));
  }
  const r = rng.roll();
  Object.assign(plan, { verdict: df ? 'contest' : 'free', atk, df, pA, won: r < pA, margin: Math.abs(r - pA),
    headQ: Math.trunc((q - 500) / 20) + (r < pA ? Math.trunc((pA - r) / 500) : 0) });
  if (plan.won) {
    // a header won is not always a header at goal: far out, at a tight angle or off a poor ball he can only knock it
    // down or flick it on (the second ball drops in the box) — the better the ball and the closer to goal, the more
    // often it is a real attempt
    const dGoal = d2(land, { x: GOAL_X, y: PITCH_L });
    // (0.7.1: 9500 → 7500, at most 9000: headers were 26 % of all shots and 25 % of the goals, real ~15 %)
    const pShot = clamp(7500 - Math.max(0, dGoal - 70) * 45 - Math.max(0, Math.abs(land.x - GOAL_X) - 90) * 25 + (q - 600) * 5 + (plan.gkCame ? 2000 : 0), 2000, 9000);
    // A free kick travelling straight over the runner's shoulder is a
    // flick-on. Use the transverse component of the delivery for a clean
    // redirection. A ball coming back towards the runner needs no discount.
    let attempt = pShot;
    if (kind === 'fk') {
      const dx = land.x - C.x, dy = land.y - C.y;
      const gx = GOAL_X - land.x, gy = PITCH_L - land.y;
      if (dx * gx + dy * gy > 0) {
        const length = Math.max(1, d2(C, land) * dGoal);
        attempt = Math.trunc(pShot * Math.min(length, Math.abs(dx * gy - dy * gx)) / length);
      }
    }
    plan.headShot = rng.roll() < attempt;
    if (!plan.headShot) {
      const [kx, ky] = DIR16[[4, 3, 5, 12][rng.int(4)]];
      const kd = 50 + rng.int(60);
      plan.knock = { x: clamp(land.x + Math.trunc((kx * kd) / 1000), 10, PITCH_W - 10), y: clamp(land.y - Math.trunc((Math.abs(ky) * kd) / 1000), 700, PITCH_L - 20) };
    }
  }
  if (!plan.won) {
    // a free header he mistimed drops loose; a lost duel is the defender's clearance
    if (!df) { plan.clear = { to: { x: land.x, y: land.y - 30 }, corner: false, loose: true }; return plan; }
    plan.clearer = df;
    plan.clear = clearance(c, plan, df, land, plan.margin > 3000);
  }
  return plan;
}

/** where a headed / hooked clearance goes: the clearer's heading and strength set the distance, a clean win sends it
 *  long and wide (towards the near touchline), a scramble short and central — and sometimes behind for a corner */
function clearance(c, plan, clearer, at, clean) {
  const { rng } = c;
  const power = weighted(clearer.a, W_CLEAR);                   // ×10
  const dist = clamp(120 + Math.trunc((power * 25) / 100) + (clean ? 60 : -80), 90, 420);
  const lat = at.x < GOAL_X ? -1 : 1;
  const [dx, dy] = clean ? DIR16[[3, 2][rng.int(2)]] : DIR16[[5, 4, 3][rng.int(3)]];   // up-field, wide (clean) or central
  const cornerP = at.y > 985 ? (clean ? 5200 : 7000) : at.y > 940 ? (clean ? 3700 : 5700) : 2200;   // 0.10: 4500/6500, 3000/5000, 1800 (fewer duels end in a clearance now; corners stay at 4.6 a team)
  const corner = rng.roll() < cornerP;
  return {
    corner, clean, dist,
    to: { x: clamp(at.x + Math.trunc((lat * Math.abs(dx) * dist) / 1000) * (clean ? 1 : rng.int(2) ? 1 : -1), 10, PITCH_W - 10),
      y: clamp(at.y - Math.trunc((dy * dist) / 1000), 10, PITCH_L - 10) },
  };
}
