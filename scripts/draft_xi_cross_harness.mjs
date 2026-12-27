// Draft XI — verification harness for the cross duel (engine 0.6, draft-xi/engine/cross-duel.mjs).
//
// Proves, headless, that a cross is decided by the people in it and that the 2D screen shows the cross the engine
// decided:
//   1. ability ladders   one thing changed at a time, same seeds, same tactics, same opponents:
//                          crossing 20 ↔ 95 · defenders' heading 20 ↔ 95 · defenders' marking + positioning
//                          (anticipation) 20 ↔ 95 · keeper's aerial command (ghd, gpos) 20 ↔ 95 · line low ↔ high
//                        each must move its own numbers the right way (asserted)
//   2. balance           100 matches of mixed teams and plans: goals, shots, corners, cross accuracy, header share,
//                        keeper claims, all inside real-football bands (asserted)
//   3. telemetry         every counter the engine reports is recounted from its own event log (asserted equal), the
//                        same seed gives the same digest, each half is played to the stoppage time shown and no further
//                        than the action under way
//   4. visual parity     the highlights are played through the page's director + tactics + physics: every engine
//                        delivery is flown to the engine's landing point (or cut-out point), in the engine's time,
//                        at the engine's height; the man who meets it is there; nobody moves faster than a sprinter;
//                        and a crossing-95 delivery looks different (whipped, quicker) from a crossing-20 one
// Usage: node scripts/draft_xi_cross_harness.mjs [--quick] [--json]
import assert from 'node:assert/strict';
import { simulateMatch, ENGINE_VERSION } from '../draft-xi/engine/match.mjs';
import { CROSS_BALANCE } from '../draft-xi/engine/cross-duel.mjs';
import { SQUADS, BY_ID } from '../draft-xi/engine/sample-players.mjs';
import { HAVUZ, HAVUZ_BY_ID } from '../draft-xi/data/havuz-neon.mjs';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { planTaktik, PLANLAR } from '../draft-xi/ui/ortak.mjs';
import { buildState, highlights } from '../draft-xi/ui/mac/durum.mjs';
import { makeBody, makeBall, stepBody, stepBall, separate, DT } from '../draft-xi/ui/mac/fizik.mjs';
import { basePositions } from '../draft-xi/ui/mac/taktik.mjs';
import { fromRel, fromEngine, MX, MY } from '../draft-xi/ui/mac/saha.mjs';
import { createDirector } from '../draft-xi/ui/mac/yonetmen.mjs';

const QUICK = process.argv.includes('--quick'), JSON_OUT = process.argv.includes('--json');
// the crossing 20 ↔ 95 look is compared over more matches: two gave 9 / 18 open-play crosses, and the medians moved
// by a metre a second with where the men stood (17.1 / 17.1 m/s; over six 16.7 / 17.9)
const N = QUICK ? 50 : 150, NB = 100, NV = QUICK ? 2 : 5, NVC = QUICK ? 6 : 8;
const out = { engine: ENGINE_VERSION, ladders: {}, balance: {}, telemetry: {}, visual: {} };
const say = (...a) => { if (!JSON_OUT) console.log(...a); };

// ── 1. ability ladders ──
const squad = (k, tweak) => ({ name: SQUADS[k].name, formation: SQUADS[k].formation,
  players: Object.fromEntries(Object.entries(SQUADS[k].slots).map(([s, id]) => { const p = BY_ID[id]; return [s, tweak ? tweak(p) : p]; })) });
const outfield = (attrs) => (p) => (p.positions.includes('GK') ? p : { ...p, attrs: { ...p.attrs, ...attrs } });
const keeperA = (attrs) => (p) => (p.positions.includes('GK') ? { ...p, attrs: { ...p.attrs, ...attrs } } : p);
const DEFS = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB', 'DM']);
const defenders = (attrs) => (p) => (p.positions.some((m) => DEFS.has(m)) ? { ...p, attrs: { ...p.attrs, ...attrs } } : p);

