// Draft XI 2D — team-shape audit of the match screen, headless: plays the highlights of N matches through the same
// director + tactics + physics the page uses and measures what a viewer reads as "a team" rather than 22 dots:
//   savunan takım (out of possession, open play)
//     • blok boyu / eni: length and width of the outfield block (the man pressing the ball left out)
//     • hat sapması: how far the back line is from a straight line (std of the defenders' depth, the engaged one out)
//     • hat boşluğu: the widest lateral gap between two neighbouring defenders
//     • hat–orta saha: distance from the back line to the midfield line
//     • kayma: correlation of the ball's lateral position with the block's centre (the block slides with the ball)
//     • birlikte hareket: spread of the back line's forward/backward speeds (low = the line steps up and drops as one)
//   topa sahip takım
//     • eni / boyu, topun 15 m çevresindeki takım arkadaşı (pass options), son üçte birde geride kalan (rest defence)
//   mevki ihlali: centre-backs in the last third in open play, forwards back in their own third with the ball, full-backs
//   on the wrong flank
//   hareket: speed bands, players starting together (6+ in the same 0.3 s), team-mates on top of each other
// Usage: node scripts/draft_xi_gorsel_olcum.mjs [matches=6] [onemli|uzun] [--json]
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
const MODE = process.argv[3] === 'onemli' ? { budget: 640, lead: 6 } : { budget: 1250, lead: 10 };
const FORMS = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '4-1-4-1', '5-3-2'];
const DEF = new Set(['CB', 'LB', 'RB', 'LWB', 'RWB']), MIDL = new Set(['DM', 'CM', 'LM', 'RM', 'AM']);
const FWD = new Set(['ST', 'LW', 'RW']);

const clubs = {};
for (const p of HAVUZ) (clubs[p.club] ||= []).push(p);
const big = Object.keys(clubs).filter((c) => clubs[c].length >= 15).sort();
const lv = (p) => Object.values(p.attrs).reduce((a, b) => a + b, 0);
function bestXI(club, form) {
  const used = new Set(), players = {};
  for (const [slot, , m] of FORMATIONS[form]) {
    let c = clubs[club].filter((p) => !used.has(p.id) && p.positions.includes(m));
    if (!c.length) c = clubs[club].filter((p) => !used.has(p.id) && (m === 'GK') === p.positions.includes('GK'));
    const p = c.sort((a, b) => lv(b) - lv(a))[0]; used.add(p.id); players[slot] = p;
  }
  return { name: club, formation: form, players };
}
const med = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const std = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
const corr = (xs, ys) => { const n = xs.length; if (n < 3) return NaN; const mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return sxy / Math.sqrt(sxx * syy || 1); };

// team frame in metres: X lateral (0..68, left to right when attacking), Y depth from the own goal line (0..105)
const tm = (side, p) => (side === 0 ? { X: p.x * MX, Y: p.y * MY } : { X: (100 - p.x) * MX, Y: (100 - p.y) * MY });
const A = { len: [], wid: [], lineStd: [], lineGap: [], lineMid: [], ballX: [], blockX: [], lineVel: [], attWid: [], attLen: [], support: [], rest: [],
  cbHigh: 0, fwdDeep: 0, fbWrong: 0, roleN: 0, attN: 0, bands: [0, 0, 0, 0, 0], bodySteps: 0, sync: 0, syncN: 0, overlap: 0, pairN: 0, frames: 0, errors: [] };
const BANDS = [2, 4, 5.5, 7];

