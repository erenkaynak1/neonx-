// Draft XI maç ekranı, seyir: özetler sayfadaki yönetmen + taktik + fizik ile tarayıcısız oynatılır, kamera 60 kare/sn
// yürütülür. Denetlenenler:
//   kamera   top hep görüntüde, sıçrama yok, atak ilerledikçe yaklaşıyor, kurulumda bütün saha görünüyor
//   tekrar   her golün tekrarı var; vuruşu ve golü içeriyor, 3–8 sn sürüyor, görüntü kesintisinin üstünden geçmiyor ve
//            sahada görülenin aynısı; vuruştan itibaren top ve kale birlikte görüntüde
//   özet     hiçbir gol, öncesi gösterilmeden başlamıyor (penaltı, serbest vuruş ve kendi kalesine goller dahil)
//   top      yerden pas ayaktan hızlı çıkar, yolda hep yavaşlar, alıcının ayağında biter; ayaktaki top sıçramaz
//   hareket  atakta takım öne çıkıyor, savunma topa üşüşmüyor (gerçek maç ölçüleri taktik.mjs içinde)
import assert from 'node:assert/strict';
import { simulateMatch } from '../draft-xi/engine/match.mjs';
import { planTaktik } from '../draft-xi/ui/ortak.mjs';
import { buildState, highlights } from '../draft-xi/ui/mac/durum.mjs';
import { makeBody, makeBall, kick, stepBody, stepBall, separate, DT } from '../draft-xi/ui/mac/fizik.mjs';
import { basePositions } from '../draft-xi/ui/mac/taktik.mjs';
import { fromRel, GOAL_HALF, MX, MY } from '../draft-xi/ui/mac/saha.mjs';
import { createDirector } from '../draft-xi/ui/mac/yonetmen.mjs';
import { aimCamera, aimFilm, createCamera, tension, WIDE } from '../draft-xi/ui/mac/kamera.mjs';
import { createRecorder, filmLength, filmSpeed } from '../draft-xi/ui/mac/tekrar.mjs';
import { stadiumLayout } from '../draft-xi/ui/mac/stadyum.mjs';
import { ikiKadro } from './draft_xi_sim/kadro.mjs';

const N = Number(process.argv[2]) || 6, RATE = 1.6, FPS = 60;
const PLAN = ['dengeli', 'tikitaka', 'kontra', 'kanat', 'pres', 'otobus'], DIZI = ['4-3-3', '4-2-3-1', '4-4-2', '3-5-2', '4-1-4-1', '5-3-2'];
const box = stadiumLayout(374, 503.5, true), view = { w: 37400 / box.w, h: 50350 / box.h };
const tm = (s, p) => (s === 0 ? { X: p.x * MX, Y: p.y * MY } : { X: (100 - p.x) * MX, Y: (100 - p.y) * MY });
const ort = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const O = { kare: 0, oluKare: 0, disarida: 0, adim: [], zoomHiz: [], kurulum: [], son: [], gerilim: [0, 1], geride: [], cevre: [], gol: 0, film: [], filmKare: 0, filmYakin: [], kalesiz: 0, pas: [], hizlanan: 0, ayakta: 0, tekme: 0, hata: [] };