function measure(o, n = N) {
  const a = { m: 0, crosses: 0, ok: 0, q: 0, qn: 0, delivered: 0, firstWon: 0, headGoals: 0, claims: 0, punches: 0, cuts: 0, goals: 0, clr: [], apex: 0, eta: 0, fl: 0, whip: 0 };
  for (let i = 0; i < n; i++) {
    const r = simulateMatch({ home: squad('A', o.tH), away: squad('B', o.tA), seed: 9000 + i, tacticHome: o.TH || { finishing: 'cross' }, tacticAway: o.TA, frames: true });
    const s = r.stats[0], d = r.stats[1]; a.m++;
    a.crosses += s.crosses; a.ok += s.crossesOk; a.headGoals += s.headerGoals; a.goals += r.score[0];
    a.claims += d.claims; a.punches += d.punches; a.cuts += d.crossCuts;
    for (const e of r.events) {
      if ((e.type === 'cross' || e.type === 'cross_bad') && e.team === 0 && !e.kind && e.q != null) { a.q += e.q; a.qn++; a.apex += e.apex; a.eta += e.eta; a.fl++; if (e.style === 'whip') a.whip++; }
      if (e.type === 'cross' && e.team === 0) a.delivered++;
      if (e.type === 'aerial' && e.team === 0 && e.won && e.q != null && !e.kind) a.firstWon++;
    }
    r.events.forEach((e, k) => {
      if (e.type === 'clear' && e.team === 1 && e.dest) { const f = r.frames[k]; a.clr.push(Math.hypot(e.dest[0] - f.b[0], e.dest[1] - f.b[1]) / 10); }
    });
  }
  const per = (x) => x / a.m;
  return { crosses: per(a.crosses), acc: a.ok / Math.max(1, a.crosses), q: a.q / Math.max(1, a.qn), firstWon: a.firstWon / Math.max(1, a.delivered),
    headGoals: per(a.headGoals), goals: per(a.goals), claims: per(a.claims + a.punches), cuts: per(a.cuts),
    clear: a.clr.reduce((x, y) => x + y, 0) / Math.max(1, a.clr.length), apex: a.apex / Math.max(1, a.fl) / 10, eta: a.eta / Math.max(1, a.fl) / 10, whip: a.whip / Math.max(1, a.fl) };
}
const f2 = (x) => x.toFixed(2), pc = (x) => (100 * x).toFixed(1) + '%';
const row = (name, m) => `${name.padEnd(32)} orta/m ${f2(m.crosses)} · q ${m.q.toFixed(0)} · isabet ${pc(m.acc)} · ilk temas ${pc(m.firstWon)} · kafa golü/m ${f2(m.headGoals)} · gol/m ${f2(m.goals)} · kaleci alış/m ${f2(m.claims)} · kesme/m ${f2(m.cuts)} · uzaklaştırma ${m.clear.toFixed(1)} m · tepe ${m.apex.toFixed(1)} m · süre ${m.eta.toFixed(2)} sn · falsolu sert ${pc(m.whip)}`;

say(`draft xi cross harness · engine ${ENGINE_VERSION} · ${N} matches per configuration (team A home, finishing = cross)`);
const L = {
  cro20: measure({ tH: outfield({ cro: 20 }) }), cro95: measure({ tH: outfield({ cro: 95 }) }),
  hed20: measure({ tA: defenders({ hed: 20 }) }), hed95: measure({ tA: defenders({ hed: 95 }) }),
  ant20: measure({ tA: defenders({ mar: 20, posn: 20 }) }), ant95: measure({ tA: defenders({ mar: 95, posn: 95 }) }),
  gk20: measure({ tA: keeperA({ ghd: 20, gpos: 20 }) }), gk95: measure({ tA: keeperA({ ghd: 95, gpos: 95 }) }),
  low: measure({ TA: { line: 'low' } }), high: measure({ TA: { line: 'high' } }),
};
const NAMES = { cro20: 'A crossing 20', cro95: 'A crossing 95', hed20: 'B defenders heading 20', hed95: 'B defenders heading 95',
  ant20: 'B defenders marking+posn 20', ant95: 'B defenders marking+posn 95', gk20: 'B keeper ghd+gpos 20', gk95: 'B keeper ghd+gpos 95', low: 'B line low', high: 'B line high' };
