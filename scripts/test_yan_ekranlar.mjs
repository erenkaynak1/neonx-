// Yan oyunların yalnızca tarayıcıda görülen davranışları. Kural ve veri testleri bunları fark etmez.
//   node scripts/test_yan_ekranlar.mjs
// Tarayıcı öykünmesidir; gerçek cihaz testi yerine geçmez. Gerekenler: playwright ve Chrome (CHROMIUM_PATH).
import assert from 'node:assert/strict';
import { kur, bitir, bekle, kadar } from './cevrimici/duzenek.mjs';

// ilk giriş öğreticisi kapalı, izin sorusu yanıtlanmış (hiçbir ek çerez ve reklam izni yok)
const INIT = `{const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /^nx\\.tutorial\\./.test(k)?'1':/^neon-consent-v2:/.test(k)?'{"v":2,"ads":false,"analytics":false}':g.call(this,k)}}`;
const AA = 'https://neonxi-hakem.erenkynk50.workers.dev/**', kok = process.env.KAYNAK_KOK || undefined;   // KAYNAK_KOK: başka bir ağaca karşı
const hatalar = []; let n = 0;
/** takılan bir bölüm ötekileri bekletmesin */
const sureli = (v, ms) => { let z; return Promise.race([v, new Promise((_, r) => { z = setTimeout(() => r(new Error(`${ms / 1000} saniyede bitmedi`)), ms); })]).finally(() => clearTimeout(z)); };
const bolum = async (ad, f) => { try { await sureli(f(), 120000); n++; console.log(`geçti  ${ad}`); } catch (e) { hatalar.push(ad); console.log(`KALDI  ${ad}\n       ${String(e.message).split('\n').slice(0, 4).join('\n       ')}`); } };
// sayfaların kendi değişkenlerine bakmak için açılan kapılar; oyunun kodu aynen çalışır
const KAPI = {
  'fethet/fethet-game-v2.js': [['  function offerEnd() {', '  window.__FX = { S, offerEnd: () => offerEnd(), askBack: () => askBack(), ciz: (hl) => renderBoard(hl) };\n  function offerEnd() {']],
  'acik-artirma/aa-ui.mjs': [['let S = null; // oyun durumu', 'let S = null; // oyun durumu\nwindow.__AA = { get S() { return S; }, sonuc: () => sonuc(), yeni: () => baslat() };']],
  'higher-lower/hl-game-v1.js': [['  const S = { players: []', '  const S = window.__HL = { players: []']],
  'en11/index.html': [['    function pickRandomMetric(){', '    window.__EN={sec:function(){pickRandomMetric();return S.metric},oyna:function(m){makeGame(["a","b"],m,"max",null)},hazir:function(){return METRICS.filter(metricReady).length}};\n    function pickRandomMetric(){']],
};
const k = await kur({ kok, degistir: KAPI });

const ac = async (uid, yol, ekran) => { const o = await k.oyuncu(uid, uid, { init: INIT, ...(ekran ? { ekran } : {}) }), p = await o.sayfa(yol); return { o, p }; };

