// Açık Artırma benzetimi: kural motoru (oyun.mjs) üç farklı oyuncu tipiyle binlerce kez oynatılır.
//   · herkes tam 5 madde alır, hiçbir madde kaybolmaz ya da iki kez satılmaz, · para eksiye düşmez, bütçe tutar,
//   · satış fiyatı son teklife eşittir, · oyun her zaman biter, · ilk açan olmak belirgin üstünlük sağlamaz.
//   node scripts/test_acik_artirma_benzetim.mjs [maç]      varsayılan 10.000
import assert from 'node:assert/strict';
import { yeniOyun, secenekler, hamle, harcanan, oynanabilir, BUTCE, SECIM, MADDE } from '../side-games/acik-artirma/oyun.mjs';
import { KONULAR } from '../side-games/acik-artirma/konular.mjs';
const N = Number(process.argv[2]) || 10000;
let a = 20270101; const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const konular = oynanabilir(KONULAR); assert.ok(konular.length >= 20, 'oynanabilir konu az: ' + konular.length);
for (const k of konular) { assert.equal(new Set(k.maddeler.map((m) => m.id)).size, k.maddeler.length, k.id + ': aynı madde iki kez'); assert.ok(k.maddeler.every((m) => m.ad && m.kunye), k.id + ': adı ya da künyesi boş madde'); }

// Her maddenin 1–10 arası bir değeri var; "değer" oyuncusu payına düşen bütçe kadar öder, diğerleri kuralları zorlar
const TIP = {
  deger: (s, o, d, kim) => { const p = s.oyuncular[kim], kalanYer = SECIM - p.secimler.length, v = d.get(s.maddeler[s.i].id), sinir = Math.min(p.para, Math.round((p.para / kalanYer) * (v / 5.5))), x = o.artirimlar.filter((m) => s.tur.teklif + m <= Math.max(1, sinir)); return x.length ? { tip: 'artir', miktar: x[0] } : null; },
  rastgele: (s, o) => (o.pas && rnd() < 0.5 ? null : { tip: 'artir', miktar: o.artirimlar[Math.floor(rnd() * o.artirimlar.length)] }),
  savurgan: (s, o) => ({ tip: 'artir', miktar: Math.max(...o.artirimlar) }),
};
const tipler = Object.keys(TIP), say = { acan: 0, diger: 0, esit: 0, hamle: 0, hediye: 0, parasiz: 0 };
for (let i = 0; i < N; i++) {
  const konu = konular[i % konular.length], s = yeniOyun({ konu, rnd }), d = new Map(s.maddeler.map((m) => [m.id, 1 + Math.floor(rnd() * 10)])), t = i % 2 ? ['deger', 'deger'] : [tipler[Math.floor(rnd() * 3)], tipler[Math.floor(rnd() * 3)]];
  let n = 0; const satis = [];
  const izle = () => { for (const e of s.olaylar) if (e.tip === 'satildi') { satis.push(e); if (e.neden === 'hediye') say.hediye++; if (e.neden === 'parasiz') say.parasiz++; } };
  izle();
  while (!s.bitti) {
    assert.ok(++n < 400, 'oyun bitmiyor'); const o = secenekler(s), lider = s.tur.lider, teklif = s.tur.teklif; assert.ok(o.artirimlar.length || o.pas, 'yapılacak hamle yok');
    for (const m of o.artirimlar) assert.ok(s.oyuncular[o.kim].para >= (o.tek ? 1 : teklif + m), 'parasından fazla teklif');
    if (n % 7 === 0) assert.throws(() => hamle(structuredClone(s), { tip: 'artir', miktar: 4 }), /geçersiz/);
    let h = o.artirimlar.length ? TIP[t[o.kim]](s, o, d, o.kim) : null; if (!h) h = o.pas ? { tip: 'pas' } : { tip: 'artir', miktar: o.artirimlar[0] };
    hamle(s, h); izle(); const e = s.olaylar.find((x) => x.tip === 'satildi' && x.neden === 'teklif'); if (e) { assert.equal(e.kim, lider, 'maddeyi son teklifi veren alır'); assert.equal(e.fiyat, teklif, 'fiyat son tekliftir'); }
    for (const p of s.oyuncular) { assert.ok(p.para >= 0, 'para eksiye düştü'); assert.equal(p.para + harcanan(p), BUTCE, 'bütçe tutmuyor'); assert.ok(p.secimler.length <= SECIM); }
  }
  say.hamle += n; const hepsi = s.oyuncular.flatMap((p) => p.secimler.map((m) => m.id)); assert.equal(satis.length, MADDE); assert.equal(new Set(hepsi).size, MADDE, 'madde kayboldu ya da iki kez satıldı'); for (const p of s.oyuncular) assert.equal(p.secimler.length, SECIM);
  if (i % 2) { const top = s.oyuncular.map((p) => p.secimler.reduce((x, m) => x + d.get(m.id), 0)), f = top[s.ilkAcan] - top[1 - s.ilkAcan]; say[f > 0 ? 'acan' : f < 0 ? 'diger' : 'esit']++; }
}
const pay = say.acan / (say.acan + say.diger); assert.ok(pay > 0.44 && pay < 0.56, `ilk açan olmak sonucu belirliyor: %${(100 * pay).toFixed(1)}`);
console.log(`Açık Artırma: ${N} maç, ${konular.length} konu, maç başına ${(say.hamle / N).toFixed(0)} hamle. Aynı stratejide ilk açan %${(100 * pay).toFixed(1)} kazanıyor; bedava giden ${say.hediye}, parasız dağıtılan ${say.parasiz} madde.`);