for (const [k, m] of Object.entries(L)) say(row(NAMES[k], m));
out.ladders = L;
// the crosser: a good one strikes it better, reaches his man more, crosses more, and his team scores more headers
assert.ok(L.cro95.q - L.cro20.q >= 150, `crossing 95 strikes it better (q ${L.cro20.q.toFixed(0)} → ${L.cro95.q.toFixed(0)})`);
assert.ok(L.cro95.acc - L.cro20.acc >= 0.08, `crossing 95 reaches his man more often (${pc(L.cro20.acc)} → ${pc(L.cro95.acc)})`);
assert.ok(L.cro95.firstWon > L.cro20.firstWon, `a better ball is easier to win in the air (${pc(L.cro20.firstWon)} → ${pc(L.cro95.firstWon)})`);
assert.ok(L.cro95.crosses > L.cro20.crosses * 1.2, `a poor crosser crosses less (${f2(L.cro20.crosses)} → ${f2(L.cro95.crosses)})`);
assert.ok(L.cro95.headGoals > L.cro20.headGoals, `crossing 95 → more header goals (${f2(L.cro20.headGoals)} → ${f2(L.cro95.headGoals)})`);
assert.ok(L.cro95.whip > L.cro20.whip && L.cro95.eta < L.cro20.eta, `a good cross is whipped in, quicker (${pc(L.cro20.whip)}/${L.cro20.eta.toFixed(2)} s → ${pc(L.cro95.whip)}/${L.cro95.eta.toFixed(2)} s)`);
// the defence: heading, anticipation and the keeper each win crosses back
assert.ok(L.hed95.firstWon < L.hed20.firstWon - 0.08, `defenders who head it win the duel (${pc(L.hed20.firstWon)} → ${pc(L.hed95.firstWon)})`);
assert.ok(L.hed95.clear > L.hed20.clear + 1, `…and clear it further (${L.hed20.clear.toFixed(1)} → ${L.hed95.clear.toFixed(1)} m)`);
assert.ok(L.ant95.firstWon < L.ant20.firstWon && L.ant95.cuts > L.ant20.cuts, `defenders who read it get there first and cut more out (${pc(L.ant20.firstWon)}/${f2(L.ant20.cuts)} → ${pc(L.ant95.firstWon)}/${f2(L.ant95.cuts)})`);
assert.ok(L.gk95.claims > L.gk20.claims * 1.5, `a commanding keeper comes for more crosses (${f2(L.gk20.claims)} → ${f2(L.gk95.claims)})`);
assert.ok(L.gk95.headGoals < L.gk20.headGoals, `…and concedes fewer headers (${f2(L.gk20.headGoals)} → ${f2(L.gk95.headGoals)})`);
assert.ok(L.low.firstWon < L.high.firstWon, `a deep, packed box wins more first contacts than a high line (${pc(L.low.firstWon)} vs ${pc(L.high.firstWon)})`);

// ── 2. balance + 3. telemetry ──
const clubs = {};
for (const p of HAVUZ) (clubs[p.club] ||= []).push(p);
const big = Object.keys(clubs).filter((c) => clubs[c].length >= 15).sort();
const lv = (p) => Object.values(p.attrs).reduce((x, y) => x + y, 0);
const FORMS = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '4-1-4-1', '5-3-2'];
function bestXI(club, form) {
  const used = new Set(), players = {};
  for (const [slot, , m] of FORMATIONS[form]) {
    let c = clubs[club].filter((p) => !used.has(p.id) && p.positions.includes(m));
    if (!c.length) c = clubs[club].filter((p) => !used.has(p.id) && (m === 'GK') === p.positions.includes('GK'));
    const p = c.sort((x, y) => lv(y) - lv(x))[0]; used.add(p.id); players[slot] = p;
  }
  return { name: club, formation: form, players };
}
const plans = PLANLAR.map((p) => p[0]);
const matchOf = (m, seed = 4000 + m * 7919) => ({ home: bestXI(big[(m * 3) % big.length], FORMS[m % 6]), away: bestXI(big[(m * 3 + 5) % big.length], FORMS[(m + 2) % 6]),
  seed, tacticHome: planTaktik(plans[m % plans.length]), tacticAway: planTaktik(plans[(m + 3) % plans.length]) });