await bolum('Saha Fethi: "SONUCU GÖR" ve "OYUNA DÖN" her ekranda alt çubuğun üstünde, tamamı dokunulabilir', async () => {
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [844, 390], [1280, 800]]) {
    const { p } = await ac(`f${w}x${h}`, 'side-games/fethet/index.html', { width: w, height: h });
    assert.ok(await kadar(() => p.evaluate(() => !!window.__FX && !!document.querySelector('.nx-nav')), 15000), 'sayfa açılmadı');
    for (const [ad, secici] of [['offerEnd', '#fxBitir'], ['askBack', '#fxIdle']]) {
      const s = await p.evaluate(([ad, secici]) => { window.__FX[ad](); const b = document.querySelector(secici), r = b.getBoundingClientRect(), c = document.querySelector('.nx-nav').getBoundingClientRect(); let acik = 0, hepsi = 0;
        for (let y = r.top + 3; y < r.bottom - 2; y += 4) for (let x = r.left + 14; x < r.right - 13; x += 14) { hepsi++; if (document.elementFromPoint(x, y)?.closest(secici)) acik++; }
        b.remove(); return { acik, hepsi, alt: r.bottom, ust: r.top, cubuk: c.top }; }, [ad, secici]);
      assert.ok(s.hepsi > 20 && s.acik === s.hepsi, `${w}×${h} ${secici}: ${s.hepsi} noktadan ${s.acik} tanesi düğmeye değiyor (düğme ${Math.round(s.ust)}–${Math.round(s.alt)}, çubuk ${Math.round(s.cubuk)})`);
      assert.ok(s.alt <= s.cubuk - 6, `${w}×${h} ${secici}: alt çubuğa yapışık (${Math.round(s.alt)} / ${Math.round(s.cubuk)})`);
    }
    await p.close();
  }
});

await bolum('Saha Fethi: telefonda harita, oyuncunun kendi üssünü gösterir (üsler karılıyor, doğudaki üs ekranın dışında kalıyordu)', async () => {
  const g = await kur({ kok, degistir: KAPI, gecikme: { 'assets/map-art.webp': 4000 } });   // harita resmi geç iner: yeri baştan ayrılmış olmalı
  const p = await (await g.oyuncu('fx', 'fx', { init: INIT, ekran: { width: 360, height: 640 } })).sayfa('side-games/fethet/index.html'); assert.ok(await kadar(() => p.evaluate(() => { const b = document.querySelector('[data-view=bots]'); b?.click(); return !!b; }), 15000));
  await p.evaluate(() => { document.querySelector('[data-count="4"]').click(); document.getElementById('fxPlay').click(); }); assert.ok(await kadar(() => p.evaluate(() => document.querySelectorAll('.fx-reg').length > 40), 15000), 'harita çizilmedi');
  const s = await p.evaluate(() => { const S = window.__FX.S, gor = (id) => { const w = document.querySelector('.fx-mapwrap').getBoundingClientRect(), r = [...document.querySelectorAll('.fx-reg')].find((e) => e.dataset.id === id).getBoundingClientRect(), x = r.left + r.width / 2; return x > w.left && x < w.right; }, o = {};
    S.players.forEach((_, i) => { S.me = i; window.__FX.ciz(); o[S.players[i].base] = gor(S.players[i].base); });
    const b = S.players.find((x) => x.base === 'URF') || S.players[3]; S.me = S.players.indexOf(b); window.__FX.ciz(['EDİ']); o.parlayan = gor('EDİ');   // seçilecek bölge varsa o görünür
    window.__FX.ciz(); const yer = document.querySelector('.fx-mapwrap').scrollLeft; b.alive = false; window.__FX.ciz(); o.elenen = Math.abs(document.querySelector('.fx-mapwrap').scrollLeft - yer) < 2 && yer > 50; return o; });
  assert.deepEqual(Object.entries(s).filter(([, v]) => !v), [], 'görünmeyen: ' + JSON.stringify(s)); assert.ok(Object.keys(s).length === 6, JSON.stringify(s)); await g.kapat();
});

