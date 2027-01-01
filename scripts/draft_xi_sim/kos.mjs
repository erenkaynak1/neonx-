// Draft XI büyük simülasyonları (tohumlu, tekrar üretilebilir, çok çekirdekli).
//   node scripts/draft_xi_sim/kos.mjs genel   --mac 50000   rastgele kadro × rastgele taktik: kalibrasyon, ayar etkileri, karşı ayarlar
//   node scripts/draft_xi_sim/kos.mjs plan    --mac 40      6×6 hazır plan × 8 kadro profili (aynalı: kadrolar yer değiştirir)
//   node scripts/draft_xi_sim/kos.mjs kirmizi --mac 5000    zorlanmış kırmızı kart senaryoları (aynı maç kartsız da oynanır)
//   node scripts/draft_xi_sim/kos.mjs guc     --mac 1000    güç farkı merdiveni (+0 … +10 özellik puanı)
//   node scripts/draft_xi_sim/kos.mjs birlestir a.json b.json … --json hepsi.json   parça parça koşulan sonuçları toplar
// Ortak seçenekler: --cekirdek 2 --tohum 1 --json dosya.json
// Uzun koşular parçalara bölünür (her parça ayrı --tohum ve --json): makine kapanırsa yalnız son parça kaybolur.
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ikiKadro, PROFILLER, FORMS, rng } from './kadro.mjs';
import { AYAR, PLAN_ID, dakika, denetle, oyna, planTaktik, rastgeleTaktik } from './olcum.mjs';

const { ENGINE_VERSION } = await import(process.env.DXI_MOTOR || '../../draft-xi/engine/match.mjs');
const PROFIL = Object.keys(PROFILLER);
const ekle = (o, k, v = 1) => { o[k] = (o[k] || 0) + v; };
/** iki sayaç ağacını toplar (sayılar toplanır, diziler birleşir) */
export function birlestir(a, b) {
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') a[k] = (a[k] || 0) + v;
    else if (Array.isArray(v)) a[k] = (a[k] || []).concat(v);
    else birlestir(a[k] ||= {}, v);
  }
  return a;
}
/** sonuç sayacı: n, puan, averaj, averaj karesi, gol */
const sonuc = (o, k, gf, ga) => { const x = (o[k] ||= { n: 0, w: 0, d: 0, gd: 0, gd2: 0, gf: 0 }); x.n++; if (gf > ga) x.w++; else if (gf === ga) x.d++; x.gd += gf - ga; x.gd2 += (gf - ga) ** 2; x.gf += gf; };

