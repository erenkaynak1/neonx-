// Draft XI 2D — physics audit of the match screen, headless: plays every highlight of N matches through the same
// director + physics the page uses and counts what reads as wrong to a viewer:
//   • jumps: a player moving further in one step than his legs allow, while the picture is not dimmed
//   • off-pitch: time the ball spends outside the lines while live, and players running out to fetch it
//   • ball reversals: a moving free ball turning > 120° in one step split by proximity at the turning point (not proof of contact)
//   • overspeed: players faster than their own top speed (> 2 % over), and accelerations above 9 m/s²
//   • stuck: gates that time out (a beat waiting for a man who never gets to the ball)
// Usage: node scripts/draft_xi_fizik_olcum.mjs [matches=6] [mode=onemli|uzun] [--json]
import { simulateMatch } from '../draft-xi/engine/match.mjs';
import { HAVUZ, HAVUZ_BY_ID } from '../draft-xi/data/havuz-neon.mjs';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { planTaktik, PLANLAR } from '../draft-xi/ui/ortak.mjs';
import { buildState, highlights } from '../draft-xi/ui/mac/durum.mjs';
import { makeBody, makeBall, stepBody, stepBall, separate, DT } from '../draft-xi/ui/mac/fizik.mjs';
import { basePositions } from '../draft-xi/ui/mac/taktik.mjs';
import { fromRel, MX, MY } from '../draft-xi/ui/mac/saha.mjs';
import { createDirector } from '../draft-xi/ui/mac/yonetmen.mjs';

const N = Number(process.argv[2]) || 6;
const MODE = process.argv[3] === 'uzun' ? { budget: 1250, lead: 10 } : { budget: 640, lead: 6 };
const RATE = 1.6;   // match seconds per real second (1x)

const clubs = {};
for (const p of HAVUZ) (clubs[p.club] ||= []).push(p);
const big = Object.keys(clubs).filter((c) => clubs[c].length >= 15).sort();
const lv = (p) => Object.values(p.attrs).reduce((a, b) => a + b, 0);
function bestXI(club) {
  const used = new Set(), players = {};
  for (const [slot, , m] of FORMATIONS['4-3-3']) {
    let c = clubs[club].filter((p) => !used.has(p.id) && p.positions.includes(m));
    if (!c.length) c = clubs[club].filter((p) => !used.has(p.id) && (m === 'GK') === p.positions.includes('GK'));
    const p = c.sort((a, b) => lv(b) - lv(a))[0]; used.add(p.id); players[slot] = p;
  }
  return { name: club, formation: '4-3-3', players };
}

const T = { steps: 0, liveSteps: 0, jumps: 0, jumpM: 0, bigJumps: 0, ballOut: 0, ballOutFar: 0, fetchOut: 0, reversals: 0, revNear: 0, revFar: 0, ballJumps: 0,
  overspeed: 0, overAcc: 0, gateTimeouts: 0, highlights: 0, seconds: 0, maxJump: 0, jumpWhere: {}, ballJumpWhere: {}, revWhere: {}, outWhere: {} };
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };
T.speedBands = [0, 0, 0, 0, 0]; T.bodySteps = 0; T.chaseOut = 0; T.chaseOutWhere = {}; T.freshJumps = 0; T.sprintMode = 0;
T.shoves = 0; globalThis.__gateLog = [];
const BANDS = [2, 4, 5.5, 7];   // m/s: walk | jog | run | high-speed | sprint (≥ 7)

