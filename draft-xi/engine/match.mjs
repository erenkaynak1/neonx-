// Draft XI v2 engine: headless match simulation (prototype v0).
// Implements the design doc (docs/draft-xi-v2-tasarim.md) at prototype depth:
// atak-atak flow, zone + coordinate pitch, template positioning with speed-limited movement,
// contest maths from the contest table (14.6), tactic point/frequency effects (16.2), offside geometry,
// fouls/cards, set pieces, second balls, deterministic seeded RNG and an event log as the only output.
import { CONTEST_PIVOT, makeRng, prob, bForBase, combineTactics, weightedC as weighted, hash, pickWeighted } from './core.mjs?v=2';
import { FORMATIONS, zonePoint, PITCH_W, PITCH_L, COL_W, ROW_L } from './formations.mjs?v=3';
import { resolveCrossDuel } from './cross-duel.mjs?v=5';

export const ENGINE_VERSION = '0.10.2';   // plan, shape and counter-tactic balance; a block of real width; offsides, second yellows
// 0.9.0 was reverted (#320), its number is not used again. 0.8.0: carrier movement, recycling, set pieces and shot accounting
// 0.7.1: xG of every shot, fewer clean 1v1s, box shots, offside trap, box fouls, set pieces from the flag, fewer header attempts. 0.7: ratings by difficulty, stoppage time, set-piece / discipline rates, own goals, attribute and plan balance, side symmetry, cross duel re-centred
// 0.6: crosses are one opposed contest (cross-duel.mjs); clearances go where the clearer sends them
/** every attribute × (1000 + chemistry × CHEM_BOOST) / 1000 (draft-xi/ui/ortak.mjs KIMYA_BINDE shows the same number) */
export const CHEM_BOOST = 8;
// dm: the most the man on the ball moves between two actions without a carry of his own (his first touch and a step or
// two). 0.7: was 40 m (0.5.2): a striker who took the ball 50 m out ran it unopposed, with no event, to his spot in the box
// and shot from there — a third of all shots; ground covered with the ball is a carry or a take-on now, which defenders contest
const HOLDER_STEP = 60;

// k: milli-logit per attribute point (14.1)
const K = { duel: 85, air: 110, short: 54, long: 43, shot: 72, cross: 43 };   // 0.5: shot 85 → 72: finishing still decides, but less steeply (a modest finisher's chance is not near zero)
// tactic point effects are converted with the duel k
const PT = 85;

// Reference difficulties (milli-logit). "Fixed" opponents are attribute 50/60/70 ×10.
// 0.7: contests are decided on values pulled halfway to 72 (core.mjs weightedC); a typical starter (passes, shots ~80) sits
// lower against a fixed bar now, so passes −400, shots −270 and goals −20 put the rates back where they were tuned
const REF = {
  shortFixed: 500, shortB: bForBase(8800) - 400, // 50 → 88 % (0.5: team pass accuracy ~77 % → ~82 %)
  longFixed: 600, longB: bForBase(4000) - 400, // 60 → 40 % (0.4: direct play was over-rewarded)
  crossFixed: 800, crossB: bForBase(3000),
  shotFixed: 850, shotInB: bForBase(3200) - 270, shotOutB: bForBase(3900) - 270, headB: bForBase(2600) - 270,
  // 0.4: conversion ×0.8 → equal teams, both balanced: ~3 goals a match (user target; open games 5–6, defensive 1–2)
  // 0.5: ×1.1 with the flatter finishing slope (K.shot 72)
  // 0.7: in the box 2880 → 3400 (10 % of such shots scored, real ~14 %), one on one 3450 → 5000 (14 %, real ~35 %), long
  // shots 2500 → 2300 with their accuracy 3000 → 3900 (21 % on target, real ~30 %); direct free kicks 1760 → 1500
  goalB: bForBase(3800) - 20, goalHeadB: bForBase(1800) - 20, goalOneB: bForBase(5000) - 20, goalOutB: bForBase(2550) - 20,   // 0.10: in the box 3400 → 3800, from outside 2300 → 2550 (the narrower block gives fewer chances); headers 2110 → 1800 (there are more of them, cross-duel.mjs aerialB)
  penB: bForBase(7600), interceptB: bForBase(3800), blockB: bForBase(2000), crossBlockB: bForBase(2500),
  fkWallB: bForBase(2200), fkOnB: bForBase(3000), fkGoalB: bForBase(1500),
};

// One 0..9999 draw per kick, including shoot-outs. Keep the original
// finishing duel. Off-frame kicks are not saves. Closer saves spill.
export function resolvePenalty(taker, keeper, roll) {
  const pG = prob(weighted(taker, W.pen), weighted(keeper, W.gkPen), K.duel, REF.penB);
  const off = Math.min(550, 10000 - pG);
  const end = 10000 - off;
  const result = roll < pG ? 'goal' : roll >= end ? (roll < end + off / 3 ? 'post' : 'miss')
    : roll - pG < (end - pG) / 2 ? 'parry' : 'hold';
  return { result, pG };
}

const DEFAULT_TACTIC = { direction: 'balanced', passing: 'mixed', finishing: 'mixed', tempo: 'balanced', onWin: 'settled',
  line: 'mid', press: 'mid', closed: 'balanced', tackling: 'normal', creativity: 'balanced' };

// Attack direction: left (-1) / right (+1) / both wings ('wings') / balanced or centre (0). `onDirSide(T, xFromCentre)`
// tells whether a lateral position lies in the chosen corridor(s).
const CRE_PASS_B = 380, CRE_SAFE_B = 250, CRE_SHAPE_B = 180; // 0.10: shape 350 → 180 (it carried the park-the-bus plan). 0.5: free play's passes 250 → 380 (riskier) // creativity: pass difficulty / defensive shape (milli-logit)
const dirOf = (T) => (T.direction === 'left' ? -1 : T.direction === 'right' ? 1 : T.direction === 'wings' ? 'wings' : T.direction === 'centre' ? 'centre' : 0);
const onDirSide = (dir, dx) => (dir === 'wings' ? dx !== 0 : dir === 'centre' ? false : !!dir && Math.sign(dx) === dir);

const W = {
  carrier: { dri: 60, pac: 30, str: 10 },
  tackler: { tac: 50, mar: 25, pac: 25 },
  control: { ft: 70, str: 20, dri: 10 },
  short: { sp: 80, vis: 20 },
  long: { lp: 75, vis: 25 },
  intercept: { tac: 70, vis: 20, mar: 10 },
  runner: { pac: 60, posn: 40 },
  chaser: { pac: 60, mar: 40 },
  cross: { cro: 85, vis: 15 },
  crossBlock: { mar: 60, pac: 40 },
  air: { hed: 70, str: 30 },
  airAtk: { hed: 60, str: 25, posn: 15 },
  shotIn: { fin: 70, posn: 15, ft: 15 },   // 0.7.1: posn 15 — he has found the yard of space to shoot from (positioning barely moved a result)
  shotOut: { lon: 100 },
  head: { hed: 70, fin: 30 },
  fk: { lon: 70, cro: 30 },
  pen: { fin: 100 },
  gkNear: { ref: 70, gpos: 30 }, gkFar: { gpos: 60, ref: 40 }, gkHead: { ghd: 50, gpos: 30, ref: 20 }, gkOne: { one: 70, ref: 30 },
  gkPen: { one: 60, ref: 40 }, gkRush: { one: 70, gpos: 30 },
  block: { mar: 100 },
  reading: { mar: 60, posn: 40 },
};

// 0.5.1: shot blocks (real football: about a quarter of all shots, ≈35 % of those from outside the box, ≈20 % inside it)
const BLOCK_OUT = 4200, BLOCK_IN = 2700;
// … and the shots that get through are the cleaner ones: accuracy eased so the goal level stays where 0.5 tuned it
const BLOCK_COMP = 550;

// floor(√n). Math.sqrt may differ in the last bit between browsers, so the result is corrected to the exact integer floor:
// the same number as the old Newton loop on every phone, without its ~12 divisions (it was a third of a match's time)
function isqrt(n) { if (n <= 0) return 0; let x = Math.floor(Math.sqrt(n)); while (x * x > n) x--; while ((x + 1) * (x + 1) <= n) x++; return x; }
/** squared distance: `dist(a, b) < r` is exactly `dist2(a, b) < r * r` */
const dist2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
const dist = (a, b) => isqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** distance from point p to segment a→b (decimetres), and its square */
function segDist2(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y; const L2 = dx * dx + dy * dy;
  if (!L2) return dist2(p, a);
  let t = Math.trunc((((p.x - a.x) * dx + (p.y - a.y) * dy) * 1000) / L2); t = clamp(t, 0, 1000);
  const ex = p.x - (a.x + Math.trunc((dx * t) / 1000)), ey = p.y - (a.y + Math.trunc((dy * t) / 1000));
  return ex * ex + ey * ey;
}
const segDist = (p, a, b) => isqrt(segDist2(p, a, b));

/** Chemistry (design doc 7): nearest 4 by template position, best 3 links, cap 10. */
function chemistry(team) {
  const out = team.players.map(() => 0);
  team.players.forEach((p, i) => {
    const near = team.players.map((q, j) => ({ j, d: j === i ? 1e9 : dist(p.homeDef, q.homeDef) })).sort((a, b) => a.d - b.d).slice(0, 4);
    const links = near.map(({ j }) => {
      const a = p.player, b = team.players[j].player;
      let s = 0;
      if (a.nation === b.nation) s += 3;
      if (a.club === b.club) s += 3;
      if (a.league === b.league) s += 2;
      const af = a.former || [], bf = b.former || [];
      if (af.some(c => bf.includes(c)) || af.includes(b.club) || bf.includes(a.club)) s += 2;
      return Math.min(10, s);
    }).sort((x, y) => y - x).slice(0, 3);
    out[i] = Math.min(10, links.reduce((s, v) => s + v, 0));
  });
  return out;
}

function buildTeam(side, squad, tactic) {
  const tpl = FORMATIONS[squad.formation];
  if (!tpl) throw new Error('unknown formation ' + squad.formation);
  const players = tpl.map(([slot, label, mevki, zPoss, zDef]) => {
    const player = squad.players[slot];
    if (!player) throw new Error(`slot ${slot} empty in ${squad.name}`);
    return { slot, label, mevki, player, homePoss: zonePoint(zPoss), homeDef: zonePoint(zDef), cur: null, off: false, yellow: 0 };
  });
  const team = { side, name: squad.name, formation: squad.formation, tactic: { ...DEFAULT_TACTIC, ...(tactic || {}) }, players };
  const chem = chemistry(team);
  players.forEach((p, i) => {
    p.chem = chem[i];
    const boost = 1000 + chem[i] * CHEM_BOOST; // +0.8 % per chemistry point
    p.a = {}; for (const [k, v] of Object.entries(p.player.attrs)) p.a[k] = Math.round((v * boost) / 100) / 10; // keep one decimal
  });
  return team;
}

/** team-relative ↔ absolute coordinates. Side 0 attacks towards y = PITCH_L. */
const toAbs = (side, p) => (side === 0 ? { x: p.x, y: p.y } : { x: PITCH_W - p.x, y: PITCH_L - p.y });
const toRel = toAbs; // the mirror is its own inverse