await bolum('Açık Artırma: hakem geç karar verirse menüye dönen ya da yeni oyun açan oyuncunun ekranı değişmez', async () => {
  for (const [ad, secici, karar] of [['bekleyen oyuncu', null, true], ['MENÜ', '#aaMenu', true], ['‹', '#aaHome', true], ['YENİ OYUN', '#aaNew', true], ['MENÜ, hakeme ulaşılamıyor', '#aaMenu', false]]) {
    const { p } = await ac('a' + ad.length + (karar ? 1 : 0), 'side-games/acik-artirma/index.html'); let soruldu = 0;
    await p.route(AA, async (r) => { soruldu++; await bekle(1200); if (!karar) return r.abort();
      const m = await p.evaluate(() => window.__eskiAdlar); return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ sira: [0, 1], karar: { kazanan: 'Taraf 1', ozet: 'DENEME KARARI', maddeler: [], soygun: { madde: m[0], neden: 'ucuz' }, hata: { madde: m[1], neden: 'pahalı' } } }) }); });
    assert.ok(await kadar(() => p.evaluate(() => !!window.__AA && !!document.querySelector('.sgm-mode')), 20000), 'menü açılmadı');
    await p.evaluate(() => { window.__AA.yeni(); });   // beklenmez: oyunun tamamı bu sözün içinde oynanır
    assert.ok(await kadar(() => p.evaluate(() => window.__AA.S?.maddeler?.length >= 10), 10000), 'oyun başlamadı');
    await p.evaluate(() => { const s = window.__AA.S; s.oyuncular.forEach((o, i) => { o.secimler = s.maddeler.slice(i * 5, i * 5 + 5).map((x) => ({ ...x, fiyat: 10 })); }); s.bitti = true; window.__eskiAdlar = s.oyuncular.map((o) => o.secimler[0].ad); window.__AA.sonuc(); });
    assert.ok(await kadar(() => soruldu > 0, 8000), 'hakeme sorulmadı');
    if (secici) await p.evaluate((q) => document.querySelector(q).click(), secici);
    const geldi = await kadar(() => p.evaluate(() => /DENEME KARARI/.test(document.body.innerText) || (!!window.__cikti && !!document.querySelector('.aa-result'))), karar ? 4000 : 6000);
    const son = await p.evaluate(() => ({ sonuc: !!document.querySelector('.aa-result'), menu: !!document.querySelector('.sgm-mode') }));
    if (!secici) assert.ok(geldi && son.sonuc, 'bekleyen oyuncuya karar gösterilmedi');
    else { assert.ok(!geldi && !son.sonuc, `${ad}: eski maçın sonucu ekrana geldi`); if (secici !== '#aaNew') assert.ok(son.menu, `${ad}: menü kayboldu`); }
    await p.close();
  }
});

await bolum('Higher or Lower: "‹" ile bırakılan seri rekor olarak kaydedilir', async () => {
  const { p } = await ac('h1', 'side-games/higher-lower/index.html'); assert.ok(await kadar(() => p.evaluate(() => { document.querySelector('[data-view="local"]')?.click(); const b = document.getElementById('hlPlay'); if (!b || b.disabled) return false; b.click(); return true; }), 15000), 'OYUNU BAŞLAT yok');
  assert.ok(await kadar(() => p.evaluate(() => !!document.getElementById('hlQuit') && !window.__HL.busy), 8000), 'oyun başlamadı');
  await p.evaluate(() => { window.__HL.streak = 7; document.getElementById('hlQuit').click(); });
  const rekor = () => p.evaluate(() => { document.querySelector('[data-view="local"]')?.click(); return /KİŞİSEL REKOR\s*7\b/.test(document.querySelector('.hl-mybest')?.innerText || ''); });
  assert.ok(await kadar(rekor, 4000), 'menüdeki kişisel rekor 7 değil: ' + await p.evaluate(() => document.querySelector('.hl-mybest')?.innerText));
  await p.reload(); assert.ok(await kadar(rekor, 15000), 'rekor sayfa yenilenince kayboldu'); await p.close();
});

await bolum('EN 11: son maçın parametresi hemen arkasından gelmez', async () => {
  const { p } = await ac('e1', 'side-games/en11/index.html'); assert.ok(await kadar(() => p.evaluate(() => window.__EN?.hazir() > 5), 20000), 'parametreler hazır değil');
  const s = await p.evaluate(() => { let ayni = 0; const farkli = new Set(); for (let i = 0; i < 3000; i++) { const m = window.__EN.sec(); window.__EN.oyna(m); farkli.add(m); if (window.__EN.sec() === m) ayni++; } return { ayni, farkli: farkli.size, hazir: window.__EN.hazir() }; });
  assert.equal(s.ayni, 0, `3.000 maçta ${s.ayni} kez aynı parametre arka arkaya geldi`); assert.equal(s.farkli, s.hazir, 'bazı parametreler hiç seçilmiyor'); await p.close();
});