const B = { goals: 0, shots: 0, corners: 0, crosses: 0, ok: 0, head: 0, claims: 0, draws: 0, late: 0, maxLate: 0, mism: [] };
for (let m = 0; m < NB; m++) {
  const r = simulateMatch(matchOf(m));
  const E = r.events;
  B.goals += r.score[0] + r.score[1]; if (r.score[0] === r.score[1]) B.draws++;
  for (const side of [0, 1]) {
    const s = r.stats[side];
    B.shots += s.shots; B.corners += s.corners; B.crosses += s.crosses; B.ok += s.crossesOk; B.head += s.headerGoals; B.claims += s.claims + s.punches;
    const ev = (t, f = () => true) => E.filter((x) => x.type === t && x.team === side && f(x)).length;
    const opp = 1 - side;
    const recount = {
      crosses: ev('cross', (x) => !x.kind) + ev('cross_bad', (x) => !x.kind) + E.filter((x) => x.type === 'cross_block' && x.team === opp).length,
      crossesOk: ev('aerial', (x) => x.won && x.q != null && !x.kind),
      claims: ev('claim'), punches: ev('punch'), crossCuts: E.filter((x) => x.type === 'cross_bad' && x.why === 'cut' && x.team === opp).length,
      goals: ev('goal'), headerGoals: ev('goal', (x) => x.shotType === 'head'),
    };
    for (const [k, v] of Object.entries(recount)) if (v !== s[k]) B.mism.push(`maç ${m} takım ${side} ${k}: sayaç ${s[k]} ≠ olay ${v}`);
  }
  // 0.7: stoppage time. Each half shows whole minutes at 45:00 / 90:00 (first 1–4, second 2–7) and is played to them; the
  // action under way may run on a little. The second half's clock starts at the half-time whistle
  const lastT = Math.max(...E.filter((x) => !['full_time', 'ratings'].includes(x.type)).map((x) => x.t));
  const ht = E.find((x) => x.type === 'half_time')?.t, adds = E.filter((x) => x.type === 'added_time').map((x) => x.min);
  if (ht == null || adds.length !== 2 || !(adds[0] >= 1 && adds[0] <= 4) || !(adds[1] >= 2 && adds[1] <= 7)) B.mism.push(`maç ${m}: uzatma ${JSON.stringify(adds)}, devre ${ht}`);
  else {
    const over = [ht - 27000 - adds[0] * 600, lastT - ht - 27000 - adds[1] * 600];   // played beyond the shown minutes, ds
    if (Math.min(...over) < 0) B.mism.push(`maç ${m}: yarı gösterilen uzatmadan önce bitti (${over})`);
    B.maxLate = Math.max(B.maxLate, ...over);
  }
}
const per = (x) => x / NB;
out.balance = { goals: per(B.goals), shotsPerTeam: per(B.shots) / 2, cornersPerTeam: per(B.corners) / 2, crossesPerTeam: per(B.crosses) / 2, crossAcc: B.ok / B.crosses,
  headerShare: B.head / Math.max(1, B.goals), claims: per(B.claims), draws: B.draws / NB, stoppageMax: B.maxLate / 10 };