let hizi = 0, pas = null;   // topun son hızı ve yoldaki pas
for (let m = 0; m < N; m++) {
  const [home, away] = ikiKadro(900 + m, 'denge', 'denge', DIZI[m % 6], DIZI[(m * 5 + 2) % 6]);
  const r = simulateMatch({ home, away, seed: 700 + m, tacticHome: planTaktik(PLAN[m % 6]), tacticAway: planTaktik(PLAN[(m * 5 + 3) % 6]), frames: true });
  const S = buildState(r), P = {};
  for (const t of [home, away]) for (const p of Object.values(t.players)) P[p.id] = p;
  const base = () => S.lineup.map((l, s) => basePositions(r.teams[s].formation, l));
  const W = { lineup: S.lineup, tactic: S.tactic, time: 0, minute: 0, k: 0, attrs: S.lineup.map((l) => l.map((pl) => P[pl.id]?.attrs || {})), base: base(),
    bodies: S.lineup.map((l, s) => l.map((pl, i) => { const a = P[pl.id].attrs, bp = base()[s][i].def, q = S.F[0].p[s][i] || fromRel(s, bp.u, Math.min(bp.v * 0.85, 47)); return makeBody({ x: q.x, y: q.y, pac: a.pac, age: P[pl.id].age ?? 26, gk: pl.mevki === 'GK', posn: a.posn, dri: a.dri, seed: s * 11 + i + 1 }); })),
    ball: makeBall() };
  const cam = createCamera(), rec = createRecorder();
  let fade = null, gol = null;
  const dir = createDirector(S, W, { event: () => {}, cue: () => {}, goal: (k) => { gol = { k, at: W.time, team: S.E[k].team }; }, fade: (d) => { fade = { t0: W.time, d }; }, reshape: () => { W.base = base(); } });
  for (const h of highlights(S, { budget: 640, lead: 6 })) {
    const golde = S.E.findIndex((e, k) => k >= h.a && k <= h.b && e.type === 'goal');
    if (golde >= 0 && golde - h.a < 2) O.hata.push(`maç ${m}: ${S.E[golde].shotType || 'kendi kalesine'} golünün öncesi yok`);
    let bitti = false, acc = 0, kesik = true, saat = 0;
    gol = null; dir.play(h, () => { bitti = true; }); rec.cut();
    for (let t = 0; !bitti && t < 300 * FPS; t++) {
      acc += RATE / FPS;
      while (acc >= DT && !bitti) {
        acc -= DT; W.time += DT; saat += DT; dir.step(DT);
        for (const L of W.bodies) for (const b of L) if (b) stepBody(b, DT, W.minute);
        separate(W.bodies, DT, !!dir.ctl?.celebrate);
        const B = W.ball, ucus = B.flight, yer = { x: B.x, y: B.y }, durum = B.state;
        stepBall(B, DT, ([s, i]) => W.bodies[s][i]);
        topuDenetle(W, ucus, yer, durum);
        if (bitti) break;
        if (!gol || W.time < gol.at + 1) rec.push(W, dir.ctl);
        if (gol && !gol.film && W.time >= gol.at + 4.1) filmiDenetle(rec, W, gol, m);
      }
      if (bitti) break;
      const c = dir.ctl, karanlik = fade && W.time < fade.t0 + fade.d;
      if (fade && !karanlik) { fade = null; rec.cut(); }
      const g = tension(W, c, 30, 0); O.gerilim = [Math.max(O.gerilim[0], g), Math.min(O.gerilim[1], g)];
      if (!(g >= 0 && g <= 1)) O.hata.push(`gerilim ${g}`);
      const a = c.celebrate && W.time - gol.at > 1.25 ? WIDE : aimCamera(W, c, S.E[W.k + 1]?.type === 'shot');
      if (kesik || karanlik) { cam.snap(a); kesik = false; continue; }
      const once = { x: cam.x, y: cam.y, z: cam.z };
      const olu = W.ball.state === 'dead';                         // korner bayrağına konan top: kamera oraya yürüyerek döner
      cam.step(1 / FPS, a, olu ? null : W.ball, view);
      O.kare++;
      O.adim.push(Math.hypot((cam.x - once.x) * MX, (cam.y - once.y) * MY)); O.zoomHiz.push(Math.abs(cam.z - once.z) * FPS);
      if (!(cam.z >= 0.98 && cam.z <= 2)) O.hata.push(`yakınlık ${cam.z}`);
      const e = kenar(cam);
      if (olu) O.oluKare++;
      else if (Math.abs(W.ball.x - e.x) > e.hw + 0.3 || Math.abs(W.ball.y - e.y) > e.hh + 0.3) O.disarida++;
      if (c.poss == null || c.set || c.celebrate || c.dead || saat < 1 || t % 6) continue;
      const top = tm(c.poss, W.ball), att = W.bodies[c.poss].filter((b, i) => b && S.lineup[c.poss][i].mevki !== 'GK').map((b) => tm(c.poss, b)), def = W.bodies[1 - c.poss].filter((b, i) => b && S.lineup[1 - c.poss][i].mevki !== 'GK').map((b) => tm(c.poss, b));
      if (top.Y < 40) O.kurulum.push(cam.z);
      if (top.Y > 75) {
        O.son.push(cam.z); O.geride.push(att.filter((p) => p.Y < 52.5).length);
        if (W.ball.owner?.[0] === c.poss) O.cevre.push(def.filter((p) => Math.hypot(p.X - top.X, p.Y - top.Y) < 10).length);
      }
    }
    if (gol && !gol.film) O.hata.push(`maç ${m}: golün tekrarı yok (olay ${gol.k}, ${S.E[gol.k].shotType || 'kendi kalesine'})`);
  }
}

