// Açılış ve maç başlatma ölçümü (test değil): her ekranda indirilen veri, hazır olma süresi, ana iş parçacığını kilitleyen uzun
// görevler ve bellek. Masaüstü Chrome'da işlemci 4 kat yavaşlatılır; gerçek telefon ölçümünün yerine geçmez, aynı makinede iki
// sürümü karşılaştırmak içindir.
//   node scripts/olcum_acilis.mjs --json yeni.json [--kok /baska/agac] [--tekrar 5] [--sayfa "EN 11"] [--yavas 4]
//   node scripts/olcum_acilis.mjs --karsilastir eski.json yeni.json
// Gerekenler: playwright ve Chrome (CHROMIUM_PATH).
import { readFileSync, writeFileSync } from 'node:fs';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const OLCU = [['mb', 'veri (MB)', 2], ['istek', 'istek', 0], ['hazir', 'menü hazır (ms)', 0], ['macHazir', 'maç hazır (ms)', 0], ['enUzun', 'en uzun görev (ms)', 0], ['kilit', '50 ms üstü toplam (ms)', 0], ['bellek', 'bellek (MB)', 1]];
const yaz = (v, h) => (v == null ? '—' : v.toFixed(h).replace('.', ','));
if (a[0] === '--karsilastir') {
  const [x, y] = [a[1], a[2]].map((f) => JSON.parse(readFileSync(f, 'utf8')));
  console.log(`| Ekran | ${OLCU.map((o) => o[1]).join(' | ')} |\n|---|${OLCU.map(() => '---:').join('|')}|`);
  for (const ad of Object.keys(y)) if (x[ad]) console.log(`| ${ad} | ${OLCU.map(([k, , h]) => (x[ad][k] == null && y[ad][k] == null ? '—' : `${yaz(x[ad][k], h)} → ${yaz(y[ad][k], h)}`)).join(' | ')} |`);
  process.exit(0);
}
const { kur, bitir, bekle, ic, kadar } = await import('./cevrimici/duzenek.mjs');
const MENU = '.sgm .sgm-mode:not([disabled])';
// [adres, menü hazır seçicisi, maçı başlatan düğme yazıları, maç hazır koşulu (sayfada çalışır)]
const SAYFA = {
  'Ana ekran': ['index.html', '.homeScreen, #home, .nx-home, main button, .bottomNav, nav button'],
  'Yan oyunlar': ['side-games/index.html', 'a[href*="football-xox"], [data-game]'],
  'Futbol XOX': ['side-games/football-xox/index.html', MENU, ['TEK TELEFON', 'OYUNU BAŞLAT'], "document.querySelectorAll('[data-cell],.cell').length>=9"],
  'EN 11': ['side-games/en11/index.html', MENU, ['TEK TELEFON', 'OYUNU BAŞLAT'], "!!document.getElementById('playerSearch')||!!document.querySelector('.gorev')"],
  'Kariyer İkizi': ['side-games/career-twin/index.html', MENU, ['TEK TELEFON', 'OYUNU BAŞLAT'], "!!document.querySelector('input[type=search],input[type=text],.target,.hedef')&&/SIRA|HEDEF/.test(document.body.innerText)"],
  'Higher or Lower': ['side-games/higher-lower/index.html', MENU, ['TEK TELEFON', 'OYUNU BAŞLAT'], "/Hangisi|HANGİSİ/.test(document.body.innerText)"],
  'Saha Fethi': ['side-games/fethet/index.html', MENU, ['BOTLARA', 'BAŞLA'], "/YERLEŞME/.test(document.body.innerText)"],
  'RE:VERSE': ['side-games/reverse-xi/index.html', MENU],
  'Açık Artırma': ['side-games/acik-artirma/index.html', MENU],
  'Draft XI': ['draft-xi/draft.html', MENU + ', .sgm-mode, main button'],
  'Draft XI maç': ['draft-xi/mac.html?tohum=1', 'canvas, .mo-skor, main button'],
};
const INIT = `{const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /^nx\\.tutorial\\./.test(k)?'1':g.call(this,k)};
  globalThis.__uzun=[];try{new PerformanceObserver((l)=>{for(const e of l.getEntries())globalThis.__uzun.push(Math.round(e.duration))}).observe({type:'longtask',buffered:true})}catch(e){}}`;
const kok = opt('kok') ? opt('kok').replace(/\/?$/, '/') : undefined, tekrar = +opt('tekrar', 5), yavas = +opt('yavas', 4), suz = opt('sayfa');
const gorunur = (p, sec, ms = 30000) => kadar(() => ic(p).evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length), sec), ms, 15);
const ortanca = (l) => { const s = l.filter((v) => v != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
const sonuc = {};
for (const [ad, [yol, menu, dugmeler, kosul]] of Object.entries(SAYFA)) {
  if (suz && !suz.split(',').includes(ad)) continue;
  const tur = [];
  for (let i = 0; i < tekrar; i++) {
    const k = await kur({ kok }); const o = await k.oyuncu('u1', 'Deneme', { init: INIT, ls: { 'nx.consent': 'x' } });
    const p = await o.sayfa('robots.txt').catch(() => null) || await o.sayfa('manifest.webmanifest'); const c = await p.context().newCDPSession(p);
    let bayt = 0, istek = 0; await c.send('Network.enable'); c.on('Network.loadingFinished', (e) => { bayt += e.encodedDataLength; istek++; });
    await c.send('Emulation.setCPUThrottlingRate', { rate: yavas }); await c.send('Performance.enable');
    const t0 = Date.now(); await p.goto(k.s.url + yol, { waitUntil: 'commit' });
    const r = {}; r.hazir = (await gorunur(p, menu)) ? Date.now() - t0 : null;
    await p.getByRole('button', { name: 'Reddet' }).first().click({ timeout: 1500 }).catch(() => {});
    if (dugmeler) {
      let t1 = 0;
      for (const d of dugmeler) { await kadar(() => ic(p).evaluate((d) => { const b = [...document.querySelectorAll('button,a')].find((x) => x.getClientRects().length && !x.disabled && (x.innerText || '').toLocaleUpperCase('tr').includes(d)); if (!b) return false; b.click(); return true; }, d), 15000, 15); t1 = Date.now(); }
      r.macHazir = (await kadar(() => ic(p).evaluate(kosul), 60000, 15)) ? Date.now() - t1 : null;
    }
    await bekle(2500); const uzun = (await Promise.all(p.frames().map((f) => f.evaluate('globalThis.__uzun||[]').catch(() => [])))).flat();
    r.enUzun = Math.max(0, ...uzun); r.kilit = uzun.reduce((t, v) => t + v - 50, 0); r.mb = bayt / 1048576; r.istek = istek;
    await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); await c.send('HeapProfiler.collectGarbage'); const m = (await c.send('Performance.getMetrics')).metrics; r.bellek = m.find((x) => x.name === 'JSHeapUsedSize').value / 1048576;
    tur.push(r); await k.kapat();
  }
  sonuc[ad] = Object.fromEntries(OLCU.map(([x]) => [x, ortanca(tur.map((r) => r[x]))]));
  console.log(ad.padEnd(18), OLCU.map(([x, y, h]) => `${y} ${yaz(sonuc[ad][x], h)}`).join(' · '));
}
await bitir(); if (opt('json')) writeFileSync(opt('json'), JSON.stringify(sonuc, null, 1));