await bolum('Futbol Imposter online: son 20 turda sorulan futbolcu tekrar sorulmaz', async () => {
  const { p } = await ac('i1', 'side-games/futbol-imposter.html'); assert.ok(await kadar(() => p.evaluate(() => typeof startOnlineRound === 'function' && typeof state === 'object' && !!document.querySelector('.nx-imp-mode')), 20000), 'oyun açılmadı');
  const tekrar = await p.evaluate(() => { const o = state.online, son = []; let t = 0; broadcastLobbyState = () => {}; render = () => {}; Object.assign(o, { isHost: true, myId: 'a', players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }] });
    for (let i = 0; i < 300; i++) { startOnlineRound(); if (son.slice(-20).includes(o.footballer)) t++; son.push(o.footballer); } return { t, farkli: new Set(son).size }; });
  assert.equal(tekrar.t, 0, `300 turda ${tekrar.t} kez son 20 addan biri sorulmuş`); assert.ok(tekrar.farkli > 80, 'az futbolcu: ' + tekrar.farkli); await p.close();
});
await k.kapat();

// Veri inmeden dokunan oyuncu: düğme "yükleniyor" der, veri gelince oyun kendiliğinden başlar
for (const [ad, yol, veri, dokun, basladi] of [
  ['Futbol XOX', 'side-games/football-xox/index.html', 'xox-players.slim.json', '[data-view="local"]', () => document.querySelectorAll('.xox-cell,.cell,[data-cell]').length >= 9],
  ['Kariyer İkizi', 'side-games/career-twin/index.html', 'career-twin/data/players.slim.json', '.menuMode', () => !document.querySelector('.menuMode') && !/yükleniyor/i.test(document.body.innerText) && document.querySelectorAll('button').length > 3],
  ['Higher or Lower', 'side-games/higher-lower/index.html', 'higher-lower/data/players.slim.json', '[data-view="local"]|#hlPlay', () => !!document.getElementById('hlQuit')],
  ['Saha Fethi', 'side-games/fethet/index.html', 'fethet/data/map-tr.json', '[data-view=bots]|#fxPlay', () => !!document.querySelector('.fx-hud')],
]) await bolum(`${ad}: veri inmeden dokunulan oyun, veri gelince açılır`, async () => {
  const g = await kur({ kok, gecikme: { [veri]: 3500 } });
  try {
    const o = await g.oyuncu('g1', 'Aceleci', { init: INIT }), p = await o.sayfa(yol), t = Date.now();
    for (const s of dokun.split('|')) assert.ok(await kadar(() => p.evaluate((q) => { const b = document.querySelector(q); if (!b?.getClientRects().length || b.disabled) return false; b.click(); return true; }, s), 3000, 30), `${s} veri inmeden görünmedi`);
    const erken = Date.now() - t; assert.ok(erken < 3400, `dokunma geç kaldı (${erken} ms), deneme geçersiz`); await bekle(150);
    assert.ok(!await p.evaluate(basladi), 'veri inmeden oyun başlamış görünüyor, deneme geçersiz');
    assert.ok(await kadar(() => p.evaluate(basladi), 12000), 'veri geldi ama oyun açılmadı: ' + (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 160));
    assert.deepEqual(o.olaylar.filter((x) => x.startsWith('hata')), []);
  } finally { await g.kapat(); }
});
await bitir();
console.log(hatalar.length ? `\n${hatalar.length} bölüm kaldı.` : `\n${n} bölüm geçti.`);
process.exit(hatalar.length ? 1 : 0);