const MODLAR = {
  genel(i, T, C) {
    const r = rng(C.tohum * 1000003 + i), pa = PROFIL[Math.floor(r() * PROFIL.length)], pb = PROFIL[Math.floor(r() * PROFIL.length)];
    const [ev, dep] = ikiKadro(Math.floor(r() * 2 ** 31), pa, pb), tohum = Math.floor(r() * 2 ** 31);
    const plan = i % 4 === 0 ? [0, 1].map(() => PLAN_ID[Math.floor(r() * PLAN_ID.length)]) : null;
    const t = plan ? plan.map(planTaktik) : [rastgeleTaktik(r), rastgeleTaktik(r)];
    const m = oyna(ev, dep, tohum, t[0], t[1]), dk = dakika(m);
    for (const h of denetle(m)) (T.sorun ||= []).push(`#${i} tohum ${tohum}: ${h}`);
    ekle(T, 'mac'); const [a, b] = m.score, S = T.ist ||= {};
    for (const s of [0, 1]) for (const [k, v] of Object.entries(m.stats[s])) ekle(S, k, v);
    ekle(T.skor ||= {}, `${Math.min(a, 6)}-${Math.min(b, 6)}`); ekle(T, 'golMac2', (a + b) ** 2);
    ekle(T, a > b ? 'evG' : a < b ? 'depG' : 'ber'); if (a + b === 0) ekle(T, 'golsuz'); if (Math.abs(a - b) >= 4) ekle(T, 'fark4');
    const oyuncuGol = {};
    for (const e of m.events) {
      if (e.type === 'goal') { ekle(T.golDk ||= {}, Math.min(8, Math.floor(dk(e.t) / 10))); ekle(T.golTip ||= {}, e.shotType || '?'); ekle(oyuncuGol, e.p); }
      if (e.type === 'foul' && e.card === 'red') ekle(T.kirmiziDk ||= {}, Math.min(8, Math.floor(dk(e.t) / 10)));
      if (e.type === 'shot') ekle(T.sutTip ||= {}, e.shotType || '?');
    }
    for (const v of Object.values(oyuncuGol)) if (v >= 3) ekle(T, 'hatTrick');
    const mev = Object.fromEntries(m.teams.flatMap((x) => x.lineup.map((p) => [p.id, p.mevki])));
    for (const [id, v] of Object.entries(oyuncuGol)) ekle(T.golMevki ||= {}, mev[id] || '?', v);
    ekle(T.motm ||= {}, mev[m.motm.id]);
    // güç farkı (kimyalı uygunluk) → sonuç
    const fark = Math.round(ev.guc - dep.guc); for (const [f, x, y] of [[fark, a, b], [-fark, b, a]]) if (f >= 0) sonuc(T.guc ||= {}, Math.min(12, f), x, y);
    // güçten arındırılmış averaj: ayarlar rastgele dağıtıldığı için sınır ortalamaları yansızdır
    if (!plan) for (const [ben, o, x, y] of [[t[0], t[1], a, b], [t[1], t[0], b, a]]) for (const k of Object.keys(AYAR)) {
      sonuc((T.ayar ||= {})[k] ||= {}, ben[k], x, y);
      for (const k2 of Object.keys(AYAR)) sonuc(((T.karsi ||= {})[k] ||= {})[k2] ||= {}, ben[k] + '|' + o[k2], x, y);
      for (const k2 of Object.keys(AYAR)) if (k < k2) sonuc((T.ikili ||= {})[k + '+' + k2] ||= {}, ben[k] + '|' + ben[k2], x, y);
    } else sonuc(T.planlar ||= {}, plan.join('|'), a, b), sonuc(T.planlar, plan.slice().reverse().join('|'), b, a);
    sonuc(T.profil ||= {}, pa + '|' + pb, a, b); sonuc(T.dizilis ||= {}, ev.formation, a, b); sonuc(T.dizilis, dep.formation, b, a);
  },
  // aynı iki kadro, aynı tohum; planlar yer değiştirir: kadro farkı ve ev sahibi etkisi birbirini götürür
  plan(i, T, C) {
    const P = PLAN_ID.length, B = PROFIL.length, x = Math.floor(i / (P * P)), a = PLAN_ID[i % P], b = PLAN_ID[Math.floor(i / P) % P], pr = PROFIL[x % B];
    const [k1, k2] = ikiKadro(C.tohum * 7919 + x * 31 + (i % (P * P)), pr, pr), tohum = C.tohum * 104729 + i;
    for (const [ta, tb, ters] of [[a, b, 0], [b, a, 1]]) {
      const m = oyna(k1, k2, tohum, planTaktik(ta), planTaktik(tb)); for (const h of denetle(m)) (T.sorun ||= []).push(`plan #${i}: ${h}`);
      const [gf, ga] = ters ? [m.score[1], m.score[0]] : m.score, [xf, xa] = ters ? [m.stats[1].xg, m.stats[0].xg] : [m.stats[0].xg, m.stats[1].xg];
      sonuc(T.matris ||= {}, a + '|' + b, gf, ga); ekle(T.ofsayt ||= {}, a + '|' + b, m.stats[ters].offsides); ekle(T.xg ||= {}, a + '|' + b, (xf - xa) / 10000); sonuc((T.profilMatris ||= {})[pr] ||= {}, a + '|' + b, gf, ga); ekle(T, 'mac');
    }
  },
  kirmizi(i, T, C) {
    const r = rng(C.tohum * 15485863 + i), pr = PROFIL[Math.floor(r() * 5)];
    const [ev, dep] = ikiKadro(Math.floor(r() * 2 ** 31), pr, pr), tohum = Math.floor(r() * 2 ** 31), tE = rastgeleTaktik(r), tD = rastgeleTaktik(r);
    const side = r() < 0.5 ? 0 : 1, K = [ev, dep][side], slotlar = Object.keys(K.players), slot = slotlar[Math.floor(r() * slotlar.length)], dk = 1 + Math.floor(r() * 85), iki = i % 10 === 0;
    const kart = [{ side, slot, dk }]; if (iki) kart.push({ side, slot: slotlar[Math.floor(r() * slotlar.length)], dk: dk + 1 + Math.floor(r() * 5) });
    const tam = oyna(ev, dep, tohum, tE, tD), m = oyna(ev, dep, tohum, tE, tD, C.motor, { kirmizi: kart });
    for (const h of denetle(m)) (T.sorun ||= []).push(`kırmızı #${i}: ${h}`);
    ekle(T, 'mac', 2); const mev = tam.teams[side].lineup.find((p) => p.slot === slot).mevki;
    const G = mev === 'GK' ? 'Kaleci' : mev === 'CB' ? 'Stoper' : ['LB', 'RB', 'LWB', 'RWB'].includes(mev) ? 'Bek' : ['DM', 'CM', 'LM', 'RM', 'AM'].includes(mev) ? 'Orta saha' : 'Forvet/kanat';
    for (const [ad, x] of [['tam', tam], ['eksik', m]]) {
      const d = dakika(x), don = x.events.find((e) => e.type === 'foul' && e.card === 'red' && e.kind === 'deney')?.t, F = { on: 0, on1: 0 };
      for (const e of x.events) if (e.type === 'goal' && (ad === 'eksik' && don != null ? e.t >= don : d(e.t) >= dk)) F[e.team === side ? 'on' : 'on1']++;
      for (const g of ['Hepsi', iki ? 'İki kart' : G, 'dk ' + (dk <= 30 ? '1–30' : dk <= 60 ? '31–60' : '61–85')]) {
        const o = ((T.kirmizi ||= {})[g] ||= {})[ad] ||= { n: 0, sure: 0, gol: 0, yenen: 0, w: 0, d: 0 };
        o.n++; o.sure += 90 - dk; o.gol += F.on; o.yenen += F.on1; const [gf, ga] = side ? [x.score[1], x.score[0]] : x.score; if (gf > ga) o.w++; else if (gf === ga) o.d++;
      }
    }
  },
  guc(i, T, C) {
    const ADIM = [0, 2, 4, 6, 8, 10], ek = ADIM[i % ADIM.length], [ev, dep] = ikiKadro(C.tohum * 32452843 + Math.floor(i / ADIM.length), 'siradan', 'siradan');
    const ust = { ...ev, players: Object.fromEntries(Object.entries(ev.players).map(([s, p]) => [s, { ...p, attrs: Object.fromEntries(Object.entries(p.attrs).map(([k, v]) => [k, Math.min(99, v + ek)])) }])) };
    for (const ters of [0, 1]) { const m = oyna(ters ? dep : ust, ters ? ust : dep, C.tohum * 49979687 + i, planTaktik('dengeli'), planTaktik('dengeli')); sonuc(T.merdiven ||= {}, ek, m.score[ters], m.score[1 - ters]); ekle(T, 'mac'); }
  },
};
const ADET = { genel: (n) => n, plan: (n) => PLAN_ID.length ** 2 * PROFIL.length * n, kirmizi: (n) => n, guc: (n) => 6 * n };