const bb = out.balance;
say(`\n[denge · ${NB} maç, karışık takım ve planlar] gol/m ${f2(bb.goals)} · beraberlik ${pc(bb.draws)} · şut/takım ${f2(bb.shotsPerTeam)} · korner/takım ${f2(bb.cornersPerTeam)} · orta/takım ${f2(bb.crossesPerTeam)} · orta isabeti ${pc(bb.crossAcc)} · kafa golü payı ${pc(bb.headerShare)} · kaleci alış+yumruk/m ${f2(bb.claims)} · en uzun uzatma ${bb.stoppageMax.toFixed(0)} sn`);
const band = (name, v, lo, hi) => assert.ok(v >= lo && v <= hi, `${name} ${v.toFixed(3)} outside ${lo}–${hi}`);
band('goals per match', bb.goals, 2.0, 3.8);
band('shots per team', bb.shotsPerTeam, 8, 17);
band('corners per team', bb.cornersPerTeam, 2.5, 7.5);
band('cross accuracy (first contact a team-mate)', bb.crossAcc, 0.14, 0.32);
band('header share of goals', bb.headerShare, 0.08, 0.38);
band('keeper claims + punches per match', bb.claims, 1, 6.5);
// one more corner after the shown time and the play from it: a goal there (its celebration and kick-off ~50 s) still counts
assert.ok(bb.stoppageMax <= 120, `a half runs at most 120 s past its stoppage time (${bb.stoppageMax} s)`);
assert.deepEqual(B.mism, [], 'every engine counter equals its recount from the event log');
// determinism: same seed → same digest; another seed → another match
const d1 = simulateMatch(matchOf(3)).digest, d2 = simulateMatch(matchOf(3)).digest, d3 = simulateMatch(matchOf(3, 12345)).digest;
assert.equal(d1, d2, 'same seed, same match (digest)'); assert.notEqual(d1, d3, 'another seed, another match');
out.telemetry = { recountMismatches: B.mism.length, digestStable: d1 === d2, balanceHash: JSON.stringify(CROSS_BALANCE).length };
say(`[telemetri] ${NB * 2} takım sayacı olay kaydından yeniden sayıldı: ${B.mism.length} fark · aynı tohum aynı özet (${d1.slice(0, 8)}) · motor ${ENGINE_VERSION}`);