for (let m = 0; m < N; m++) {
  const seed = 1000 + m * 7919;
  const a = big[(m * 3) % big.length], b = big[(m * 3 + 5) % big.length];
  const home = bestXI(a), away = bestXI(b);
  const plans = PLANLAR.map((p) => p[0]);
  const r = simulateMatch({ home, away, seed, tacticHome: planTaktik(plans[m % plans.length]), tacticAway: planTaktik(plans[(m + 2) % plans.length]), frames: true });
  const S = buildState(r);
  const byId = (id) => HAVUZ_BY_ID[String(id)];
  const W = {
    lineup: S.lineup, tactic: S.tactic, time: 0, minute: 0, k: 0,
    attrs: S.lineup.map((list) => list.map((pl) => byId(pl.id)?.attrs || {})),
    base: S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)),
    bodies: S.lineup.map((list, s) => list.map((pl, i) => {
      const p = byId(pl.id), bp = basePositions(r.teams[s].formation, list)[i].def;
      const q = S.F[0].p[s][i] || fromRel(s, bp.u, Math.min(bp.v * 0.85, 47));
      return makeBody({ x: q.x, y: q.y, pac: p?.attrs?.pac ?? 70, age: p?.age ?? 26, gk: pl.mevki === 'GK', posn: p?.attrs?.posn ?? 65, dri: p?.attrs?.dri ?? 65, seed: s * 11 + i + 1 });   // as the page makes them
    })),
    ball: makeBall(),
  };
  let fade = null, celebrate = false;
  const dir = createDirector(S, W, { event: () => {}, goal: () => {}, cue: () => {}, fade: (dur) => { fade = { t0: W.time, dur }; },
    reshape: () => { W.base = S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)); } });
  const reel = highlights(S, MODE);
  for (const h of reel) {
    T.highlights++;
    let done = false;
    dir.play(h, () => { done = true; });
    // the first 0.5 s run under the cut's dim (the page starts the highlight at the darkest point of the cut)
    let t = 0, hiz = 1, prevB = null, prevBV = null, prevOwner = null, lastV = new Map();
    while (!done && t < 400) {
      hiz += ((dir.hurry ? 1.5 : 1) - hiz) * (1 - Math.exp(-(DT / RATE) / 0.7));
      const before = W.bodies.map((L) => L.map((b) => b && { x: b.x, y: b.y }));
      W.time += DT; t += DT; T.steps++;
      dir.step(DT);
      for (const L of W.bodies) for (const bb of L) if (bb) stepBody(bb, DT, W.minute);
      const pre = W.bodies.map((L) => L.map((b) => b && [b.x, b.y]));
      separate(W.bodies, DT, !!dir.ctl?.celebrate);
      W.bodies.forEach((L, s) => L.forEach((b, i) => { if (b && pre[s][i] && Math.hypot((b.x - pre[s][i][0]) * MX, (b.y - pre[s][i][1]) * MY) > 0.02) T.shoves++; }));
      stepBall(W.ball, DT, ([s, i]) => W.bodies[s][i]);
      const dim = t < 0.5 * RATE || (fade && W.time - fade.t0 < fade.dur);
      if (fade && W.time - fade.t0 >= fade.dur) fade = null;
      if (dim) { prevB = prevBV = null; lastV.clear(); continue; }
      T.liveSteps++;
      const ev = S.E[W.k]?.type || '?';
      W.bodies.forEach((L, s) => L.forEach((bb, i) => {
        const q = before[s][i]; if (!bb || !q) return;
        const d = Math.hypot((bb.x - q.x) * MX, (bb.y - q.y) * MY);
        const lim = bb.top * DT * 1.05 + 0.07;   // legs + the separation nudge
        if (d > lim) { T.jumps++; T.jumpM += d; T.maxJump = Math.max(T.maxJump, d); if (d > 1) { T.bigJumps++; bump(T.jumpWhere, ev); } }
        // Only the player's own movement, before separate() pushes neighbours apart.
        const v = Math.hypot((pre[s][i][0] - q.x) * MX, (pre[s][i][1] - q.y) * MY) / DT, key = s * 11 + i, pv = lastV.get(key);
        if (v > bb.top * 1.02 + 0.1 && d <= lim) T.overspeed++;
        T.bodySteps++; T.speedBands[BANDS.findIndex((x) => v < x) < 0 ? 4 : BANDS.findIndex((x) => v < x)]++;
        if (bb.mode === 'sprint') T.sprintMode++;
        if (pv != null && (v - pv) / DT > 9 && d <= lim) T.overAcc++;
        lastV.set(key, v);
        // a man beyond the lines (a throw-in taker stands at the line: 1.5 m slack)
        if ((bb.y < -1.5 / MY || bb.y > 100 + 1.5 / MY) && W.ball.state !== 'held') T.fetchOut++;
      }));
      const B = W.ball;
      // somebody sent to a ball that is out of play (running behind the goal / over the touchline to fetch it)
      const c = dir.ctl, chaser = c && (c.claim || (c.gate && c.gate.key && !(c.set || c.dead) ? c.gate.key : null));
      if (chaser && (B.x < -0.5 || B.x > 100.5 || B.y < -0.5 || B.y > 100.5) && B.state !== 'flight') { T.chaseOut++; bump(T.chaseOutWhere, ev + '>' + (S.E[W.k - 1]?.type || '')); }
      const out = B.x < 0 || B.x > 100 || B.y < 0 || B.y > 100;
      if (out && !dir.ctl?.dead) { T.ballOut++; bump(T.outWhere, ev); }
      if ((B.y < -6 / MY || B.y > 100 + 6 / MY || B.x < -6 / MX || B.x > 100 + 6 / MX)) T.ballOutFar++;
      if (prevB) {
        const vx = (B.x - prevB.x) * MX / DT, vy = (B.y - prevB.y) * MY / DT, sp = Math.hypot(vx, vy);
        if (sp > 40 && B.state !== 'held' && prevOwner == null && B.fresh > 0) T.freshJumps++;
        if (sp > 40 && B.state !== 'held' && prevOwner == null && !(B.fresh > 0)) { T.ballJumps++; bump(T.ballJumpWhere, ev); }
        if (prevBV && B.state !== 'held' && prevOwner == null && B.owner == null) {
          const ps = Math.hypot(prevBV[0], prevBV[1]);
          if (sp > 3 && ps > 3 && (vx * prevBV[0] + vy * prevBV[1]) / (sp * ps) < -0.5) {
            T.reversals++; bump(T.revWhere, ev);
            // Compare the ball and players at the shared endpoint of the two samples.
            const near = before.some(L => L.some(p => p && Math.hypot((p.x - prevB.x) * MX, (p.y - prevB.y) * MY) < 2));
            if (near) T.revNear++; else T.revFar++;
          }
        }
        prevBV = [vx, vy];
      }
      prevB = { x: B.x, y: B.y }; prevOwner = B.owner;
    }
    T.seconds += t;
  }
}
T.gateTimeouts = globalThis.__gateLog.length;
const per = (x) => (x / (T.seconds / 60)).toFixed(2);
console.log(`maç ${N}, an ${T.highlights}, oynanan ${(T.seconds / 60).toFixed(1)} maç-dk (görünür adım ${T.liveSteps})`);
console.log(`ışınlanma (bacak sınırını aşan adım): ${T.jumps}  (>1 m: ${T.bigJumps}, en büyük ${T.maxJump.toFixed(1)} m)  /dk ${per(T.jumps)}`);
console.log(`  olay: ${JSON.stringify(T.jumpWhere)}`);
console.log(`hız aşımı: ${T.overspeed}  ivme > 9 m/s²: ${T.overAcc}`);
console.log(`top oyundayken saha dışında (adım): ${T.ballOut}  6 m+ dışarıda: ${T.ballOutFar}  oyuncu çizgi dışında: ${T.fetchOut}`);
console.log(`  olay: ${JSON.stringify(T.outWhere)}`);
console.log(`top sıçraması (>40 m/s, sahipsiz): ${T.ballJumps} ${JSON.stringify(T.ballJumpWhere)}`);
console.log(`top yön değişimi: ${T.reversals} (oyuncu <2 m: ${T.revNear}, ≥2 m: ${T.revFar}) ${JSON.stringify(T.revWhere)}`);
const bs = T.speedBands.map((x) => ((100 * x) / T.bodySteps).toFixed(1) + '%');
console.log(`hız dağılımı (<2 | 2–4 | 4–5.5 | 5.5–7 | ≥7 m/s): ${bs.join(' | ')}   sprint modu: ${((100 * T.sprintMode) / T.bodySteps).toFixed(1)}%`);
console.log(`saha dışındaki topa koşturma (adım): ${T.chaseOut} ${JSON.stringify(T.chaseOutWhere)}  yeni top belirmesi: ${T.freshJumps}`);
console.log(`itişme (ayırma > 1 m/s): ${T.shoves}  zaman aşımına düşen bekleme: ${T.gateTimeouts} ${JSON.stringify(globalThis.__gateLog.reduce((o, g) => { o[g.ev + '/' + (g.set || '')] = (o[g.ev + '/' + (g.set || '')] || 0) + 1; return o; }, {}))}`);
console.log(`gerçek izleme süresi ≈ ${((T.seconds / RATE) / 60 / N).toFixed(1)} dk/maç (1x, ölü zaman hızlandırması hariç)`);
if (process.argv.includes('--json')) console.log(JSON.stringify(T));