if (!isMainThread) {
  const C = workerData; if (C.mod === 'kirmizi') C.motor = await (await import('./kirmizi-motor.mjs')).kirmiziMotor();
  const T = {}; let son = Date.now();
  for (let i = C.k; i < C.N; i += C.K) { MODLAR[C.mod](i, T, C); if (Date.now() - son > 20000) { son = Date.now(); parentPort.postMessage({ i }); } }
  parentPort.postMessage({ T });
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mod, ...a] = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
  const { rapor } = await import('./rapor.mjs');
  if (mod === 'birlestir') {
    const J = a.filter((f, i) => f.endsWith('.json') && a[i - 1] !== '--json').map((f) => JSON.parse(readFileSync(f, 'utf8')));
    for (const x of J) if (x.motor !== J[0].motor || x.mod !== J[0].mod) throw new Error('yalnız aynı motorun aynı türdeki koşuları toplanır');
    if (new Set(J.map((x) => String(x.tohum))).size !== J.length) throw new Error('iki parça aynı tohumla koşulmuş: aynı maçlar iki kez sayılırdı');
    const T = {}; for (const { motor, mod: m, tohum, profiller, dizilisler, ...x } of J) birlestir(T, x);
    const S = { motor: J[0].motor, mod: J[0].mod, tohum: J.map((x) => x.tohum).join(', '), profiller: J[0].profiller, dizilisler: J[0].dizilisler, ...T };
    if (opt('json')) writeFileSync(opt('json'), JSON.stringify(S));
    console.log(rapor(S)); process.exit(S.sorun?.length ? 1 : 0);
  }
  if (!MODLAR[mod]) { console.error('mod: ' + Object.keys(MODLAR).join(' | ') + ' | birlestir'); process.exit(2); }
  const n = +opt('mac', { genel: 2000, plan: 2, kirmizi: 200, guc: 100 }[mod]), K = +opt('cekirdek', availableParallelism()), tohum = +opt('tohum', 1), N = ADET[mod](n), t0 = Date.now();
  const T = {};
  await Promise.all([...Array(K).keys()].map((k) => new Promise((ok, hata) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { mod, k, K, N, tohum } });
    w.on('message', (m) => (m.T ? (birlestir(T, m.T), ok()) : k === 0 && process.stderr.write(`\r%${Math.round((100 * m.i) / N)} `))); w.on('error', hata);
  })));
  const J = { motor: ENGINE_VERSION, mod, tohum, N, sureSn: Math.round((Date.now() - t0) / 1000), profiller: PROFIL, dizilisler: FORMS, ...T };
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(J));
  console.log(rapor(J));
  if (T.sorun?.length) process.exitCode = 1;
}