for (let m = 0; m < N; m++) {
  const seed = 2000 + m * 7919;
  const fa = FORMS[m % FORMS.length], fb = FORMS[(m + 2) % FORMS.length];
  const home = bestXI(big[(m * 3) % big.length], fa), away = bestXI(big[(m * 3 + 5) % big.length], fb);
  const plans = PLANLAR.map((p) => p[0]);
  const r = simulateMatch({ home, away, seed, tacticHome: planTaktik(plans[m % plans.length]), tacticAway: planTaktik(plans[(m + 3) % plans.length]), frames: true });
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
  let fadeUntil = -1;
  const dir = createDirector(S, W, { event: () => {}, goal: () => {}, cue: () => {}, fade: (dur) => { fadeUntil = W.time + dur; },
    reshape: () => { W.base = S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)); } });
  for (const h of highlights(S, MODE)) {
    let done = false;
    try { dir.play(h, () => { done = true; }); } catch (e) { A.errors.push(`maç ${m} an ${h.a}: ${e.message}`); continue; }
    let t = 0, sample = 0;
    const hist = [];
    while (!done && t < 300) {
      W.time += DT; t += DT;
      const before = W.bodies.map((L) => L.map((b) => b && { x: b.x, y: b.y }));
      try { dir.step(DT); } catch (e) { A.errors.push(`maç ${m} an ${h.a}: ${e.message}`); break; }
      for (const L of W.bodies) for (const b of L) if (b) stepBody(b, DT, W.minute);
      separate(W.bodies, DT, !!dir.ctl?.celebrate);
      stepBall(W.ball, DT, ([s, i]) => W.bodies[s][i]);
      const c = dir.ctl;
      if (t < 0.8 || W.time < fadeUntil || !c) continue;
      // speed bands for every live step
      W.bodies.forEach((L, s) => L.forEach((b, i) => { const q = before[s][i]; if (!b || !q) return; const v = Math.hypot((b.x - q.x) * MX, (b.y - q.y) * MY) / DT; A.bodySteps++; const k = BANDS.findIndex((x) => v < x); A.bands[k < 0 ? 4 : k]++; }));
      if (t < sample) continue;
      sample = t + 0.1;
      const speeds = W.bodies.map((L, s) => L.map((b, i) => { const q = before[s][i]; return b && q ? Math.hypot((b.x - q.x) * MX, (b.y - q.y) * MY) / DT : 0; }));
      hist.push(speeds);
      if (hist.length > 4) {
        const old = hist[hist.length - 4];
        let n = 0; for (let s = 0; s < 2; s++) for (let i = 0; i < 11; i++) if (old[s][i] < 1 && speeds[s][i] > 2.5) n++;
        A.syncN++; if (n >= 6) A.sync++;
      }
      // team-mates on top of each other (< 0.9 m)
      for (let s = 0; s < 2; s++) { const L = W.bodies[s]; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { if (!L[i] || !L[j]) continue; A.pairN++; if (Math.hypot((L[i].x - L[j].x) * MX, (L[i].y - L[j].y) * MY) < 0.9) A.overlap++; } }
      if (c.set || c.celebrate || c.dead || c.poss == null) continue;
      A.frames++;
      const att = c.poss, def = 1 - att;
      const ball = tm(def, W.ball);
      // ── out of possession ──
      const outf = W.bodies[def].map((b, i) => (b && W.lineup[def][i].mevki !== 'GK' ? { i, m: W.lineup[def][i].mevki, ...tm(def, b), vY: (b.vy || 0) * MY * (def === 0 ? 1 : -1) } : null)).filter(Boolean);
      if (outf.length >= 8) {
        const presser = outf.reduce((a, b) => (Math.hypot(a.X - ball.X, a.Y - ball.Y) < Math.hypot(b.X - ball.X, b.Y - ball.Y) ? a : b));
        const rest = outf.filter((p) => p !== presser);
        const Ys = rest.map((p) => p.Y), Xs = rest.map((p) => p.X);
        A.len.push(Math.max(...Ys) - Math.min(...Ys)); A.wid.push(Math.max(...Xs) - Math.min(...Xs));
        const line = outf.filter((p) => DEF.has(p.m) && !(p === presser && Math.hypot(p.X - ball.X, p.Y - ball.Y) < 8));
        if (line.length >= 3) {
          A.lineStd.push(std(line.map((p) => p.Y)));
          const xs = line.map((p) => p.X).sort((a, b) => a - b); let gap = 0; for (let k = 1; k < xs.length; k++) gap = Math.max(gap, xs[k] - xs[k - 1]); A.lineGap.push(gap);
          A.lineVel.push(std(line.map((p) => p.vY)));
          const mids = rest.filter((p) => MIDL.has(p.m));
          if (mids.length) A.lineMid.push(mids.reduce((a, p) => a + p.Y, 0) / mids.length - line.reduce((a, p) => a + p.Y, 0) / line.length);
        }
        A.ballX.push(ball.X); A.blockX.push(Xs.reduce((a, b) => a + b, 0) / Xs.length);
      }
      // ── in possession ──
      const mine = W.bodies[att].map((b, i) => (b && W.lineup[att][i].mevki !== 'GK' ? { i, m: W.lineup[att][i].mevki, slot: W.lineup[att][i].slot, ...tm(att, b) } : null)).filter(Boolean);
      const bA = tm(att, W.ball);
      if (mine.length >= 8) {
        A.attN++;
        const Ys = mine.map((p) => p.Y), Xs = mine.map((p) => p.X);
        A.attWid.push(Math.max(...Xs) - Math.min(...Xs)); A.attLen.push(Math.max(...Ys) - Math.min(...Ys));
        const own = W.ball.owner && W.ball.owner[0] === att ? W.ball.owner[1] : -1;
        if (own >= 0) A.support.push(mine.filter((p) => p.i !== own && Math.hypot(p.X - bA.X, p.Y - bA.Y) < 15).length);
        if (bA.Y > 70) A.rest.push(mine.filter((p) => p.Y < bA.Y - 25).length);
        for (const p of mine) {
          A.roleN++;
          if (p.m === 'CB' && p.Y > 75) A.cbHigh++;
          if (FWD.has(p.m) && p.Y < 25 && bA.Y > 35) A.fwdDeep++;
          if ((p.m === 'LB' || p.m === 'LWB') && p.X > 50) A.fbWrong++;
          if ((p.m === 'RB' || p.m === 'RWB') && p.X < 18) A.fbWrong++;
        }
      }
    }
  }
}
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const pc = (x, n) => (n ? ((100 * x) / n).toFixed(1) + '%' : '–');
const out = {
  blokBoy: med(A.len), blokBoyP90: pct(A.len, 0.9), blokEn: med(A.wid), hatSapma: med(A.lineStd), hatSapmaP90: pct(A.lineStd, 0.9), hatBosluk: med(A.lineGap), hatBoslukP90: pct(A.lineGap, 0.9),
  hatOrta: med(A.lineMid), kayma: corr(A.ballX, A.blockX), birlikte: med(A.lineVel), hucumEn: med(A.attWid), hucumBoy: med(A.attLen), destek: med(A.support), geride: med(A.rest),
};
console.log(`maç ${N} (${process.argv[3] === 'onemli' ? 'önemli anlar' : 'uzun özet'}), açık oyun örneği ${A.frames}`);
console.log(`SAVUNAN  blok boyu ${f1(out.blokBoy)} m (p90 ${f1(out.blokBoyP90)})  blok eni ${f1(out.blokEn)} m  hat sapması ${f1(out.hatSapma)} m (p90 ${f1(out.hatSapmaP90)})  hat boşluğu ${f1(out.hatBosluk)} m (p90 ${f1(out.hatBoslukP90)})`);
console.log(`         hat–orta saha ${f1(out.hatOrta)} m  kayma (top ↔ blok merkezi) r=${out.kayma.toFixed(2)}  hat birlikte hareket (hız sapması) ${out.birlikte.toFixed(2)} m/sn`);
console.log(`HÜCUM    eni ${f1(out.hucumEn)} m  boyu ${f1(out.hucumBoy)} m  topun 15 m çevresinde arkadaş ${f1(out.destek)}  son üçte birde 25 m+ geride ${f1(out.geride)}`);
console.log(`MEVKİ    stoper son üçte birde ${pc(A.cbHigh, A.roleN)}  forvet kendi üçte birinde ${pc(A.fwdDeep, A.roleN)}  bek ters kanatta ${pc(A.fbWrong, A.roleN)}`);
console.log(`HAREKET  hız (<2 | 2–4 | 4–5,5 | 5,5–7 | ≥7 m/sn): ${A.bands.map((x) => pc(x, A.bodySteps)).join(' | ')}  aynı anda kalkış ${pc(A.sync, A.syncN)}  üst üste arkadaş ${pc(A.overlap, A.pairN)}`);
if (A.errors.length) console.log(`HATA (ekran donar): ${A.errors.length} — ${A.errors.slice(0, 3).join(' | ')}`);
if (process.argv.includes('--json')) console.log(JSON.stringify(out));