// ── 4. visual parity: the page's director + tactics + physics, headless ──
function playVisual(m, tweak) {
  const spec = matchOf(m, 2000 + m * 7919);
  // look() measures both teams' deliveries. Apply the crossing level to
  // both XIs so the untreated opponent cannot dominate either sample.
  if (tweak) for (const side of ['home', 'away']) {
    const team = spec[side];
    spec[side] = { ...team, players: Object.fromEntries(Object.entries(team.players).map(([s, p]) => [s, tweak(p)])) };
  }
  const r = simulateMatch({ ...spec, frames: true });
  const S = buildState(r);
  const byId = (id) => HAVUZ_BY_ID[String(id)];
  const W = {
    lineup: S.lineup, tactic: S.tactic, time: 0, minute: 0, k: 0,
    attrs: S.lineup.map((list) => list.map((pl) => byId(pl.id)?.attrs || {})),
    base: S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)),
    bodies: S.lineup.map((list, s) => list.map((pl, i) => {
      const p = byId(pl.id), bp = basePositions(r.teams[s].formation, list)[i].def;
      const q = S.F[0].p[s][i] || fromRel(s, bp.u, Math.min(bp.v * 0.85, 47));
      return makeBody({ x: q.x, y: q.y, pac: p?.attrs?.pac ?? 70, age: p?.age ?? 26, gk: pl.mevki === 'GK', posn: p?.attrs?.posn ?? 65, dri: p?.attrs?.dri ?? 65, seed: s * 11 + i + 1 });
    })),
    ball: makeBall(),
  };
  const V = { flights: [], fastest: 0, fastAt: null, errors: [] };
  let cur = -1, watch = null, fadeUntil = -1;
  const dir = createDirector(S, W, { event: (k) => { cur = k; }, goal: () => {}, cue: () => {}, fade: (dur) => { fadeUntil = W.time + dur; }, reshape: () => { W.base = S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)); } });
  for (const h of highlights(S, { budget: 1250, lead: 10 })) {
    let done = false;
    try { dir.play(h, () => { done = true; }); } catch (e) { V.errors.push(e.message); continue; }
    let t = 0, lastFlight = null;
    while (!done && t < 300) {
      W.time += DT; t += DT;
      const before = W.bodies.map((Lb) => Lb.map((b) => b && { x: b.x, y: b.y }));
      try { dir.step(DT); } catch (e) { V.errors.push(e.message); break; }
      for (const Lb of W.bodies) for (const b of Lb) if (b) stepBody(b, DT, W.minute);
      separate(W.bodies, DT, !!dir.ctl?.celebrate);
      stepBall(W.ball, DT, ([s, i]) => W.bodies[s][i]);
      // nobody moves faster than a sprinter (a teleport shows as a jump between two steps); cuts between highlights excluded
      if (t > 0.3 && W.time >= fadeUntil) W.bodies.forEach((Lb, s) => Lb.forEach((b, i) => { const q = before[s][i]; if (!b || !q) return; const v = Math.hypot((b.x - q.x) * MX, (b.y - q.y) * MY) / DT; if (v > V.fastest) { V.fastest = v; V.fastAt = { m, k: cur, type: S.E[cur]?.type, prev: S.E[cur - 1]?.type, mevki: W.lineup[s][i].mevki, t: +t.toFixed(2) }; } }));
      // a new flight right after an engine delivery: record it against the engine's numbers
      const f = W.ball.flight;
      if (f && f !== lastFlight) {
        lastFlight = f;
        const e = S.E[cur];
        const isDelivery = e && e.land && (e.type === 'cross' || e.type === 'cross_bad' || (e.type === 'aerial' && e.eta)) && !V.flights.some((x) => x.k === cur);
        if (isDelivery && f.kind === 'air') {
          const target = e.why === 'cut' && e.cut ? fromEngine(e.cut[0], e.cut[1]) : fromEngine(e.land[0], e.land[1]);
          const engEta = (e.why === 'cut' ? e.cutEta : e.eta) / 10;
          watch = { k: cur, f, q: e.q, why: e.why || (e.type === 'cross' ? 'duel' : 'set'), open: e.type !== 'aerial' && !e.kind && e.why !== 'cut', dist: Math.hypot((f.tx - f.fx) * MX, (f.ty - f.fy) * MY), landErr: Math.hypot((f.tx - target.x) * MX, (f.ty - target.y) * MY), dur: f.dur, engEta, apexEng: e.apex / 10, apexMax: 0,
            // who meets it: the set piece's header is the delivery event itself; otherwise the next event's man
            meetKey: e.type === 'aerial' ? S.where[e.p] : S.E[cur + 1] && ['aerial', 'claim', 'punch', 'clear'].includes(S.E[cur + 1].type) ? S.where[S.E[cur + 1].p] : null,
            air: e.type === 'aerial' || ['aerial', 'claim', 'punch'].includes(S.E[cur + 1]?.type) };
          V.flights.push(watch);
        }
      }
      if (watch && W.ball.flight === watch.f) watch.apexMax = Math.max(watch.apexMax, W.ball.z || 0);
      if (watch && W.ball.flight !== watch.f) {
        // the flight is over: was the man who meets it there? (an aerial duel / a keeper / a clearance within reach)
        // met in the air (the duel, the keeper, a defender cutting it out); a ball that drops short / to nobody is run onto
        if (watch.meetKey && (watch.air || watch.why === 'cut')) { const b = W.bodies[watch.meetKey.side][watch.meetKey.i]; watch.meetGap = b ? Math.hypot((b.x - W.ball.x) * MX, (b.y - W.ball.y) * MY) : null; watch.m = m; watch.next = S.E[watch.k + 1]?.type; watch.mevki = W.lineup[watch.meetKey.side][watch.meetKey.i].mevki; }
        watch = null;
      }
    }
  }
  return V;
}
const vis = { all: [], fastest: 0, fastAt: null, errors: [] }, byCro = { 20: [], 95: [] };
for (let m = 0; m < NV; m++) { const V = playVisual(m); vis.all.push(...V.flights); if (V.fastest > vis.fastest) { vis.fastest = V.fastest; vis.fastAt = V.fastAt; } vis.errors.push(...V.errors); }
if (process.env.CROSS_DEBUG) { console.log('fastest', vis.fastest.toFixed(1), JSON.stringify(vis.fastAt)); for (const x of vis.all) if (x.meetGap > 2.5 || x.dur - x.engEta > 0.5) console.log(JSON.stringify({ m: x.m, k: x.k, why: x.why, next: x.next, mevki: x.mevki, gap: x.meetGap?.toFixed(1), dur: x.dur.toFixed(2), eta: x.engEta, q: x.q })); }
for (const c of [20, 95]) for (let m = 0; m < NVC; m++) byCro[c].push(...playVisual(m, outfield({ cro: c })).flights);
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const p90 = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))]; };
const F = vis.all;
// how an open-play delivery looks: its pace over the ground (m/s) and how high it goes
const look = (list) => { const o = list.filter((x) => x.open && x.dur > 0.3); return { speed: med(o.map((x) => x.dist / x.dur)), apex: med(o.map((x) => x.apexMax)), n: o.length }; };
const landErr = F.filter((x) => x.why !== 'cut').map((x) => x.landErr), durErr = F.map((x) => x.dur - x.engEta), meet = F.filter((x) => x.meetGap != null).map((x) => x.meetGap);
const apexRatio = F.filter((x) => x.why !== 'cut' && x.apexEng > 0.5).map((x) => x.apexMax / x.apexEng);
out.visual = { deliveries: F.length, landErrP90: p90(landErr), durExtraMed: med(durErr), durExtraP90: p90(durErr), meetGapMed: med(meet), meetGapP90: p90(meet), apexRatioMed: med(apexRatio), fastest: vis.fastest, errors: vis.errors.length,
  cro20: look(byCro[20]), cro95: look(byCro[95]) };