// topun hızı adım adım: pas yavaşlar, alıcıda biter, ayaktaki top bir anda fırlamaz
function topuDenetle(W, ucus, yer, durum) {
  const B = W.ball, v = Math.hypot((B.x - yer.x) * MX, (B.y - yer.y) * MY) / DT;
  if (ucus?.who && ucus.kind === 'ground') {
    if (pas?.f !== ucus) pas = { f: ucus, ilk: v, son: v, bitti: 0 };
    else if (B.flight === ucus) { if (v > pas.son + 0.4) O.hizlanan++; pas.son = v; }
    if (B.flight !== ucus) pas.bitti = W.time;
  }
  if (pas?.bitti) {
    const alindi = B.state === 'held' && B.owner[0] === pas.f.who[0] && B.owner[1] === pas.f.who[1];
    if (alindi || W.time > pas.bitti + 1) { O.pas.push({ ilk: pas.ilk, son: pas.son, gec: alindi ? W.time - pas.bitti : 9, L: pas.f.L }); pas = null; }
  }
  if (durum === 'held' && B.state === 'held') { O.ayakta += DT; if (v - hizi > 5) O.tekme++; }
  hizi = v;
}
// görüntünün ortası ve yarı eni/boyu: çizimdeki gibi sahada tutulur
function kenar(cam) {
  const orta = (v, yari, alt, ust) => (ust - alt > 2 * yari ? Math.min(ust - yari, Math.max(alt + yari, v)) : 50);
  const hw = view.w / cam.z / 2, hh = view.h / cam.z / 2;
  return { hw, hh, x: orta(cam.x, hw, -2, 102), y: orta(cam.y, hh, -2.7, 102.7) };
}
function filmiDenetle(rec, W, gol, m) {
  gol.film = true; O.gol++;
  const p = rec.plan();
  if (!p) { gol.film = false; return; }
  const ad = `maç ${m} golü`, sn = filmLength(p); O.film.push(sn);
  if (!(p.a < p.shot && p.shot < p.goal && p.goal < p.b)) O.hata.push(`${ad}: sıra bozuk ${JSON.stringify(p)}`);
  if (!(sn > 2.5 && sn < 8)) O.hata.push(`${ad}: tekrar ${sn.toFixed(1)} sn`);
  const f = rec.world(W); let onceki = null;
  for (let u = p.a; u <= p.b; u += 0.5) {
    f.at(u);
    if (!(filmSpeed(p, u) > 0.3 && filmSpeed(p, u) <= 1.5)) O.hata.push(`${ad}: hız`);
    const yer = [...f.W.bodies.flat().map((b) => (b ? [b.x, b.y] : null)), [f.W.ball.x, f.W.ball.y]];
    if (onceki) yer.forEach((q, i) => { const o = onceki[i]; if (!q || !o) return; const d = Math.hypot((q[0] - o[0]) * MX, (q[1] - o[1]) * MY) / (0.5 * DT); if (d > (i === 22 ? 45 : 14)) O.hata.push(`${ad}: ${i === 22 ? 'top' : 'oyuncu ' + i} ${d.toFixed(0)} m/sn (kare ${u - p.goal})`); });
    onceki = yer;
  }
  f.at(p.a);
  const kam = createCamera(); kam.snap(aimFilm(f.W.ball, p, gol.team, view));
  for (let u = p.a; u < p.b; u += filmSpeed(p, u) / FPS / DT) {
    f.at(u); kam.step(1 / FPS, aimFilm(f.W.ball, p, gol.team, view), f.W.ball, view);
    const k = kenar(kam), kale = gol.team === 0 ? 100 : 0;
    O.filmKare++;
    if (Math.abs(f.W.ball.x - k.x) > k.hw || Math.abs(f.W.ball.y - k.y) > k.hh) O.hata.push(`${ad}: top tekrarın dışında (kare ${(u - p.shot).toFixed(0)})`);
    if (u >= p.shot && (Math.abs(50 - k.x) + GOAL_HALF > k.hw || Math.abs(kale - k.y) > k.hh)) O.kalesiz++;
    if (u >= p.shot) O.filmYakin.push(kam.z);
  }
  f.at(p.goal + 3);
  const b = f.W.ball, cizgi = gol.team === 0 ? b.y - 100 : -b.y;
  if (!(cizgi > 0 && Math.abs(b.x - 50) < GOAL_HALF + 0.5)) O.hata.push(`${ad}: top kalede bitmiyor (${b.x.toFixed(1)}, ${b.y.toFixed(1)})`);
}