export function simulateMatch({ home, away, seed = 1, tacticHome, tacticAway, log: wantLog = true, frames: wantFrames = false }) {
  const rng = makeRng(seed);
  const teams = [buildTeam(0, home, tacticHome), buildTeam(1, away, tacticAway)];
  const events = [];
  // optional playback frames for the 2D pitch: every logged event also stores where the ball and all players are.
  // Frames never touch the random stream or the event log, so results and digests stay identical.
  const frames = [];
  const stats = teams.map(() => ({ goals: 0, shots: 0, onTarget: 0, xg: 0, passes: 0, passesOk: 0, longPasses: 0, longOk: 0, crosses: 0, crossesOk: 0,
    dribbles: 0, dribblesOk: 0, throughs: 0, throughsOk: 0, offsides: 0, fouls: 0, yellows: 0, reds: 0, corners: 0, possession: 0, headerGoals: 0,
    aerials: 0, aerialsWon: 0, crossCuts: 0, claims: 0, punches: 0, presses: 0, pressWins: 0, freeKickGoals: 0, penalties: 0, attacks: 0, rightCorridorAttacks: 0, leftCorridorAttacks: 0 }));
  // match ratings (16.14). 0.7: thousandths, start 6.000. A save is worth what it stopped (its goal chance pG), a goal
  // conceded costs the keeper (a saveable one more) and the back line, and the result and a clean sheet count. In 0.6 a
  // keeper earned +0.30 a save and lost only ~0.07 a goal: 47 % of men of the match were keepers, 30 % from the losers
  teams.forEach(tm => tm.players.forEach(p => { p.rating = 6000; }));
  const rate = (pl, d) => { if (pl) pl.rating += d; };
  const duel = (winner, loser, pWinner) => { const d = Math.trunc((10000 - pWinner) / 100); rate(winner, d); rate(loser, -d); };
  const DEF_LINE = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB']);
  /** side conceded a goal its keeper had (10000 − pG) of a chance to stop; a penalty is not the back line's fault */
  const conceded = (side, pG, pen = false) => {
    for (const p of teams[side].players) {
      if (p.off) continue;
      if (p.mevki === 'GK') rate(p, pen ? -100 : -(200 + Math.trunc((10000 - pG) / 50)));
      else if (!pen && DEF_LINE.has(p.mevki)) rate(p, -120); else if (!pen && p.mevki === 'DM') rate(p, -60);
    }
  };
  let t = 0; // deciseconds
  const END = 54000, HALF = 27000;
  let half = 1, secondFrom = 0;
  // the football clock (deciseconds): 45:00 when the second half kicks off, whatever stoppage time the first half had
  const clock = () => (half === 1 ? t : HALF + t - secondFrom);
  const st = { poss: 0, holder: null, ball: { x: PITCH_W >> 1, y: PITCH_L >> 1 }, lastDt: 30, counter: 0, chain: 0, beaten: null, deep: false, lateCorner: 0 };

  const log = (type, team, pl, extra = {}) => {
    if (!wantLog) return;
    // `p` is the stable actor/player id in the event contract. Older action logs also used `p`
    // for success probability; that value was silently overwritten by the actor id above.
    // Normalize it to `probability` so both pieces of information survive serialization.
    const { p: probability, ...details } = extra;
    events.push({ ...details, ...(probability == null ? {} : { probability }), t, type, team, p: pl ? pl.player.id : null });
    if (wantFrames) frames.push({ t, b: [st.ball.x, st.ball.y], p: teams.map(tm => tm.players.map(q => (q.off || !q.cur ? null : [q.cur.x, q.cur.y]))) });
  };
  // the men on the pitch, rebuilt only after a red card (it was filtered anew for every question asked). Never changed by callers
  const onPitch = teams.map((tm) => tm.players.slice());
  const active = side => onPitch[side];
  const tac = side => teams[side].tactic;
  const opp = side => 1 - side;
  const rel = (side, abs) => toRel(side, abs);

  // candidate offsets (dm, team-relative) an attacker checks when looking for space
  const BOSLUK_ADIM = [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -40], [45, 45], [-45, 45], [40, -30], [-40, -30]];
  for (const a of BOSLUK_ADIM) a.push(a[1] * 0.35, Math.hypot(a[0], a[1]) * 0.25);   // [dm across, dm forward, reward for going forward, cost of the walk]
  // ---------- positioning (4.5, 15.2, 16.5) ----------
  // 0.6: the ball is wide in the last third, a cross is on: the box fills as the 2D screen draws it (taktik.mjs fillBox) —
  // near post, far post, penalty spot, cut-back and edge of the box, each by the man whose job it is, held level with the
  // offside line until the ball is struck. The engine left its strikers on their shape points (the nearest attacker was a
  // median 21 m from where the cross dropped) while the screen ran them into the box: the duel and the picture disagreed
  const UP_WITH_BALL = new Set(['CM', 'DM', 'AM', 'LB', 'RB', 'LWB', 'RWB']), DIR_RUNNERS = new Set(['LB', 'RB', 'LWB', 'RWB', 'CM', 'LM', 'RM']), MID_BLOCK = new Set(['DM', 'CM', 'LM', 'RM']);
  const BOX_DEF = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB']), BOX_WIDE = new Set(['LM', 'RM', 'LW', 'RW']);
  const LEAD = { ST: [240, 525], LW: [220, 480], RW: [220, 480], LM: [190, 440], RM: [190, 440], AM: [160, 440] };   // dm ahead of the ball, floor
  function boxRuns(team, ballRel) {
    const s = team.side;
    if (ballRel.y <= 4 * ROW_L) return null;
    const bs = ballRel.x > PITCH_W / 2 ? 1 : -1;
    const dl = active(opp(s)).filter((o) => o.cur).map((o) => rel(s, o.cur).y).sort((a, b) => b - a);
    const lim = Math.min(PITCH_L - 15, (dl[1] ?? PITCH_L) - 8);
    // 0.7: a central attack in the last third: a midfielder arrives at the edge of the box (D), the far winger comes inside
    // into the channel and a second midfielder holds the arc behind. Only the striker used to be within shooting range
    // (forwards took 66 % of the shots, wide men about 1 %, real ~20 %)
    const central = Math.abs(ballRel.x - PITCH_W / 2) <= COL_W + (COL_W >> 2);
    if (central && ballRel.y < 4 * ROW_L + 80) return null;
    const spots = central ? [
      { x: 340 - bs * 70, y: 860, pref: ['AM', 'CM', 'LM', 'RM'] },
      { x: 340 - bs * 150, y: 905, pref: ['LW', 'RW', 'LM', 'RM'], far: true },
      { x: 340 + bs * 130, y: 905, pref: ['LW', 'RW', 'LM', 'RM'], near: true },
      { x: 340 + bs * 60, y: 800, pref: ['CM', 'AM', 'DM'] },
    ] : [
      { x: 340 + bs * 45, y: 995, pref: ['ST', 'AM', 'CM'] },
      { x: 340 - bs * 55, y: 970, pref: ['LW', 'RW', 'LM', 'RM', 'ST', 'AM'], far: true },
      { x: 340 + bs * 5, y: 935, pref: ['ST', 'AM', 'CM', 'LW', 'RW'], spot: true },
      { x: 340 + bs * 70, y: 870, pref: ['CM', 'AM', 'DM'] },
      { x: 340 - bs * 40, y: 840, pref: ['CM', 'AM', 'DM'] },
    ];
    const used = new Set([st.holder]), out = new Map();
    for (const sp of spots) {
      let best = null, bc = 1e9;
      for (const p of team.players) {
        if (p.off || !p.cur || used.has(p) || p.mevki === 'GK' || BOX_DEF.has(p.mevki)) continue;
        const r = sp.pref.indexOf(p.mevki); if (r < 0) continue;
        if (BOX_WIDE.has(p.mevki)) { const ballSide = (p.mevki[0] === 'L' ? -1 : 1) === bs; if (central ? (ballSide ? sp.far : sp.near) : (ballSide ? sp.far : !(sp.far || sp.spot))) continue; }
        const c = r * 60 + dist(rel(s, p.cur), sp);
        if (c < bc) { bc = c; best = p; }
      }
      if (best) { used.add(best); out.set(best, { x: sp.x, y: Math.min(sp.y, lim - Math.trunc(((995 - sp.y) * 4) / 10)) }); }
    }
    return out;
  }
  const defX = new Array(11).fill(0), defY = new Array(11).fill(0);
  function layout() {
    // 0.7: the side without the ball moves first, so the side with it looks for space against where the defenders are now.
    // Side 0 always moved first: attacking, it found space against the defence's last positions, which then closed it
    // (with the same XI on both sides side 0 lost control of the ball 27 % more often and won 31 % to 44 %)
    for (const team of st.poss === 0 ? [teams[1], teams[0]] : teams) {
      const s = team.side, has = st.poss === s, T = team.tactic;
      const ballRel = rel(s, st.ball);
      const wingBall = ballRel.x < COL_W || ballRel.x > PITCH_W - COL_W;
      const dirSide = dirOf(T);
      const boxRun = has ? boxRuns(team, ballRel) : null;
      // where the defenders stand (they have already moved): read once, not for every spot of every attacker
      let nDef = 0;
      if (has) for (const o of active(opp(s))) if (o.mevki !== 'GK' && o.cur) { defX[nDef] = o.cur.x; defY[nDef++] = o.cur.y; }
      for (const p of team.players) {
        if (p.off) continue;
        // In the attacking half only an action moves the carrier. Off-ball
        // formation targets must not pull him away from his last touch.
        if (has && p === st.holder && p.cur && rel(s, p.cur).y > PITCH_L / 2) continue;
        const home = has ? p.homePoss : p.homeDef, base = { x: home.x, y: home.y };
        if (p.mevki !== 'GK') {
          if (has) {
            if (ballRel.y < PITCH_L / 2) base.y -= ROW_L;
            else if (ballRel.y > 4 * ROW_L && UP_WITH_BALL.has(p.mevki)) base.y += ROW_L >> 1;
            // 0.7: the attack stays connected to the ball: a forward at most ~24 m ahead of it (never deeper than the halfway
            // line), a wide man ~22 m, the attacking midfielder ~16 m. The striker used to wait in the box 35–50 m from a ball
            // in midfield: forwards received ~7 passes a match each (real ~30) and the ball reached them only loose
            const lead = LEAD[p.mevki];
            if (lead) base.y = Math.min(base.y, Math.max(ballRel.y + lead[0], lead[1]));
            if (dirSide && onDirSide(dirSide, Math.sign(base.x - PITCH_W / 2)) && DIR_RUNNERS.has(p.mevki)) base.y += ROW_L >> 1;
            if (dirSide === 'centre' && ['CM', 'AM'].includes(p.mevki)) base.y += ROW_L >> 1;  // centre: midfielders step up into the middle
            if (T.tempo === 'fast' && ['ST', 'LW', 'RW'].includes(p.mevki)) base.y = Math.max(base.y, 5 * ROW_L + 40);
          } else {
            // 0.4: a low block drops 10 m (was 17.5 m: it defended for free), a high line steps up 12 m (0.7: was 17.5 m; with
            // the attack connected to the ball it squeezed the pitch so far that high-line plans won 55–68 % against a balanced side)
            if (T.line === 'low') base.y -= 100; else if (T.line === 'high') base.y += 120;
            // 0.10: the block is about 40 m wide, as real ones are (36 m in the middle third, SkillCorner open data). It stood
            // 54 m wide: two of a midfield four guarded the touchlines and left the middle to the other two, so every shape
            // with wide midfielders conceded half a goal more than one without
            const wideMan = base.x <= COL_W || base.x >= PITCH_W - COL_W;
            base.x = (PITCH_W >> 1) + Math.trunc(((base.x - PITCH_W / 2) * (T.closed === 'wings' ? 86 : 72)) / 100);
            // lateral shift towards the ball (4.5.2)
            const dx = ballRel.x - PITCH_W / 2; const dirB = Math.sign(dx);
            let f = 50; // percent of a column
            if (T.closed === 'wings') f = wingBall && Math.sign(base.x - PITCH_W / 2) === dirB ? 75 : 50;
            else if (T.closed === 'centre') {
              // 0.5.4: a narrow block. Wide men tuck in half a column whatever the ball does and the middle shifts a
              // little less. Before, wide men shifted *away* from the ball (f = -50): the far one ran to his touchline
              // and the near one left the flank, so closing the centre opened both wings (+62 % wing attacks against)
              const w = Math.sign(base.x - PITCH_W / 2);
              if (wideMan) base.x -= Math.trunc((w * COL_W) / 4);
              f = 35;
            }
            if (Math.abs(dx) > COL_W / 2) base.x += Math.trunc((dirB * COL_W * f) / 100);
            // 0.6: the block drops into its box when the ball is in its last third, as the 2D screen draws it (taktik.mjs:
            // line ≤ 3 + 0.55·ball depth, wide and deep ≤ 6 + 0.3·ball depth). The engine kept the back line 20–45 m from
            // goal there, so a cross's header was contested by whoever was nearest, from wherever he stood
            if (ballRel.y < 2 * ROW_L) {
              const wideDeep = Math.abs(ballRel.x - PITCH_W / 2) > COL_W + (COL_W >> 2);
              const lineCap = wideDeep ? 60 + Math.trunc((ballRel.y * 3) / 10) : 30 + Math.trunc((ballRel.y * 55) / 100);
              if (BOX_DEF.has(p.mevki)) base.y = Math.min(base.y, Math.max(45, lineCap));
              else if (MID_BLOCK.has(p.mevki)) base.y = Math.min(base.y, Math.max(110, lineCap + 70));
            }
          }
        } else if (!has && T.line === 'high') base.y += 50;
        // pull towards the ball (16.5)
        const d = dist(base, ballRel);
        const pull = d < 150 ? 30 : d < 300 ? 10 : 0;
        if (pull) { base.x += Math.trunc(((ballRel.x - base.x) * pull) / 100); base.y += Math.trunc(((ballRel.y - base.y) * pull) / 100); }
        base.x = clamp(base.x, 10, PITCH_W - 10); base.y = clamp(base.y, 10, PITCH_L - 10);
        // Patch 3 — finding space: in the opponent's half an attacker without the ball does not stand on his shape point,
        // he takes the nearby spot (≤ 6 m) furthest from defenders, leaning forward (a run into space / off the shoulder)
        if (has && p !== st.holder && p.mevki !== 'GK' && ballRel.y > PITCH_L / 2 - 100) {
          let bx = 0, by = 0, bestV = -1e9;
          for (const [dx, dy, ileri, yol] of BOSLUK_ADIM) {
            const cx = clamp(base.x + dx, 10, PITCH_W - 10), cy = clamp(base.y + dy, 10, PITCH_L - 15);
            const ax = s === 0 ? cx : PITCH_W - cx, ay = s === 0 ? cy : PITCH_L - cy;
            let d2 = 25600;   // 16 m is as free as he gets
            for (let i = 0; i < nDef; i++) { const ex = defX[i] - ax, ey = defY[i] - ay, e2 = ex * ex + ey * ey; if (e2 < d2) d2 = e2; }
            const v = isqrt(d2) + ileri - yol;
            if (v > bestV) { bestV = v; bx = cx; by = cy; }
          }
          base.x = bx; base.y = by;
        }
        const run = boxRun?.get(p);
        if (run) { base.x = run.x; base.y = run.y; }
        const target = toAbs(s, base);
        if (!p.cur) { p.cur = target; continue; }
        // speed-limited movement: 6–9.5 m/s from Hız (16.5 / 4.5.10)
        const speed = 60 + Math.trunc((35 * p.a.pac) / 99); // dm per second
        let maxStep = Math.trunc((speed * st.lastDt) / 10);
        const dd = dist(p.cur, target);
        // 0.5.2: the man on the ball takes it with him (up to HOLDER_STEP in one go): he used to walk to his spot without
        // it, up to 30 m away, and take his next action, a shot even, from there
        if (p === st.holder) maxStep = st.restart ? 0 : Math.min(maxStep, HOLDER_STEP);
        if (dd <= maxStep) p.cur = target;
        else p.cur = { x: p.cur.x + Math.trunc(((target.x - p.cur.x) * maxStep) / dd), y: p.cur.y + Math.trunc(((target.y - p.cur.y) * maxStep) / dd) };
      }
    }
    // marking: defenders step goal-side of the most threatening nearby attacker (4.5.10 / 16.5)
    const ds = opp(st.poss);
    for (const d of active(ds)) {
      if (d.mevki === 'GK' || d === st.beaten) continue;
      // the two most threatening men within 12 m of him (equal threat: slot order)
      let a1 = null, t1 = -1, a2 = null, t2 = -1;
      for (const a of active(st.poss)) {
        if (a === st.holder || dist2(a.cur, d.cur) >= 14400) continue;
        const ay = st.poss === 0 ? a.cur.y : PITCH_L - a.cur.y; const goalProx = ay > 5 * ROW_L ? 100 : ay > PITCH_L / 2 ? 60 : 30;
        let marked = false; for (const o of active(ds)) if (o !== d && dist2(o.cur, a.cur) < 625) { marked = true; break; }
        const threat = goalProx * (marked ? 50 : 100);
        if (threat > t1) { a2 = a1; t2 = t1; a1 = a; t1 = threat; } else if (threat > t2) { a2 = a; t2 = threat; }
      }
      if (!a1) continue;
      const read = weighted(d.a, W.reading); // 50 → 70 %, 90 → 95 %
      const pCorrect = clamp(7000 + Math.trunc(((read - 500) * 2500) / 400), 3000, 9800);
      const pick = a2 && rng.roll() >= pCorrect ? a2 : a1;
      const goal = toAbs(ds, { x: PITCH_W >> 1, y: 0 }), dg = Math.max(1, dist(pick.cur, goal));
      const gx = pick.cur.x + Math.trunc((goal.x - pick.cur.x) * 15 / dg);
      const gy = pick.cur.y + Math.trunc((goal.y - pick.cur.y) * 15 / dg);
      d.cur = { x: Math.trunc((d.cur.x + gx) / 2), y: Math.trunc((d.cur.y + gy) / 2) };
    }
  }

  // ---------- helpers ----------
  const nearest = (side, pt, exclude) => { let best = null, bd = 1e9; for (const p of active(side)) { if (p === exclude || p.mevki === 'GK') continue; const d2 = dist2(p.cur, pt); if (d2 < bd * bd) { bd = isqrt(d2); best = p; } } return [best, bd]; };
  const keeper = side => active(side).find(p => p.mevki === 'GK') || active(side)[0];
  const zoneOf = (side, pt) => { const r = rel(side, pt); return { col: clamp(Math.trunc(r.x / COL_W), 0, 4), row: clamp(Math.trunc(r.y / ROW_L) + 1, 1, 6), r }; };
  const goalPt = side => toAbs(side, { x: PITCH_W >> 1, y: PITCH_L }); // goal side attacks
  const tacticPts = list => combineTactics(list);
  const weakFoot = pl => (pl.player.weakFoot < 5 && rng.int(4) === 0 ? (5 - pl.player.weakFoot) * 50 : 0); // ×10 units
  const durOf = (lo, hi, frac, side) => { const T = tac(side); const m = T.tempo === 'fast' ? 80 : T.tempo === 'patient' ? 115 : 100; return Math.trunc(((lo + Math.trunc(((hi - lo) * clamp(frac, 0, 100)) / 100)) * m) / 100); };
  function advance(dt) { st.lastDt = dt; t += dt; stats[st.poss].possession += dt; }

  const RESTART = new Set(['throw', 'freekick', 'corner', 'goalkick_short']);
  function setPoss(side, holder, pt, how) {
    if (side !== st.poss) {
      const broke = st.counter > 0;   // 0.10: lost on the break, the men who ran forward are out of position: the other side breaks too
      st.counter = tac(side).onWin === 'counter' ? (tac(opp(side)).line === 'high' ? 3 : 2) : 0; // 0.4: two counter actions (was three); 0.5: three against a high line (space behind)
      // creativity cost / benefit on the turnover: a free-playing team is caught out of shape more often (a counter even
      // for a settled opponent, 1 in 3); a disciplined team is already back in shape (opponent's counter is shorter)
      const loser = st.poss >= 0 ? tac(st.poss).creativity : 'balanced';
      // 0.7: 1 in 3 → 1 in 5 (with balls in behind and longer runs a counter is worth more: tiki-taka lost 56 % to a balanced side)
      if (loser === 'high' && st.counter === 0 && rng.int(5) === 0) st.counter = 3;
      if (loser === 'low' && st.counter > 0) st.counter = 1;
      if (broke) st.counter = Math.max(st.counter, 1);
      st.chain = 0; stats[side].attacks++;
      // 0.7: won in his own half: a break from there has the pitch in front of it (long runs, balls in behind, below); a ball
      // won high is already near goal (giving the high press the same runs made it win 46 % against a balanced side)
      st.deep = rel(side, pt).y < PITCH_L / 2;
    }
    // A restart gives both teams time to reset, even if possession stays with the same side.
    if (RESTART.has(how) || how === 'kickoff' || how === 'goalkick_long') st.counter = 0;
    st.poss = side; st.holder = holder; if (pt) st.ball = { ...pt }; st.beaten = null;
    // 0.7: a dead ball is played from where it is: the taker of a throw-in, free kick or short corner does not run with it
    // first (he walked up to 40 m with the ball before his throw, from the touchline into the box, and shot) and is not pressed
    st.restart = RESTART.has(how) ? how : null;
    // 0.5.2: the man who wins the ball is where the ball is (he used to stay at his own spot, up to 30 m away, and his
    // next action, a shot even, was taken from there)
    if (pt && holder) holder.cur = { ...pt };
    if (how) log('possession', side, holder, { how });
  }

  // defender-side tactic points for a contest at a given pitch point
  function defPoints(ds, pt, kind) {
    const T = tac(ds); const z = zoneOf(opp(ds), pt); const wing = z.col === 0 || z.col === 4; const list = [];
    // closed area (0.4): wing columns are 2 of 5 and see about a third of the contests, so ±15 / ±15 made closing the
    // centre a free win; wings +20 / −10 and centre +10 / −20 are even on average and still beat the matching attack
    // 0.10: … they were not: three of four contests are central, so closing the centre was worth +0.31 goals a match against
    // any opponent and closing the wings −0.18 (12,000 matches). The central figure is ±5 now; both are within ±0.1
    if (T.closed === 'wings') list.push(wing ? 20 : -5); else if (T.closed === 'centre') list.push(wing ? -20 : 5);
    // 0.5.4: hard +15 → +10 (it was worth +0.40 goals a match for a few extra yellows)
    if (kind === 'tackle' || kind === 'press') { if (T.tackling === 'hard') list.push(10); else if (T.tackling === 'careful') list.push(-10); }
    if (kind === 'press') { if (T.press === 'high') list.push(5); else if (T.press === 'low') list.push(-15); }   // 0.7: high +20 → +5 (it won 71 % of its presses, a balanced side 36 %)
    // 0.5.4: a side that does not press keeps its block: tackles in its own half +10 (low press was all cost, −0.24)
    // 0.5.5: +5, and not on top of a low line (the deep block already has its own; together they conceded 1 a match)
    if (kind === 'tackle' && T.press === 'low' && T.line !== 'low' && rel(ds, pt).y < PITCH_L / 2) list.push(5);
    return tacticPts(list);
  }

  function foulCheck(def, atk, pt, kind, force = false) {
    const T = tac(def.side ?? opp(st.poss));
    const sert = T.tackling === 'hard' ? 200 : T.tackling === 'careful' ? 55 : 100; // foul-rate multiplier (14.5: hard ~16, careful ~7 fouls)
    const tacV = def.a.tac; const lowTac = 100 + Math.trunc((Math.max(0, 70 - tacV) * 100) / 60);
    // 0.7: 1500 → 2000 (fouls were 6.8 a team, real ~11); in the box 15 % → 12 % of that (defenders do not dive in
    // there: penalties were 0.55 a match, real ~0.3)
    const p = Math.trunc((2000 * sert * lowTac) / 10000);
    const z = zoneOf(st.poss, pt);
    const inOwnBox = z.row === 6 && z.col >= 1 && z.col <= 3;
    let pf = Math.trunc((p * (inOwnBox ? 15 : 100) * (kind === 'race' ? 30 : 100)) / 10000);   // 0.7.1: 12 → 15 % in the box (penalties 0.22 a match, real ~0.3)
    if (def.yellow) pf = Math.trunc((pf * 20) / 100); // a booked player plays carefully
    if (!force && rng.roll() >= pf) return false;
    const ds = opp(st.poss); stats[ds].fouls++;
    // card (16.10)
    const others = active(ds).filter(d => d !== def && d.mevki !== 'GK' && rel(st.poss, d.cur).y > z.r.y).length;
    let card = null;
    const dogso = others === 0 && dist(pt, goalPt(st.poss)) < 300 && (kind === 'race' || (inOwnBox && kind === 'tackle'));
    // denying a clear goal chance: red; inside the box with an attempt to play the ball it is penalty + yellow (3 in 4)
    if (dogso && (!inOwnBox || rng.int(4) === 0)) card = 'red';
    else if (dogso) card = def.yellow ? 'red' : 'yellow';
    if (!card && !dogso) {
      // 0.4: a foul that stops a counter is booked 30 % of the time (was 60 %: counter teams got their opponents sent off)
      let pY = kind === 'race' ? 6000 : st.counter > 0 ? 3000 : 1500;
      pY = Math.trunc((pY * (sert === 200 ? 160 : sert === 55 ? 60 : 100)) / 100); // card multiplier (16.10)
      if (sert === 200 && tacV < 55 && rng.roll() < 200) card = 'red';
      else if (rng.roll() < (def.yellow ? pY >> 1 : pY)) card = def.yellow ? 'red' : 'yellow';   // 0.7: a second yellow is given less readily (reds were 0.4 a match, nearly all second yellows; real ~0.15)
    }
    rate(def, -15);
    if (card === 'yellow') { def.yellow = 1; stats[ds].yellows++; rate(def, -100); }
    if (card === 'red') { def.off = true; onPitch[ds] = teams[ds].players.filter(p => !p.off); stats[ds].reds++; rate(def, -1500); reorganize(ds, def); }
    log('foul', ds, def, { on: atk.player.id, card, kind, row: z.row });
    // restart
    const inBox = z.row === 6 && z.col >= 1 && z.col <= 3;
    if (inBox) { rate(def, -300); penalty(st.poss); return true; }
    freeKick(st.poss, pt);
    return true;
  }

  // red card (3.3): the most attacking player drops into the vacated position, the defence keeps its numbers
  function reorganize(side, gone) {
    const pool = active(side).filter(p => p.mevki !== 'GK');
    if (!pool.length) return;
    const top = pool.reduce((a, b) => (b.homePoss.y > a.homePoss.y ? b : a));
    if (gone.mevki === 'GK') { top.mevki = 'GK'; top.a = { ...top.a, ref: 35, gpos: 35, ghd: 35, one: 35 }; top.homePoss = gone.homePoss; top.homeDef = gone.homeDef; return; }
    if (top.homePoss.y <= gone.homePoss.y) return; // the sent-off player was already the most attacking
    top.homePoss = gone.homePoss; top.homeDef = gone.homeDef; top.mevki = gone.mevki;
    log('reshape', side, top, { into: gone.slot });
  }

  // 0.5: closed area also shuts passing lanes: in the opponent's half a pass into the area they close is harder, into the
  // area they leave open a little easier (closing the centre stops a central plan, and opens the flanks to a wing plan)
  const closedB = (side, pt) => {
    const c = tac(opp(side)).closed, r = rel(side, pt); if (r.y < PITCH_L / 2 || c === 'balanced' || !c) return 0;
    const central = Math.abs(r.x - PITCH_W / 2) <= COL_W;
    // 0.5.4: closing the wings was the strongest single setting (+0.70 goals a match, crosses against −52 %): the
    // flanks shut at 240 (was 320) and the middle they leave open is clearly easier (−220, was −120)
    // 0.10: centre 320 / −120 → 230 / −230, wings −220 / 240 → −130 / 280
    return c === 'centre' ? (central ? 230 : -230) : (central ? -130 : 280);
  };
  // defensive quality of a side: its back line and holding midfielders (tackling, marking, pace), ×10
  const defQ = (side) => {
    const v = active(side).filter(p => ['CB', 'LB', 'RB', 'LWB', 'RWB', 'DM'].includes(p.mevki)).map(p => weighted(p.a, { tac: 50, mar: 30, pac: 20 }));
    return v.length ? Math.trunc(v.reduce((x, y) => x + y, 0) / v.length) : 850;
  };
  // ---------- shots (5.5, 14.6) ----------
  function shoot(side, shooter, type, fromPt) {
    const ds = opp(side), gk = keeper(ds); const goal = goalPt(side);
    const d = dist(fromPt, goal); const z = zoneOf(side, fromPt);
    stats[side].shots++; shooter.shotsN = (shooter.shotsN || 0) + 1;
    log('shot', side, shooter, { shotType: type, row: z.row, col: z.col, dm: Math.trunc(d / 10) });
    // 1) accuracy and the keeper's chance (no dice yet: the xG of the chance)
    const Wt = type === 'out' ? W.shotOut : type === 'head' ? W.head : W.shotIn;
    let S = weighted(shooter.a, Wt) - (type === 'head' ? 0 : weakFoot(shooter));
    const angle = Math.abs(rel(side, fromPt).x - PITCH_W / 2);
    const [pressDef, pd] = nearest(ds, fromPt);
    let B = (type === 'out' ? REF.shotOutB : type === 'head' ? REF.headB : REF.shotInB) + Math.max(0, d - 110) * 4 + Math.max(0, angle - 100) * 3 + (pd < 20 && type !== 'one' ? 400 : 0);
    // 0.7: tired legs from the hour (a shot is closed down a little later; real football scores ~55 % of its goals after
    // the break, the most in the last quarter of an hour) and a cagey first quarter of an hour
    const ck = clock(), tiredB = clamp(Math.trunc(((ck - 36000) * 500) / 18000), 0, 500) - (ck < 9000 ? 200 : 0);
    B -= tiredB;
    if (type === 'one') B -= 1300;   // 0.7: −600 → −1300 and no pressure penalty: alone on the keeper he hits the target (half of 1v1s missed it)
    if (type === 'in' || type === 'out') B -= BLOCK_COMP;
    // A rehearsed corner, not a free kick delivered from behind: the header is attacked with a run and a clean contact, from close in, hard for the keeper
    const spHead = type === 'head' && st.spHead; st.spHead = false;
    if (spHead) B -= 800;
    // 0.6: a header is as good as the ball it meets (delivery quality, how cleanly the duel was won); a keeper who came
    // for the cross and missed it has left his goal
    const headQ = type === 'head' ? st.headQ || 0 : 0, gkOut = type === 'head' && st.gkOut; st.headQ = 0; st.gkOut = false;
    S += headQ; if (gkOut) B -= 300;
    // A deep block only leaves the edge free if nobody has stepped out.
    if (type === 'out' && tac(ds).line === 'low' && pd > 80) B -= 400;
    if ((type === 'in' || type === 'head') && tac(ds).line === 'low') B += 200;   // 0.5.5: 350 → 200 // 0.5: … but the box itself is packed: less time, bodies in the way
    // 0.5: accuracy against the defence in front of him, not a fixed bar: two equal teams of any level create and
    // finish chances at a similar rate (average clubs scored half as much as star teams before)
    const pOn = prob(S, REF.shotFixed + Math.trunc((defQ(ds) - 850) * 9 / 10), K.shot, B);
    const gw = type === 'head' ? W.gkHead : type === 'one' ? W.gkOne : type === 'out' ? W.gkFar : d < 110 ? W.gkNear : W.gkFar;
    const Dk = weighted(gk.a, gw) - (gkOut ? 150 : 0);
    let Bg = (type === 'head' ? REF.goalHeadB : type === 'one' ? REF.goalOneB : type === 'out' ? REF.goalOutB : REF.goalB) + Math.max(0, d - 110) * 3 - (spHead ? 400 : 0);
    // 0.7.1: xG is the chance as it was taken, for every shot (a blocked or missed one too) at an average strike
    // (q 3 of 0–6); it used to be added only for shots on target, after the roll
    stats[side].xg += Math.trunc((pOn * prob(S + 3, Dk, K.shot, Bg - tiredB)) / 10000);
    // 2) block
    if (type !== 'pen' && type !== 'one' && type !== 'head') {   // 0.5: a header is not blocked like a shot from the ground
      // 0.5.1: the man nearest the shot's line throws himself in front of it (the engine's spread positions put nobody
      // within 3 m of a shot, so blocks never happened). How often a body gets there: a shot from outside the box far more
      // than one inside it, more against a deep block; his marking against the shooter's shooting shifts it
      let blocker = null, bd = 1e9; for (const p of active(ds)) { if (p.mevki === 'GK') continue; const sd = segDist(p.cur, fromPt, goal); if (sd < bd) { bd = sd; blocker = p; } }
      if (blocker) {
        const Sb = weighted(blocker.a, W.block), Ss = weighted(shooter.a, type === 'out' ? W.shotOut : W.shotIn);
        const deep = tac(ds).line === 'low' ? 112 : tac(ds).line === 'high' ? 85 : 100;
        const pB = Math.min(6000, Math.trunc((((type === 'out' ? BLOCK_OUT : BLOCK_IN) * deep) / 100) * prob(Sb, Ss, K.duel, 0) / 5000));
        if (rng.roll() < pB) { rate(blocker, 60); rate(shooter, -10); log('block', ds, blocker, { by: shooter.player.id }); return secondBall(side, 'block', fromPt); }
      }
    }
    const r = rng.roll();
    if (r >= pOn) {
      const post = r < pOn + 180;
      rate(shooter, post ? 10 : -30);
      log(post ? 'post' : 'miss', side, shooter, { shotType: type, p: pOn, roll: r });
      if (post) return secondBall(side, 'post', fromPt);
      return goalKick(ds);
    }
    stats[side].onTarget++;
    // 3) quality = how far inside the accuracy window (0–20 points)
    const q = Math.trunc(((pOn - r) * 60) / Math.max(1, pOn)); // 0–6 points
    // 4) keeper
    const pG = prob(S + q, Dk, K.shot, Bg - tiredB);   // … and the keeper is beaten more cleanly
    const r2 = rng.roll();
    if (r2 < pG) {
      stats[side].goals++; if (type === 'head') stats[side].headerGoals++; shooter.goalsN = (shooter.goalsN || 0) + 1;
      // the assist only counts for a team-mate (the last passer may still be an opponent after a turnover)
      const assister = st.lastPasser && st.lastPasser !== shooter && teams[side].players.includes(st.lastPasser) ? st.lastPasser : null;
      rate(shooter, 1000); if (assister) rate(assister, 600); conceded(ds, pG);
      log('goal', side, shooter, { shotType: type, pOn, pG, assist: assister?.player.id ?? null });
      return kickoff(ds);
    }
    const margin = r2 - pG;
    rate(gk, 50 + Math.trunc(pG / 30)); rate(shooter, 30);   // 0.7: a save is worth the chance it stopped (pG 20 % → +0.12, 60 % → +0.25)
    if (margin > 3500 || type === 'head' && margin > 2000) { log('save', ds, gk, { kind: 'hold', by: shooter.player.id }); return gkBall(ds); }
    log('save', ds, gk, { kind: 'parry', by: shooter.player.id });
    return secondBall(side, 'parry', fromPt);
  }

  function penalty(side) {
    st.counter = 0;
    stats[side].penalties++;
    const taker = active(side).filter(p => p.mevki !== 'GK').sort((a, b) => b.a.fin - a.a.fin)[0];
    const gk = keeper(opp(side));
    advance(400);
    const { result, pG } = resolvePenalty(taker.a, gk.a, rng.roll());
    const spot = toAbs(side, { x: PITCH_W / 2, y: PITCH_L - 110 });
    stats[side].shots++; stats[side].xg += pG;
    if (result === 'miss' || result === 'post') {
      log(result, side, taker, { shotType: 'pen', pG });
      return result === 'post' ? secondBall(side, 'post', spot) : goalKick(opp(side));
    }
    stats[side].onTarget++;
    if (result === 'goal') { stats[side].goals++; rate(taker, 700); conceded(opp(side), pG, true); log('goal', side, taker, { shotType: 'pen', pG }); return kickoff(opp(side)); }
    rate(gk, 600); rate(taker, -400);
    const parry = result === 'parry';
    log('save', opp(side), gk, { kind: 'penalty', by: taker.player.id, parry });
    return parry ? secondBall(side, 'parry', spot) : gkBall(opp(side));
  }

  function freeKick(side, pt) {
    st.counter = 0;
    advance(300);
    const r = rel(side, pt); const d = dist(pt, goalPt(side)) ; const central = r.x > COL_W && r.x < PITCH_W - COL_W;
    const outfield = active(side).filter(p => p.mevki !== 'GK');
    let taker = outfield.sort((a, b) => b.a.lon - a.a.lon)[0];
    if (central && d >= 160 && d <= 300 && taker.a.lon >= 66) {   // 0.7: was 18–28 m and long shots 75+ (0.01 goals a match, real ~0.05)
      // Same wall size and selection as the screen. Compare both sides on
      // the compressed attribute scale, not a raw constant against a specialist.
      const rank = p => dist(p.cur, pt) + (BOX_DEF.has(p.mevki) ? 50 : 0);
      const wall = active(opp(side)).filter(p => p.mevki !== 'GK')
        .sort((a,b) => rank(a) - rank(b)).slice(0, d < 210 ? 5 : d < 260 ? 4 : 3);
      const barrier = Math.trunc(wall.reduce((sum,p) => sum + weighted(p.a, { hed: 100 }), 0) / wall.length);
      const skill = weighted(taker.a, W.fk);
      if (rng.roll() < prob(barrier, skill, K.duel, REF.fkWallB)) { log('fk_wall', side, taker); return secondBall(side, 'block', pt); }
      stats[side].shots++;
      // Stationary, unpressured strike. Reference accuracy is for an average
      // taker, not the open-play shot threshold. Keep the distance cost.
      const pOn = prob(skill, CONTEST_PIVOT, K.shot, REF.fkOnB + (d - 180) * 4);
      const gk = keeper(opp(side));
      const pGk = prob(skill, weighted(gk.a, W.gkFar), K.shot, REF.fkGoalB);
      stats[side].xg += Math.trunc(pOn * pGk / 10000);
      if (rng.roll() >= pOn) { log('miss', side, taker, { shotType: 'fk' }); return goalKick(opp(side)); }
      stats[side].onTarget++;
      if (rng.roll() < pGk) { stats[side].goals++; stats[side].freeKickGoals++; rate(taker, 1000); conceded(opp(side), pGk); log('goal', side, taker, { shotType: 'fk' }); return kickoff(opp(side)); }
      rate(gk, 60 + Math.trunc(pGk / 25));
      log('save', opp(side), gk, { kind: 'fk', by: taker.player.id }); return secondBall(side, 'parry', pt);
    }
    // 0.7: a free kick into the box is delivered by the best crosser; anywhere else the nearest man takes it quickly (the
    // side's best long shooter used to run up to 60 m to take every free kick, in his own half too)
    if (r.y > 4 * ROW_L) { const fk = outfield.sort((a, b) => b.a.cro - a.a.cro)[0]; fk.cur = { ...pt }; return setPieceCross(side, fk, 'fk'); }   // 0.7.1: from the spot of the foul
    taker = outfield.sort((a, b) => dist(a.cur, pt) - dist(b.cur, pt))[0];
    setPoss(side, taker, pt, 'freekick');
  }

  function corner(side) {
    st.counter = 0;
    const taker = active(side).filter(p => p.mevki !== 'GK').sort((a, b) => b.a.cro - a.a.cro)[0];
    const cornerPt = toAbs(side, { x: rng.int(2) ? 10 : PITCH_W - 10, y: PITCH_L - 10 });
    // 0.7: once the shown stoppage time has run out one corner is still taken; the referee does not wait for a corner won
    // from it (four corners in a row ran a half two minutes past its time). The main loop then blows for the end of the half
    if (added >= 0 && clock() >= (half === 1 ? HALF : END) + added) {
      if (st.lateCorner === half) { st.ball = cornerPt; return setPoss(side, taker, cornerPt, 'corner'); }
      st.lateCorner = half;
    }
    stats[side].corners++; advance(300);
    const T = tac(side); const myAir = avgAir(side), theirAir = avgAir(opp(side));
    const shortP = T.passing === 'short' && theirAir - myAir >= 80 ? 4000 : 1000;
    st.ball = cornerPt;
    if (rng.roll() < shortP) { log('corner_short', side, taker); return setPoss(side, taker, cornerPt, 'corner'); }
    log('corner', side, taker);
    // 0.7.1: the corner is struck from the flag (the duel measured the delivery from wherever the taker stood: a 40 m
    // ball took 0.6 s and nobody was there to close it down)
    taker.cur = { ...cornerPt };
    return setPieceCross(side, taker, 'corner');
  }
  const avgAir = side => { const ps = active(side).filter(p => p.mevki !== 'GK').sort((a, b) => b.a.hed - a.a.hed).slice(0, 5); return Math.trunc(ps.reduce((s, p) => s + p.a.hed * 10, 0) / ps.length); };

  // ---------- crosses (0.6: one opposed contest from the crosser's first touch to the second ball — cross-duel.mjs) ----------
  const xy = (pt) => [pt.x, pt.y];
  // 0.7: own goals (real ~3 % of goals; there were none): a cross met by a defender right in front of his own goal, cut out
  // at the near post or headed under pressure, now and then goes in off him. `atRel` is relative to the attacking side
  const ownGoal = (side, atRel, def, per10k) => {
    if (!def || atRel.y < PITCH_L - 110 || Math.abs(atRel.x - PITCH_W / 2) > 110 || rng.roll() >= per10k) return false;
    const ds = opp(side);
    stats[side].goals++; rate(def, -600); conceded(ds, 10000);
    st.ball = toAbs(side, { x: PITCH_W >> 1, y: PITCH_L });
    log('goal', side, def, { shotType: 'own', own: 1 });
    kickoff(ds); return true;
  };
  function setPieceCross(side, taker, kind) { return runCross(side, taker, kind); }
  function runCross(side, crosser, kind) {
    const ds = opp(side), open = kind === 'open';
    if (open) stats[side].crosses++;
    const plan = resolveCrossDuel({ rng, kind, crosser, weakFootPen: open ? weakFoot(crosser) : 0,
      attackTactic: tac(side), defenseTactic: tac(ds), defPts: open ? defPoints(ds, crosser.cur, 'cross') : 0,
      attackers: active(side).filter((p) => p !== crosser && p.mevki !== 'GK'), defenders: active(ds).filter((p) => p.mevki !== 'GK'),
      gk: active(ds).find((p) => p.mevki === 'GK') || null, rel: (pt) => rel(side, pt) });
    const A = (pt) => toAbs(side, pt);
    if (plan.verdict === 'block') { log('cross_block', ds, plan.blocker); return rng.int(2) ? corner(side) : secondBall(side, 'block', crosser.cur); }
    // the delivery as struck: the 2D director flies exactly this (landing point, height, time in the air, bend)
    const info = { ...(open ? {} : { kind }), q: plan.q, zone: plan.zone, style: plan.style, aim: xy(A(plan.aim)), land: xy(A(plan.land)),
      err: plan.err, eta: plan.eta, apex: plan.apex, spin: plan.spin };
    if (open) advance(durOf(30, 50, 50, side));
    const landAbs = A(plan.land);
    const clearTo = (clr, at) => {
      clr.cur = { ...at }; st.ball = { ...at };
      log('clear', ds, clr, { dest: xy(A(plan.clear.to)), ...(plan.verdict === 'cut' ? { cut: 1 } : {}) });
      if (plan.clear.corner) { advance(60); return corner(side); }
      return secondBallAt(side, A(plan.clear.to));
    };
    switch (plan.verdict) {
      case 'out': log('cross_bad', side, crosser, { ...info, why: 'out' }); st.ball = landAbs; return goalKick(ds);
      case 'short': case 'nobody': log('cross_bad', side, crosser, { ...info, why: plan.verdict }); return clearTo(plan.clearer, landAbs);
      case 'cut': {
        stats[ds].crossCuts++;
        log('cross_bad', side, crosser, { ...info, why: 'cut', cut: xy(A(plan.cutAt)), cutZ: plan.cutZ, cutEta: plan.cutEta });
        if (ownGoal(side, plan.cutAt, plan.cutter, 200)) return;
        return clearTo(plan.cutter, A(plan.cutAt));
      }
      case 'claim': case 'punch': {
        const gk = keeper(ds);
        log('cross_bad', side, crosser, { ...info, why: plan.verdict });
        gk.cur = { ...landAbs }; st.ball = { ...landAbs };
        if (plan.verdict === 'claim') { stats[ds].claims++; rate(gk, 60); log('claim', ds, gk, { p: plan.gkP }); return gkBall(ds); }
        stats[ds].punches++; rate(gk, 30); log('punch', ds, gk, { dest: xy(A(plan.clear.to)), p: plan.gkP, ...(plan.clear.corner ? { out: 1 } : {}) });
        if (plan.clear.corner) { advance(60); return corner(side); }
        return secondBallAt(side, A(plan.clear.to));
      }
    }
    // contest / free header: the delivery reached a team-mate
    if (open) log('cross', side, crosser, info);
    const atk = plan.atk, df = plan.df;
    stats[side].aerials++;
    st.ball = { ...landAbs }; atk.cur = { ...landAbs };
    if (df) df.cur = toAbs(side, { x: plan.land.x + 12, y: Math.min(PITCH_L - 15, plan.land.y + 18) });
    log('aerial', side, atk, { vs: df ? df.player.id : null, p: plan.pA, q: plan.q, ...(plan.won ? { won: 1 } : {}), ...(plan.knock ? { dest: xy(A(plan.knock)) } : {}), ...(open ? {} : info) });
    if (plan.won) {
      // 0.6: an accurate cross is one whose first contact is a team-mate's (the usual definition: about one in four).
      // Before it was any delivery that reached the box duel, whoever won it
      if (open) stats[side].crossesOk++;
      stats[side].aerialsWon++; if (df) duel(atk, df, plan.pA);
      if (!plan.headShot) { st.lastPasser = atk; return secondBallAt(side, A(plan.knock)); }   // knocked down / flicked on
      st.lastPasser = crosser; st.spHead = kind === 'corner'; st.headQ = plan.headQ; st.gkOut = plan.gkCame;
      return shoot(side, atk, 'head', { ...landAbs });
    }
    if (!df) return looseBall(side, A(plan.clear.to));   // a free header he mistimed: it drops loose
    duel(df, atk, 10000 - plan.pA);
    if (ownGoal(side, plan.land, df, 110)) return;
    return clearTo(df, df.cur);
  }

  // ---------- restarts ----------
  function kickoff(side) {
    advance(500);
    st.ball = { x: PITCH_W >> 1, y: PITCH_L >> 1 };
    teams.forEach(tm => tm.players.forEach(p => { p.cur = null; }));
    st.lastPasser = null;
    const taker = active(side).filter(p => ['CM', 'DM', 'AM'].includes(p.mevki))[0] || active(side).filter(p => p.mevki !== 'GK')[0];
    st.lastDt = 0; setPoss(side, taker, st.ball, 'kickoff');
  }
  function gkBall(side) { const gk = keeper(side); advance(80); setPoss(side, gk, gk.cur || toAbs(side, { x: 340, y: 80 }), 'keeper'); }
  function goalKick(side) {
    st.counter = 0; // also before a long kick contested for the second ball
    advance(250);
    const gk = keeper(side); st.ball = toAbs(side, { x: 340, y: 55 });
    const T = tac(side), oT = tac(opp(side));
    const goLong = T.passing === 'long' || (T.passing !== 'short' && oT.press === 'high');
    if (!goLong) return setPoss(side, gk, st.ball, 'goalkick_short');
    const outfield = active(side).filter(p => p.mevki !== 'GK');
    const target = outfield.filter(p => p.mevki === 'ST' || p.mevki === 'LW' || p.mevki === 'RW')[0] || outfield.reduce((a, b) => (b.homePoss.y > a.homePoss.y ? b : a));
    layout();
    const [df] = nearest(opp(side), target.cur);
    const pA = prob(weighted(target.a, W.air), weighted(df.a, W.air), K.air, -(target.player.height - df.player.height) * 14);
    stats[side].aerials++;
    if (rng.roll() < pA) { stats[side].aerialsWon++; return setPoss(side, target, target.cur, 'goalkick_long'); }
    return secondBall(opp(side), 'clear', target.cur, false, df);
  }

  function secondBall(lastSide, kind, pt, headed = false, clearer = null) {
    // landing distribution (16.8)
    const atkSide = kind === 'clear' ? opp(lastSide) : lastSide; // side that attacked
    const r = rng.roll(); let landRel;
    // 0.5.1: a headed clearance in the box goes behind for a corner a bit more than one time in five
    if (headed && r < 2300) { advance(60); return corner(atkSide); }
    // 0.5.1: keepers tip more round the post / over the bar (25 → 40 % of parries)
    if (kind === 'parry') { if (r < 4000) { advance(60); return corner(atkSide); } landRel = r < 8500 ? { x: rng.int(2) ? 200 : 480, y: 960 } : { x: 340, y: 820 }; }
    else if (kind === 'block') { if (r < 3000) { advance(60); return corner(atkSide); } landRel = r < 7000 ? { ...rel(atkSide, pt), y: rel(atkSide, pt).y - 40 } : { x: rel(atkSide, pt).x + (rng.int(2) ? 140 : -140), y: rel(atkSide, pt).y - 20 }; }
    else if (kind === 'post') landRel = { x: 340 + (rng.int(2) ? 80 : -80), y: 960 };
    else {
      // 0.6: a headed clearance goes away from the clearer's goal, from where he heads it, as far as his heading and
      // strength send it (15–35 m). Before, it always landed 65–82 m up the attacking side's pitch whoever headed it
      // and wherever: an aerial lost at midfield sent the ball back towards the defender's own goal 73 % of the time
      const from = rel(atkSide, pt), power = clearer ? weighted(clearer.a, { hed: 70, str: 30 }) : 600;
      const len = clamp(150 + Math.trunc(power / 5) - rng.int(60), 120, 380);
      landRel = { x: from.x + (from.x < PITCH_W / 2 ? -1 : 1) * rng.int(Math.trunc(len / 2) + 1), y: from.y - len };
    }
    landRel.x = clamp(landRel.x, 10, PITCH_W - 10); landRel.y = clamp(landRel.y, 10, PITCH_L - 10);
    return secondBallAt(atkSide, toAbs(atkSide, landRel));
  }
  /** a ball dropping at `land` (absolute): the nearest man of each side goes for it */
  function secondBallAt(atkSide, land) {
    st.ball = { ...land }; advance(30); layout();
    const [a, da] = nearest(atkSide, land); const [d, dd] = nearest(opp(atkSide), land);
    const pA = prob(weighted(a.a, W.runner), weighted(d.a, W.chaser), K.duel, (da - dd) * 15);
    if (rng.roll() < pA) { log('second_ball', atkSide, a); return setPoss(atkSide, a, land, 'second'); }
    log('second_ball', opp(atkSide), d); return setPoss(opp(atkSide), d, land, 'second');
  }

  // ---------- open-play actions ----------
  // 0.7: how closely the defence watches a man: his shots so far, and a goal counts as five more (hat-tricks came every
  // eighth match, real every thirtieth)
  const heat = (p) => (p.shotsN || 0) + 5 * (p.goalsN || 0);
  function chooseAction(side, h) {
    if (st.restart === 'throw' || st.restart === 'corner') return 'short';
    if (st.restart === 'freekick') return rng.int(100) < (rel(side, h.cur).y < PITCH_L / 2 ? 30 : 15) ? 'long' : 'short';
    const z = zoneOf(side, h.cur); const T = tac(side);
    const wing = z.col === 0 || z.col === 4; const box = z.row === 6 && !wing;
    let opts; // [name, base weight]
    if (z.row <= 3) opts = [['short', 70], ['long', 14], ['carry', 13], ['dribble', 3]];   // 0.5: more passing, fewer take-ons (passes ~330 → real ~450 a team)
    else if (z.row === 4) opts = [['short', 68], ['long', 5], ['through', 3], ['carry', 15], ['dribble', 4], ['shotOut', 4]];
    // 0.5: through on goal around the penalty spot (a run stops there now): he shoots rather than walking it in
    else if (box) opts = dist(h.cur, goalPt(side)) < 130 ? [['shotIn', 36], ['short', 75], ['dribble', 12]] : [['shotIn', 25], ['short', 79], ['dribble', 12]];   // 0.10: all shot weights ×1.2 (a team shot 8.9 times against the narrower block, real 12.3). 0.7.1: 17/12 → 30/21 (shots from inside the box were 35 % of all, real ~50 %; a team shot 10.5 times, real 12–14)   // 0.5: shot weights ×0.75 (shots were ~14.5 a team, real ~12.5)
    else if (wing) opts = [['short', 52], ['dribble', 9], ['cross', 32], [z.row === 6 ? 'shotIn' : 'shotOut', z.row === 6 ? 18 : 12], ['carry', 10]];   // 0.5: wide men cut in and shoot; fewer automatic crosses. 0.7: or carry it inside (a carry heads for goal)
    // 0.5: the edge of the box: shots from distance are a real share of football (~35 % of shots), through balls rarer
    else opts = [['short', 60], ['dribble', 9], ['shotOut', 28], ['through', 6], ['carry', 12]];   // 0.7.1: shotOut 19 → 23   // 0.7: shots 40 → 19 (with the ability and distance terms below; in the box 10/7 → 17/12), or drive at the box (long shots were 45 % of all, real ~33 %)
    // 0.7: the space behind a defence: from his own half or midfield a man looks for the ball over the top (a forward runs in
    // behind) when the back line (its second-deepest outfield man) stands more than 33 m off its goal line, on a break from
    // his own half from 21 m and four times as often. With the attack connected to the ball (LEAD) nothing stretched a high
    // line any more and it won 55–68 % of its matches against a balanced side (real: a high line is a risk you take)
    // 0.10: that weight is added after the plan's own multipliers and has a ceiling (it was multiplied with them, up to ×3:
    // up to 17 offsides a side between two high lines); caught offside again and again, they look for it less
    let behindW = 0;
    if (z.row >= 2 && z.row <= 4) {
      const brk = st.counter > 0 && st.deep;
      const dl = active(opp(side)).filter((o) => o.mevki !== 'GK').map((o) => rel(side, o.cur).y).sort((a, b) => b - a);
      const behind = PITCH_L - (dl[1] ?? PITCH_L), thr = brk ? 210 : 330;
      if (behind > thr) {
        behindW = Math.trunc((Math.min(Math.trunc(((brk ? 12 : 2) * (behind - thr)) / 100), brk ? 30 : 14) * Math.max(30, 100 - 14 * stats[side].offsides)) / 100);
        if (!opts.some(([n]) => n === 'through')) opts = opts.concat([['through', 0]]);
      }
    }
    if (h.mevki === 'GK') opts = [['short', 70], ['long', 30]];
    // 0.4.1: nobody shoots from more than 30 m (long shots came from 35–53 m); the carrier drives on instead
    if (dist(h.cur, goalPt(side)) > 300) opts = opts.map(([n, w]) => (n === 'shotOut' ? ['carry', w] : [n, w]));
    // frequency effects (0.4) combine like point effects (14.4): the strongest boost counts in full, the next at half,
    // then a quarter …, capped at ×3; reducing factors multiply. (Fast tempo + through-ball finishing + a counter used to
    // multiply the through ball by ×8.) Short passing: ×2 in build-up, ×1.2 in the final third (it crowded out shots).
    const F = { short: [], long: [], cross: [], through: [], shotOut: [], dribble: [], carry: [], shotIn: [] };
    if (T.passing === 'short') F.short.push(z.row >= 5 ? 1.2 : 2); else if (T.passing === 'long') F.long.push(1.5);   // 0.5.5: ×2 → ×1.5 (alone +0.39 goals a match, 83 long balls carried the counter plan)
    if (T.finishing === 'cross') F.cross.push(2); else if (T.finishing === 'through') F.through.push(2);
    else if (T.finishing === 'long') F.shotOut.push(2); else if (T.finishing === 'dribble') F.dribble.push(2);
    if (T.tempo === 'fast') { F.through.push(2); F.carry.push(2); }
    if (T.creativity === 'high') { F.through.push(1.6); F.dribble.push(1.6); F.shotOut.push(1.4); F.short.push(0.85); }
    else if (T.creativity === 'low') { F.through.push(0.6); F.dribble.push(0.6); F.shotOut.push(0.7); F.short.push(1.25); }
    if (st.counter > 0) { F.through.push(1.5); F.long.push(1.5); F.carry.push(1.5); }
    const mult = {};
    for (const [n, fs] of Object.entries(F)) {
      const up = fs.filter((f) => f > 1).sort((x, y) => y - x); let m = 1, w = 1;
      for (const f of up) { m += (f - 1) * w; w *= 0.5; }
      mult[n] = Math.min(3, m) * fs.filter((f) => f < 1).reduce((x, f) => x * f, 1);
    }
    const [, presD] = nearest(opp(side), h.cur), pres = presD <= 25 ? 'yakin' : presD >= 80 ? 'serbest' : 'orta';
    const abil = { short: h.a.sp, long: h.a.lp, cross: h.a.cro, through: h.a.vis, shotOut: h.a.lon, shotIn: h.a.fin, dribble: h.a.dri, carry: h.a.pac };
    // inverted winger: cuts inside to shoot (2.5)
    const inverted = (h.player.foot === 'L' && rel(side, h.cur).x > PITCH_W / 2) || (h.player.foot === 'R' && rel(side, h.cur).x < PITCH_W / 2);
    const gd = dist(h.cur, goalPt(side));
    const weights = opts.map(([n, w]) => {
      let v;
      // 0.7: a shot from distance and a take-on are the man's own decision, (ability / 70)²: lon 50 shoots from distance
      // half as often as lon 70 and lon 90 1.65× as often (lon ±15 moved the share of long shots by 2 points); and from
      // further out than 22 m it is a rarer choice (a 28 m shot is a speculative one; the edge of the box was a shooting range)
      if (n === 'shotOut') {
        v = Math.trunc((w * Math.round(100 * mult[n]) * abil[n] * abil[n]) / 4900);
        if (gd > 220) v = Math.trunc((v * Math.max(25, 100 - Math.trunc(((gd - 220) * 75) / 80))) / 100);
      } else v = Math.trunc((w * Math.round(100 * mult[n]) * 70) / 100) + Math.trunc((w * abil[n] * 100 * 30) / (70 * 100));
      if (n === 'through' && behindW) v += behindW * 70 + Math.trunc((behindW * h.a.vis * 30) / 70);
      if (wing && inverted && (n === 'shotOut' || n === 'shotIn' || n === 'through')) v = Math.trunc(v * 13 / 10);
      if (wing && inverted && n === 'cross') v = Math.trunc(v * 8 / 10);
      if (wing && n === 'carry') v = Math.trunc((v * (inverted ? 24 : 8) * (50 + h.a.dri)) / 1000 / 1.2);   // 0.7: the inverted winger cuts inside
      // 0.7: the defence adjusts to the danger man: each shot he has had makes the next a little harder to get away (one
      // striker took 55 % of his team's shots, 8+ shots in 17 % of his matches and a hat-trick every fifth match)
      if ((n === 'shotIn' || n === 'shotOut') && h.shotsN) v = Math.trunc((v * Math.max(25, 100 - 15 * heat(h))) / 100);   // 0.7.1: 12 → 15 a shot (the top shooter still took 42 % of his team's shots, real 25–35 %)
      if (wing && !inverted && n === 'cross') v = Math.trunc(v * 12 / 10);
      // 0.6: an instruction to cross is still played by the man: a poor crosser crosses less (×0.6 at 20) and a fine one more
      // (×1.2 at 95); closed down within 2.5 m he cannot set himself for it (×0.75). A crossing 20 winger used to cross 19
      // times a match, 90 % of them wasted, as often as a crossing 95 one
      if (n === 'cross') v = Math.trunc((v * (40 + Math.trunc((h.a.cro * 85) / 99))) / 100 * (pres === 'yakin' ? 0.75 : 1));
      // Patch 1 — pressure on the ball: a man closed down (≤ 2.5 m) cannot run with it or set himself for a shot, he
      // plays it or takes his man on; a man with time (≥ 8 m free) carries into the space and shoots from distance
      if (pres === 'yakin') v = Math.trunc(v * ({ carry: 0.55, shotOut: 0.7, shotIn: 0.85, dribble: 1.3, through: 1.1 }[n] ?? 1));
      else if (pres === 'serbest') v = Math.trunc(v * ({ carry: 1.3, shotOut: 1.15, through: 1.15, dribble: 0.7, shotIn: 2 }[n] ?? 1));
      else if (n === 'shotIn') v = Math.trunc((v * 14) / 10);   // 0.7: free in the box he shoots (×2 at 8 m free, ×1.4 with a man 2.5–8 m off)
      return v;
    });
    return opts[pickWeighted(rng, weights)][0];
  }

  function passTargets(side, h, kind) {
    const T = tac(side); const hr = rel(side, h.cur);
    const dirSide = dirOf(T);
    // Under pressure, look for a free receiver through a clear passing lane.
    const pressed = kind === 'short' && !st.counter && hr.y < PITCH_L / 2 && nearest(opp(side), h.cur)[1] <= 25;
    const cre = T.creativity === 'high' ? 1 : T.creativity === 'low' ? -1 : 0;
    const out = [];
    for (const m of active(side)) {
      if (m === h) continue;
      const d = dist(m.cur, h.cur); const mr = rel(side, m.cur);
      if (kind === 'short' && (d < 40 || d > 320)) continue;   // 0.7: 28 → 32 m (a firm ball into a forward's feet)
      if (kind === 'long' && (d < 250 || d > 550)) continue;
      // Patch 1 — passing lane: an opponent standing on the line of the pass makes that option much less attractive
      // (the choice ignored lanes before; only the outcome did — so blocked passes were chosen and cut out)
      let lane = 1e18; for (const o of active(opp(side))) if (o.mevki !== 'GK') lane = Math.min(lane, segDist2(o.cur, h.cur, m.cur));
      lane = isqrt(lane);
      const laneF = lane < 15 ? 0.4 : lane < 30 ? 0.7 : lane < 50 ? 0.9 : 1;
      if (m.mevki === 'GK' && hr.y > PITCH_L / 2) continue;
      const [, od] = nearest(opp(side), m.cur);
      // 0.7.1: in the other half a man with good positioning has found space between the lines (±15 posn ≈ ±1.5 m free)
      const open = clamp(od + (mr.y > PITCH_L / 2 ? m.a.posn - 70 : 0), 0, 100);
      let fwd = mr.y - hr.y; fwd = T.tempo === 'patient' ? Math.trunc((fwd * 3) / 4) : T.tempo === 'fast' ? fwd * 2 : fwd;
      // creativity: free play values forward runs over free space (riskier passes), disciplined play the opposite
      const openW = cre > 0 ? 2 : cre < 0 ? 4 : 3;
      const fwdW = cre > 0 ? Math.trunc(fwd * 3 / 2) : cre < 0 ? Math.trunc(fwd / 2) : fwd;
      let w = 100 + open * openW + clamp(fwdW, -150, 300);
      if (m.shotsN && mr.y > 4 * ROW_L) w = Math.trunc((w * Math.max(35, 100 - 10 * heat(m))) / 100);   // 0.7: marked tighter (0.7.1: 7 → 10 a shot, at least 35 %)
      // 0.7: the final ball: from within ~32 m of goal the passer looks for the man in a shooting position (free, ≤ 24 m
      // out), a cut-back or a square ball included, not only for the man furthest forward
      if (kind === 'short' && hr.y > 4 * ROW_L + 30) { const gd = dist(mr, { x: PITCH_W / 2, y: PITCH_L }); if (gd < 240 && open >= 30) w += Math.trunc(((240 - gd) * 3) / 2); }
      if (dirSide && onDirSide(dirSide, Math.sign(mr.x - PITCH_W / 2)) && Math.abs(mr.x - PITCH_W / 2) > COL_W / 2) w = Math.trunc(w * (Math.abs(mr.x - PITCH_W / 2) > COL_W * 3 / 2 ? 55 : 30) / 10);   // 0.5: the touchline lanes most of all
      if (dirSide === 'centre' && Math.abs(mr.x - PITCH_W / 2) <= COL_W) w *= 2;  // centre: the middle corridor
      // vision: better passers favour open, forward options (4.2)
      w = Math.trunc((w * (50 + h.a.vis)) / 100) + (open > 40 ? Math.trunc(h.a.vis) : 0);
      if (pressed) {
        // Actual separation matters for the first touch, even for a well-positioned player.
        const progress = clamp(mr.y - hr.y, 0, 150);
        const space = Math.trunc(clamp(od - 30, 0, 35) * progress / 150);
        const laneRisk = Math.max(0, 25 - lane);
        const read = clamp(h.a.vis, 0, 100);
        w = Math.trunc(w * (10000 + read * (space - laneRisk)) / 10000);
      }
      // a plan that asks for a corridor still plays into it when the lane is tight (retain some preference while respecting blockers)
      const istenen = dirSide && dirSide !== 'centre' && onDirSide(dirSide, Math.sign(mr.x - PITCH_W / 2)) && Math.abs(mr.x - PITCH_W / 2) > COL_W / 2;
      // … and a wings plan commits fewer men centrally, so its central lanes are more crowded (lane counts twice)
      out.push([m, Math.max(5, Math.trunc(w * (istenen ? (1 + 2 * laneF) / 3 : dirSide === 'wings' ? laneF * laneF : laneF)))]);
    }
    return out;
  }

  function interceptRun(side, passer, from, to, S, kindName) {
    const ds = opp(side);
    const cands = active(ds).filter(p => p.mevki !== 'GK').map(p => ({ p, d: segDist(p.cur, from, to) })).filter(o => o.d < 100).sort((a, b) => a.d - b.d).slice(0, 2);
    for (const { p, d } of cands) {
      const pts = defPoints(ds, p.cur, 'intercept');
      // a disciplined team keeps its shape without the ball: passing lanes are better covered
      const shape = tac(ds).creativity === 'low' ? CRE_SHAPE_B : 0;
      const pI = Math.trunc((prob(weighted(p.a, W.intercept), S, K.duel, REF.interceptB - pts * PT - shape - (kindName === 'through' ? 300 : 0) /* 0.4: through balls are easier to read */) * (100 - d)) / 100);
      if (rng.roll() < pI) { duel(p, passer, pI); log('intercept', ds, p, { from: passer.player.id, kind: kindName }); return p; }
    }
    return null;
  }

  function control(side, receiver) {
    const ds = opp(side); const [d, dd] = nearest(ds, receiver.cur);
    if (!d || dd > 30) return true;
    const pts = defPoints(ds, receiver.cur, 'press');
    const pC = prob(weighted(receiver.a, W.control), weighted(d.a, W.tackler), K.duel, pts * PT);
    if (rng.roll() < pC) { duel(receiver, d, pC); if (foulCheck(d, receiver, receiver.cur, 'press')) return 'foul'; return true; }
    duel(d, receiver, 10000 - pC);
    log('lost_control', side, receiver, { by: d.player.id });
    setPoss(ds, d, receiver.cur, 'won');
    return false;
  }

  // A settled block across the shot lane: play back or square to a free
  // supporting player. Keep the shot if the outlet itself is covered.
  function recycle(side, h) {
    const goal = goalPt(side), at = rel(side, h.cur);
    if (dist(h.cur, goal) < 130) return null;
    const opposition = active(opp(side));
    const defenders = opposition.filter(p => p.mevki !== 'GK' && rel(side, p.cur).y > at.y);
    // A crowded box alone does not close a shot. Check the actual cone
    // between the posts (7.32 m), allowing half a metre for the blocker.
    if (defenders.length < 5) return null;
    const depth = PITCH_L - at.y;
    const blocked = defenders.some(p => {
      const r = rel(side, p.cur), forward = r.y - at.y;
      const offset = Math.abs((r.x - at.x) * depth - (PITCH_W / 2 - at.x) * forward);
      return offset * 10 <= 366 * forward + 50 * depth;
    });
    if (!blocked) return null;
    // Support depends on the available passing lanes, not the team's line setting.
    const outlets = passTargets(side, h, 'short').filter(([m]) =>
      rel(side, m.cur).y <= at.y && nearest(opp(side), m.cur)[1] >= 35 &&
      !opposition.some(o => segDist(o.cur, h.cur, m.cur) < 15));
    return outlets.length ? outlets : null;
  }

  function pass(side, h, kind, cands = passTargets(side, h, kind)) {
    if (!cands.length) return dribbleOrCarry(side, h, 'carry');
    const m = cands[pickWeighted(rng, cands.map(c => c[1]))][0];
    const d = dist(m.cur, h.cur);
    const S = weighted(h.a, kind === 'long' ? W.long : W.short);
    // crowded receiving zone: each opponent within 8 m of the target makes the pass harder (situation → B, not D)
    const crowd = active(opp(side)).filter(o => o.mevki !== 'GK' && dist(o.cur, m.cur) < 80).length;
    const B = (kind === 'long' ? REF.longB + Math.max(0, d - 300) * 2 : REF.shortB + Math.max(0, d - 100) * 3) + crowd * 260
      // 0.5: in the opponent's half a pass is played against their defence's quality, not a fixed bar
      + (rel(side, m.cur).y > PITCH_L / 2 ? Math.trunc((defQ(opp(side)) - 850) * (kind === 'long' ? 4 : 6) / 10 * (kind === 'long' ? K.long : K.short) / 10) : 0)
      // 0.10: a side that settles after winning the ball keeps it more safely for four actions; a counter is no longer also the
      // safer way to pass (0.5: −250). 'Counter' was worth 0.38 goals a match more than 'settled' and cost nothing
      + closedB(side, m.cur) - (st.counter > 0 ? 120 : st.chain < 5 && tac(side).onWin !== 'counter' ? 300 : 0)
      + (rel(side, m.cur).y >= 5 * ROW_L ? 200 : 0);   // 0.5: the last 30 m are the most crowded part of the pitch
    // creativity: free play forces the ball into tighter windows (harder passes); disciplined play picks the safe one
    // short passing (0.4): combination play is more accurate (it had a frequency effect and no benefit at all)
    const creB = (tac(side).creativity === 'high' ? CRE_PASS_B : tac(side).creativity === 'low' ? -CRE_SAFE_B : 0) - (kind !== 'long' && tac(side).passing === 'short' ? 120 : 0)   // 0.5: 250 → 120 (base short passing got more accurate)
      + (tac(side).tempo === 'fast' ? 150 : tac(side).tempo === 'patient' ? -150 : 0);   // 0.5.4: a rushed pass misses more, a patient one less
    // 0.10: a corridor chosen before the match is expected: passes into it are read (every direction beat 'balanced')
    const dir = dirOf(tac(side)), mx = rel(side, m.cur).x - PITCH_W / 2;
    const expected = dir && (dir === 'centre' ? Math.abs(mx) <= COL_W : onDirSide(dir, Math.sign(mx)) && Math.abs(mx) > COL_W / 2) ? 220 : 0;
    const pOk = prob(S, kind === 'long' ? REF.longFixed : REF.shortFixed, kind === 'long' ? K.long : K.short, B + creB + expected);
    stats[side].passes++; if (kind === 'long') stats[side].longPasses++;
    advance(kind === 'long' ? durOf(30, 50, Math.trunc((d - 250) / 3), side) : durOf(20, 40, Math.trunc((d - 40) / 2.4), side));
    const from = { ...h.cur };
    // a flank attack is the ball played into a wide lane of the final third from outside the box (0.5: passes inside the box no longer count)
    const zr = zoneOf(side, m.cur); if (zr.row >= 5 && zoneOf(side, h.cur).row < 6) { if (zr.col >= 3) stats[side].rightCorridorAttacks++; else if (zr.col <= 1) stats[side].leftCorridorAttacks++; }
    if (rng.roll() >= pOk) {
      // inaccurate: nearest opponent to the target picks it up
      log('pass_bad', side, h, { to: m.player.id, kind, p: pOk }); rate(h, -Math.trunc(pOk / 80));   // 0.7: an easy pass lost costs most
      const rr = rng.int(100);
      if (rr < 35) { // out of play: throw-in for the opponent (16.11)
        const mr = rel(side, m.cur); const tp = toAbs(side, { x: mr.x < PITCH_W / 2 ? 5 : PITCH_W - 5, y: mr.y });
        advance(120); st.ball = tp; layout(); const [o] = nearest(opp(side), tp); return setPoss(opp(side), o, tp, 'throw');
      }
      if (rr < 70) return looseBall(side, m.cur);
      const [o] = nearest(opp(side), m.cur);
      setPoss(opp(side), o, m.cur, 'loose'); return;
    }
    const thief = interceptRun(side, h, from, m.cur, S, kind);
    if (thief) { setPoss(opp(side), thief, thief.cur, 'intercept'); return; }
    stats[side].passesOk++; if (kind === 'long') stats[side].longOk++; rate(h, Math.trunc((10000 - pOk) / 60));   // a hard one found earns most
    st.lastPasser = h; st.ball = { ...m.cur };
    log('pass', side, h, { to: m.player.id, kind });
    if (kind === 'long' && rng.int(2)) { // aerial reception
      const [df, dd] = nearest(opp(side), m.cur);
      if (df && dd < 40) {
        const pA = prob(weighted(m.a, W.air), weighted(df.a, W.air), K.air, -(m.player.height - df.player.height) * 14);
        stats[side].aerials++;
        if (rng.roll() >= pA) { log('aerial', opp(side), df, { vs: m.player.id }); return secondBall(opp(side), 'clear', m.cur, false, df); }
        stats[side].aerialsWon++;
      }
    }
    st.holder = m;
    const c = control(side, m); if (c !== true) return;
  }

  function dribbleOrCarry(side, h, kind) {
    const ds = opp(side); const [d, dd] = nearest(ds, h.cur, st.beaten);
    const goal = goalPt(side);
    const stepTo = (len) => {
      // 0.7: he runs at goal but keeps half his width (a wide man no longer runs straight at the middle of the goal: every
      // shot came from the middle of the pitch)
      const aim = { x: goal.x + Math.trunc(((h.cur.x - goal.x) * 55) / 100), y: goal.y };
      const gd = Math.max(1, dist(h.cur, aim)); let drift = rng.int(61) - 30;
      // 0.5: a wings plan carries the ball out towards the nearer touchline
      if (dirOf(tac(side)) === 'wings') drift += (h.cur.x < PITCH_W / 2 ? -1 : 1) * 75;
      const p = { x: clamp(h.cur.x + Math.trunc(((aim.x - h.cur.x) * len) / gd) + drift, 10, PITCH_W - 10), y: clamp(h.cur.y + Math.trunc(((aim.y - h.cur.y) * len) / gd), 10, PITCH_L - 10) };
      // 0.5: nobody runs the ball into the six-yard box: centrally a run stops around the penalty spot, wide near the byline
      const r = rel(side, p), lim = Math.abs(r.x - PITCH_W / 2) < 120 ? PITCH_L - 95 : PITCH_L - 25;
      return r.y > lim ? toAbs(side, { x: r.x, y: lim }) : p;
    };
    // 0.5: a carry is not a take-on: unless a defender is right on him (≤ 2.5 m) he runs with the ball, and only part of
    // the time does a defender 2.5–5 m away step in (take-ons were 43 a team a match, about 16 in real football)
    const engage = dd <= 25 || (dd <= 50 && rng.int(100) < 40);
    if (!d || (kind === 'carry' && !engage)) {
      // 0.7: he runs into the space in front of him (6–22 m, was 6–10 m; on a break from his own half up to 33 m) at 4–7 m/s
      // with the ball (was ~2 m/s)
      const dest = stepTo(dd > 150 ? (st.counter > 0 && st.deep ? 330 : 220) : dd > 80 ? 150 : dd > 50 ? 100 : 60);
      // Check the full run in decimetres. Stop short of the first defender in the lane.
      let fraction = 1;
      const dx = dest.x - h.cur.x, dy = dest.y - h.cur.y;
      const length = Math.max(1, dist(h.cur, dest));
      for (const marker of active(ds)) {
        if (marker === st.beaten || marker.mevki === 'GK') continue;
        const along = ((marker.cur.x - h.cur.x) * dx + (marker.cur.y - h.cur.y) * dy) / length;
        if (along > 0 && segDist(marker.cur, h.cur, dest) < 15)
          fraction = Math.min(fraction, Math.max(0, along - 15) / length);
      }
      const next = { x: h.cur.x + Math.trunc(dx * fraction), y: h.cur.y + Math.trunc(dy * fraction) };
      const v = 40 + Math.trunc((30 * h.a.pac) / 99);
      advance(clamp(Math.trunc((dist(h.cur, next) * 10) / v), 12, 60));
      h.cur = next; st.ball = { ...next }; log('carry', side, h); return;
    }
    stats[side].dribbles++;
    const second = active(ds).some(p => p !== d && p.mevki !== 'GK' && dist(p.cur, h.cur) < 60) ? 300 : 0;
    const pts = defPoints(ds, h.cur, 'tackle');
    const wide = zoneOf(side, h.cur).row <= 4;
    const Wc = wide ? W.carrier : { dri: 70, pac: 20, str: 10 };
    const pW = prob(weighted(h.a, Wc), weighted(d.a, W.tackler), K.duel, second + pts * PT);
    advance(durOf(20, 40, 50, side));
    if (rng.roll() < pW) {
      duel(h, d, pW);
      if (foulCheck(d, h, h.cur, 'tackle')) return;
      stats[side].dribblesOk++; h.cur = stepTo(70); st.ball = { ...h.cur }; st.beaten = d; log('dribble', side, h, { past: d.player.id, p: pW });
      // 0.5: past his man inside the box, close in: he shoots (the run stops at the penalty spot now, it is not walked in)
      const zz = zoneOf(side, h.cur);
      if (zz.row === 6 && zz.col >= 1 && zz.col <= 3 && dist(h.cur, goal) < 140) { advance(durOf(10, 20, 50, side)); shoot(side, h, 'in', h.cur); }
      return;
    }
    duel(d, h, 10000 - pW);
    log('tackle', ds, d, { on: h.player.id, p: pW });
    setPoss(ds, d, h.cur, 'tackle');
  }

  const CLEAN_THROUGH = 40;   // % of the won races that leave the runner clean through (0.7.1; 0.10: 50 → 40, 1v1s were 26 % of goals, real ~15 %)
  function throughBall(side, h) {
    const ds = opp(side); stats[side].throughs++;
    const hr = rel(side, h.cur);
    const runners = active(side).filter(m => m !== h && ['ST', 'LW', 'RW', 'AM', 'LM', 'RM', 'CM'].includes(m.mevki) && rel(side, m.cur).y > hr.y);
    if (!runners.length) return pass(side, h, 'short');
    // 0.5: the runner is a weighted pick (pace + movement, squared), not always the quickest man
    // 0.7: pace + movement counts once, not squared, and a man already through on goal more than once is watched (the
    // quickest striker got nearly every run: 1v1s were 16 % of all shots, real ~7 %)
    const rw = runners.map(m => { const v = m.a.pac + m.a.posn; return Math.trunc(v * 10 * (['LW', 'RW', 'LM', 'RM'].includes(m.mevki) ? 1.15 : m.mevki === 'CM' ? 0.35 : 1) * Math.max(0.4, 1 - 0.12 * heat(m))); });   // wide men run in behind too; a midfielder's late run now and then
    const run = runners[pickWeighted(rng, rw)];
    // defensive line = second-last defender (5.6)
    const defY = active(ds).map(p => rel(side, p.cur).y).sort((a, b) => b - a);
    const lineY = defY[1] ?? PITCH_L;
    const runRel = rel(side, run.cur);
    advance(durOf(20, 40, 60, side));
    if (runRel.y >= PITCH_L / 2) {
      const timing = weighted(run.a, { posn: 70 }) * 7 / 10 + weighted(h.a, { vis: 30 }) * 3 / 10; // ×10
      const mag = clamp(15 - Math.trunc((timing * 135) / 9900), 1, 15); // 99 → 1.5 dm … 1 → 15 dm
      const e = rng.int(4 * mag + 1) - 2 * mag; // early (+) or late (−)
      // 0.5: the trap: a high line catches runners who are only a little early, a deep line hardly ever plays offside
      const late = st.counter > 0 && st.deep ? 8 : tac(ds).line === 'high' ? 2 : tac(ds).line === 'low' ? 6 : 4;   // 0.10: on a break the line is not set, 8; high 0 → 2 (every early run was caught). 0.7: 6 / 3 → 4 / 2 (offsides 1.2 a team, real ~2); 0.7.1: → 6 / 4 (with twice the balls in behind they were 3.0)
      if (e > late) { stats[side].offsides++; log('offside', side, run, { by: e }); st.ball = toAbs(side, { x: runRel.x, y: lineY }); return freeKickRestart(ds); }
    }
    const S = weighted(h.a, { vis: 50, ...(dist(run.cur, h.cur) > 250 ? { lp: 50 } : { sp: 50 }) });
    // 0.5: a wide runner bends his run in towards goal
    const target = toAbs(side, { x: runRel.x + Math.trunc(((PITCH_W / 2 - runRel.x) * 45) / 100), y: clamp(lineY + 100, 0, PITCH_L - 60) });
    const thief = interceptRun(side, h, h.cur, target, S, 'through');
    if (thief) { setPoss(ds, thief, thief.cur, 'intercept'); return; }
    // keeper rush vs high line (16.9)
    const dT = tac(ds);
    const gk = keeper(ds);
    if (dT.line === 'high' && rng.roll() < 3500) {
      const pK = prob(weighted(gk.a, W.gkRush), weighted(run.a, { pac: 100 }), K.duel, 0);
      if (rng.roll() < pK) { log('keeper_rush', ds, gk, { on: run.player.id }); return gkBall(ds); }
    }
    const [chaser] = nearest(ds, target);
    const linePts = combineTactics([dT.line === 'high' ? 15 : dT.line === 'low' ? -15 : 0]);
    const pR = prob(weighted(run.a, W.runner), weighted(chaser.a, W.chaser), K.duel, -linePts * PT);
    const rr = rng.roll();
    if (rr < pR) {
      duel(run, chaser, pR);
      // 0.7.1: the ball is played first, then the chaser brings him down where he collects it (the foul used to be logged
      // before the pass: on screen the ball was still at the passer's feet and the free kick was shot from there)
      stats[side].throughsOk++; run.cur = target; st.ball = { ...target }; st.lastPasser = h;
      log('through', side, h, { to: run.player.id, p: pR });
      if (foulCheck(chaser, run, target, 'race')) return;
      // 0.5: clean through he runs on into the box before he shoots (behind a high line the ball is collected 35–40 m
      // out; shooting from there made a through ball against a high line almost worthless)
      const tr = rel(side, target);
      const at = tr.y < PITCH_L - 150 ? toAbs(side, { x: tr.x + Math.trunc(((PITCH_W / 2 - tr.x) * 40) / 100), y: PITCH_L - 130 - rng.int(40) }) : target;
      if (at !== target) { advance(durOf(20, 40, 50, side)); run.cur = at; st.ball = { ...at }; }
      // 0.7.1: only a race won by a distance leaves him alone with the keeper; otherwise the chaser is at his shoulder and
      // he has to make something of it in the box (shoot under pressure, lay it off, take him on). Every through ball
      // that came off was a 1v1: they were 16 % of all shots and a third of the goals (real ~7 % / ~15 %)
      if (rr >= Math.trunc((pR * CLEAN_THROUGH) / 100)) {
        const ar = rel(side, at);
        chaser.cur = toAbs(side, { x: ar.x + (ar.x < PITCH_W / 2 ? 12 : -12), y: Math.min(PITCH_L - 20, ar.y + 12) });
        // most of the time he gets the shot away with the man on him (blocked more often, harder to place); otherwise play goes on
        if (rng.int(10) < 6) return shoot(side, run, 'in', at);
        st.holder = run; st.restart = null;
        return;
      }
      return shoot(side, run, 'one', at);
    }
    duel(chaser, run, 10000 - pR);
    log('chase_lost', ds, chaser, { on: run.player.id });
    setPoss(ds, chaser, target, 'chase');
  }
  function looseBall(side, pt) {
    st.ball = { ...pt }; advance(20); layout();
    const [a, da] = nearest(side, pt); const [d, dd] = nearest(opp(side), pt);
    const pA = prob(weighted(a.a, W.runner), weighted(d.a, W.chaser), K.duel, (da - dd) * 15);
    if (rng.roll() < pA) { log('loose_ball', side, a); return setPoss(side, a, pt, 'loose'); }
    log('loose_ball', opp(side), d); return setPoss(opp(side), d, pt, 'loose');
  }
  function freeKickRestart(side) { advance(150); const [p] = nearest(side, st.ball); setPoss(side, p, st.ball, 'freekick'); }

  function pressCheck(side, h) {
    const ds = opp(side); const T = tac(ds); const [d, dd] = nearest(ds, h.cur);
    if (!d || dd > 80 || h.mevki === 'GK' && T.press !== 'high') return false;
    const hr = rel(side, h.cur);
    // 0.10: a ball played back is a cue only when his own team-mate played it. The last passer could still be an opponent from
    // before the turnover, so every side, a low block too, counter-pressed unasked (41–44 % of all cues)
    const back = st.lastPasser?.cur && teams[side].players.includes(st.lastPasser) && rel(side, st.lastPasser.cur).y > hr.y + 50;
    const trigger = hr.x < 60 || hr.x > PITCH_W - 60 || back;
    // 0.7: high 7500 / 3000 → 5500 / 2000 (a high press went in 97 times a match, a balanced side 49)
    let p = trigger ? (T.press === 'high' ? 5500 : T.press === 'low' ? 1500 : 4000) : (T.press === 'high' ? 2000 : T.press === 'low' ? 0 : 1000);
    // 0.5: a team that goes long early gives the press less to press (it bypasses it)
    if (tac(side).passing === 'long') p = Math.trunc(p * 8 / 10);
    // 0.5: a high press tires: from the 65th minute (0.5.5: 75th) it triggers less often and loses its extra man
    const tired = T.press === 'high' && clock() > 45000;   // 0.5.5: from the 75th minute (was 65th: high press was the weakest plan)
    if (tired) p = Math.trunc(p * 6 / 10);
    if (rng.roll() >= p) return false;
    stats[ds].presses++;
    d.cur = { x: Math.trunc((d.cur.x + h.cur.x) / 2), y: Math.trunc((d.cur.y + h.cur.y) / 2) };
    // 0.5: building up short in your own half against a high press is where the press wins the ball (it never did)
    const second = (T.press === 'high' && !tired ? 100 : 0) + (T.press === 'high' && tac(side).passing === 'short' && hr.y < PITCH_L / 2 ? 350 : 0);   // 0.7: extra man 300 → 100
    const pts = defPoints(ds, h.cur, 'press');
    const pC = prob(weighted(h.a, W.control), weighted(d.a, W.tackler), K.duel, second + pts * PT);
    advance(15);
    if (rng.roll() < pC) {   // a beaten presser leaves space behind him (6.2)
      duel(h, d, pC); st.beaten = d;
      if (foulCheck(d, h, h.cur, 'press')) return true;
      // 0.7: a high press beaten in his own half leaves the pitch open behind it: his next action is a break (a beaten press
      // cost nothing: pressing high was a free bet)
      if (T.press === 'high' && hr.y < PITCH_L / 2) { st.counter = Math.max(st.counter, 1); st.deep = true; }
      return false;
    }
    duel(d, h, 10000 - pC);
    // pressing carries a foul risk even when the presser gets the ball: he arrives at speed (user decision 2026-11-20)
    const sertP = T.tackling === 'hard' ? 200 : T.tackling === 'careful' ? 55 : 100;
    // 0.10: a booked man holds back here too, as in foulCheck: two thirds of all red cards were second yellows from this line
    const rush = Math.trunc(((T.press === 'high' ? 1100 : T.press === 'low' ? 300 : 600) * sertP * (d.yellow ? 25 : 100)) / 10000);
    if (rng.roll() < rush) return foulCheck(d, h, h.cur, 'press', true);
    stats[ds].pressWins++;
    log('press_win', ds, d, { on: h.player.id, p: pC });
    setPoss(ds, d, h.cur, 'press');
    // 0.5.4: a ball won by the press in the opponent's half catches them turned (gegenpress): at least two counter
    // actions whatever the plan. High press was the weakest plan (its wins gave nothing a normal tackle did not)
    if (rel(ds, h.cur).y >= PITCH_L / 2 && st.poss === ds) st.counter = Math.max(st.counter, 3);
    return true;
  }

  // ---------- main loop ----------
  // 0.7: stoppage time. At 45:00 and 90:00 the fourth official shows whole minutes for that half's goals, cards and
  // penalties, a little for treatment and (second half) the substitutions; play goes on until they are played. Before,
  // a half ended at 45:00 with the action running (first half +7 s, match +8 s on average)
  const tally = () => stats.reduce((n, x) => ({ g: n.g + x.goals, c: n.c + x.yellows + x.reds, p: n.p + x.penalties }), { g: 0, c: 0, p: 0 });
  let mark = tally(), added = -1;
  const stoppage = (h) => {
    const now = tally(), sec = (h === 1 ? 20 + rng.int(60) : 100 + rng.int(90)) + (now.g - mark.g) * 30 + (now.c - mark.c) * 15 + (now.p - mark.p) * 30;
    return clamp(Math.round(sec / 60), h === 1 ? 1 : 2, h === 1 ? 4 : 7) * 600;
  };
  kickoff(0);
  let guard = 0;
  while (guard++ < 20000) {
    const regEnd = half === 1 ? HALF : END;
    if (added < 0 && clock() >= regEnd) { added = stoppage(half); log('added_time', null, null, { min: added / 600 }); }
    if (added >= 0 && clock() >= regEnd + added) {
      if (half === 2) break;
      // the second half kicks off a tenth of a second after the whistle, so every event after half_time is later than it
      half = 2; log('half_time', null, null); t += 1; secondFrom = t; added = -1; mark = tally(); kickoff(1); continue;
    }
    layout();
    const side = st.poss, h = st.holder;
    if (!h || h.off) { gkBall(side); continue; }
    st.ball = { ...h.cur };   // 0.5.2: the ball is where the man on it is
    if (!st.restart && pressCheck(side, h)) continue;
    const z = zoneOf(side, h.cur);
    const choice = chooseAction(side, h);
    const outlets = choice === 'shotIn' || choice === 'shotOut' ? recycle(side, h) : null;
    const action = outlets ? 'short' : choice;
    st.restart = null;
    st.lastAction = action;
    const attack = stats[side].attacks;
    st.chain++;
    switch (action) {
      case 'short': case 'long': pass(side, h, action, outlets ?? undefined); break;
      case 'carry': case 'dribble': dribbleOrCarry(side, h, action); break;
      case 'cross': runCross(side, h, 'open'); break;
      case 'through': throughBall(side, h); break;
      case 'shotIn': {
        advance(durOf(20, 40, 50, side));
        // 0.5: a wide man cuts inside before he shoots (he does not shoot from the byline)
        if (z.col === 0 || z.col === 4) { h.cur = { x: h.cur.x + Math.trunc(((PITCH_W / 2 - h.cur.x) * 50) / 100), y: h.cur.y }; st.ball = { ...h.cur }; }
        shoot(side, h, zoneOf(side, h.cur).row === 6 ? 'in' : 'out', h.cur); break;
      }
      case 'shotOut': advance(durOf(20, 40, 50, side)); shoot(side, h, 'out', h.cur); break;
    }
    // Resolve the entire action on the break. A turnover (even with an immediate
    // recovery) starts a fresh attack with its own counter budget.
    if (st.poss === side && stats[side].attacks === attack && st.counter > 0) st.counter--;
  }
  log('full_time', null, null);
  // 0.7: the result and a clean sheet (the man of the match comes from the winners far more often than not)
  teams.forEach((tm, s) => tm.players.forEach((p) => {
    const d = stats[s].goals - stats[1 - s].goals; rate(p, d > 0 ? 200 : d < 0 ? -200 : 0);
    if (!stats[1 - s].goals && !p.off) rate(p, p.mevki === 'GK' ? 300 : DEF_LINE.has(p.mevki) ? 200 : p.mevki === 'DM' ? 80 : 0);
  }));
  const ratings = teams.map(tm => tm.players.map(p => ({ id: p.player.id, slot: p.slot, rating: Math.round(clamp(p.rating, 3000, 10000) / 10) / 100 })));
  const all = ratings.flatMap((r, side) => r.map(x => ({ ...x, side })));
  const winSide = stats[0].goals === stats[1].goals ? -1 : stats[0].goals > stats[1].goals ? 0 : 1;
  const motm = all.sort((a, b) => b.rating - a.rating || (b.side === winSide) - (a.side === winSide))[0];
  log('ratings', null, null, { motm: motm.id });
  const digest = hash(JSON.stringify(events));
  return { engine: ENGINE_VERSION, seed, score: [stats[0].goals, stats[1].goals], stats, events, digest, ratings, motm,
    teams: teams.map(tm => ({ name: tm.name, formation: tm.formation, tactic: tm.tactic, chemistry: tm.players.map(p => [p.player.id, p.chem]),
      lineup: tm.players.map(p => ({ id: p.player.id, slot: p.slot, mevki: p.mevki })) })),
    ...(wantFrames ? { frames, pitch: { w: PITCH_W, l: PITCH_L } } : {}) };
}