const ov = out.visual;
say(`\n[görsel eşleşme · ${NV} maçın özeti sahada oynatıldı] ${ov.deliveries} orta/serbest vuruş · iniş noktası farkı p90 ${ov.landErrP90.toFixed(2)} m · havada kalma motordan fazla (medyan ${ov.durExtraMed.toFixed(2)} sn, p90 ${ov.durExtraP90.toFixed(2)} sn) · tepe yüksekliği / motor medyan ${ov.apexRatioMed.toFixed(2)} · topu karşılayan oyuncunun topa uzaklığı medyan ${ov.meetGapMed.toFixed(2)} m (p90 ${ov.meetGapP90.toFixed(2)} m) · en hızlı oyuncu ${ov.fastest.toFixed(1)} m/sn · hata ${ov.errors}`);
say(`[görsel · crossing 20 ↔ 95, açık oyun ortaları] topun hızı medyan ${ov.cro20.speed.toFixed(1)} → ${ov.cro95.speed.toFixed(1)} m/sn · tepe medyan ${ov.cro20.apex.toFixed(1)} → ${ov.cro95.apex.toFixed(1)} m (${ov.cro20.n} / ${ov.cro95.n} orta)`);
assert.equal(ov.errors, 0, `director errors: ${vis.errors.slice(0, 3).join(' | ')}`);
assert.ok(ov.deliveries >= 10, `enough deliveries played (${ov.deliveries})`);
assert.ok(ov.landErrP90 < 0.5, `the ball lands where the engine put it (p90 ${ov.landErrP90.toFixed(2)} m)`);
assert.ok(ov.durExtraMed < 0.35 && ov.durExtraP90 <= 1.01, `the flight takes the engine's time (extra: median ${ov.durExtraMed.toFixed(2)} s, p90 ${ov.durExtraP90.toFixed(2)} s)`);
assert.ok(ov.meetGapP90 < 3.5, `the man who meets it is there (p90 ${ov.meetGapP90.toFixed(2)} m)`);
assert.ok(ov.fastest < 12.5, `nobody moves faster than a sprinter (${ov.fastest.toFixed(1)} m/s)`);
assert.ok(ov.cro95.speed > ov.cro20.speed && ov.cro95.apex < ov.cro20.apex, `on screen a crossing-95 ball is whipped in: faster and lower (${ov.cro20.speed.toFixed(1)} → ${ov.cro95.speed.toFixed(1)} m/s, ${ov.cro20.apex.toFixed(1)} → ${ov.cro95.apex.toFixed(1)} m)`);
if (JSON_OUT) console.log(JSON.stringify(out, null, 1));
else console.log(`\ndraft xi cross harness ok · engine ${ENGINE_VERSION}`);