const p = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)];
console.log(`${N} maç, ${O.kare} kare, ${O.gol} gol`);
console.log(`kamera: top görüntü dışında %${((100 * O.disarida) / (O.kare - O.oluKare)).toFixed(2)} · kare başına kayma p99 ${p(O.adim, 0.99).toFixed(2)} m, en çok ${p(O.adim, 0.99999).toFixed(2)} m · yakınlık kurulumda ${ort(O.kurulum).toFixed(2)}, son 30 metrede ${ort(O.son).toFixed(2)} · yakınlaşma hızı en çok ${p(O.zoomHiz, 0.99999).toFixed(2)}/sn`);
console.log(`tekrar: ${O.film.length} film, ${Math.min(...O.film).toFixed(1)}–${Math.max(...O.film).toFixed(1)} sn, ortalama ${ort(O.film).toFixed(1)} sn · vuruşta yakınlık ${ort(O.filmYakin).toFixed(2)}, kale görünmeyen kare %${((100 * O.kalesiz) / O.filmKare).toFixed(2)}`);
console.log(`hareket: top son 30 metredeyken kendi yarısında ${ort(O.geride).toFixed(2)} hücumcu, topun 10 m çevresinde ${ort(O.cevre).toFixed(2)} savunmacı`);
const uzun = O.pas.filter((x) => x.L > 12);
console.log(`top: ${O.pas.length} yerden pas, 12 m üstünde çıkış ${ort(uzun.map((x) => x.ilk)).toFixed(1)} → varış ${ort(uzun.map((x) => x.son)).toFixed(1)} m/sn · 0,15 sn içinde ayakta %${((100 * O.pas.filter((x) => x.gec < 0.15).length) / O.pas.length).toFixed(0)} · yolda hızlanan kare ${O.hizlanan} · ayaktaki topun fırlaması dakikada ${(O.tekme / (O.ayakta / 60)).toFixed(1)}`);
assert.deepEqual(O.hata.slice(0, 8), [], 'seyir hataları');
assert.ok(ort(uzun.map((x) => x.son)) < 0.65 * ort(uzun.map((x) => x.ilk)), 'pas yolda yavaşlamalı');
assert.equal(O.hizlanan, 0, 'yerdeki pas yolda hızlanmaz');
assert.ok(O.pas.filter((x) => x.gec < 0.15).length > 0.9 * O.pas.length, 'pas alıcının ayağında bitmeli (önce %36; kalanında top boşta ölüyordu)');
assert.ok(O.tekme / (O.ayakta / 60) < 6, 'ayaktaki top fırlamamalı (önce dakikada 39)');
assert.ok(O.disarida / (O.kare - O.oluKare) < 0.005, 'top görüntüde kalmalı');
assert.ok(p(O.adim, 0.99999) < 1.5 && p(O.zoomHiz, 0.99999) < 1.2, 'kamera sıçramamalı');
assert.ok(ort(O.kurulum) < 1.2 && ort(O.son) > 1.5, 'kamera atakla yaklaşmalı, kurulumda bütün sahayı göstermeli');
assert.ok(O.gerilim[0] === 1 && O.gerilim[1] < 0.1, 'gerilim sakin oyunda düşük, şutta tam');
assert.equal(O.film.length, O.gol, 'her golün tekrarı olmalı');
assert.ok(O.kalesiz / O.filmKare < 0.01 && ort(O.filmYakin) > 2.2, 'tekrar yakından ve kaleyle birlikte');
assert.ok(ort(O.geride) < 2.3, 'atakta takım öne çıkmalı (önce 3,1; gerçek 1,1)');
assert.ok(ort(O.cevre) < 3.5, 'savunma topa üşüşmemeli (önce 3,8)');
// topun yolu adım boyuna bağlı değil: havadan iner, seker, yuvarlanır ve durur
const yol = (dt) => { const b = Object.assign(makeBall(), { x: 20, y: 20 }), iz = []; kick(b, { x: 45, y: 50 }, 2, 'air', 6); for (let i = 1; i <= 8 / dt; i++) { stepBall(b, dt); if (i % Math.round(0.1 / dt) === 0) iz.push([b.x * MX, b.y * MY, b.z]); } assert.equal(b.state, 'dead'); return iz; };
const seyrek = yol(0.1);
yol(DT).forEach((q, i) => assert.ok(Math.hypot(...q.map((v, k) => v - seyrek[i][k])) < 0.02, `adım boyu topun yolunu değiştiriyor (${i / 10} sn)`));
console.log('Seyir: kamera, tekrar ve takım hareketi sınırların içinde.');
