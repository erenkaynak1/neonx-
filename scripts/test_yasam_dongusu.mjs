// Uygulamanın yaşam döngüsü: arka plana geçince ses durur, dönünce sürer; kapalı sosyal panel çizilmez ve veri okumaz; aynı
// ekranlar defalarca açılınca bellek, sayfa düğümü ve olay dinleyicisi birikmez. Tarayıcı öykünmesidir: "arka plan" sayfanın
// kendi görünürlük olayıyla taklit edilir, gerçek Android cihazı testi yerine geçmez.
//   node scripts/test_yasam_dongusu.mjs [--tur 24]
// Gerekenler: playwright ve Chrome (CHROMIUM_PATH).
import assert from 'node:assert/strict';
import { kur, bitir, bekle, ic, kadar } from './cevrimici/duzenek.mjs';
const TUR = +(process.argv[process.argv.indexOf('--tur') + 1] || 0) || 24;

// her çerçevede: ilk giriş öğreticisi kapalı, ses motorları ve çalan ortamlar kayıtlı, arka plan taklidi hazır
const INIT = `{const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /^nx\\.tutorial\\./.test(k)?'1':g.call(this,k)};
  const motor=globalThis.__motor=[],calan=globalThis.__calan=new Set();
  for(const ad of ['AudioContext','webkitAudioContext']){const A=globalThis[ad];if(A)globalThis[ad]=class extends A{constructor(...a){super(...a);motor.push(this)}}}
  const oyna=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){calan.add(this);return oyna.call(this)};
  globalThis.__arkaPlan=(v)=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v?'hidden':'visible'});document.dispatchEvent(new Event('visibilitychange'))};}`;
const k = await kur({ kok: process.env.KAYNAK_KOK || undefined }); let bolum = 0;   // KAYNAK_KOK: başka bir ağaca karşı
const gec = (ad) => console.log(`geçti ${++bolum}. ${ad}`);
const tikla = (p, yazi, ms = 9000) => kadar(() => ic(p).evaluate((t) => { const b = [...document.querySelectorAll('button,a')].find((x) => x.getClientRects().length && !x.disabled && (x.innerText || '').toLocaleUpperCase('tr').includes(t)); if (!b) return false; b.click(); return true; }, yazi), ms);
const hepsinde = async (p, f, a) => (await Promise.all(p.frames().map((c) => c.evaluate(f, a).catch(() => null)))).filter((x) => x != null);
const ses = (p) => hepsinde(p, () => ({ motor: globalThis.__motor.map((c) => c.state), calan: [...globalThis.__calan].filter((m) => !m.paused && !m.ended).length, sayfa: location.pathname }));
const arkaPlan = (p, v) => hepsinde(p, (x) => globalThis.__arkaPlan(x), v);

try {
  // ── 1. arka plan ve ses ──
  {
    const o = await k.oyuncu('u1', 'Ses', { init: INIT });
    for (const [ad, yol, hazirla] of [
      ['ana ekran ve menü müziği', 'index.html', async (p) => { await p.getByRole('button', { name: 'Reddet' }).first().click({ timeout: 6000 }).catch(() => {}); await bekle(500); }],
      ['Futbol XOX', 'side-games/football-xox/index.html', async (p) => { await tikla(p, 'TEK TELEFON'); await bekle(1500); }],
      ['Draft XI maçı', 'draft-xi/mac.html?tohum=1', async (p) => { await tikla(p, 'MAÇA BAŞLA'); await bekle(2500); }],
    ]) {
      const p = await o.sayfa(yol); await bekle(1500); await hazirla(p); await p.mouse.click(4, 300); await bekle(1200);
      const once = await ses(p), acik = once.flatMap((x) => x.motor).filter((s) => s === 'running').length, calan = once.reduce((t, x) => t + x.calan, 0);
      assert.ok(acik + calan > 0, `${ad}: dokununca ses motoru açılmadı, denenecek bir şey yok ${JSON.stringify(once)}`);
      await arkaPlan(p, true);
      const sustu = await kadar(async () => { const s = await ses(p); return s.every((x) => !x.motor.includes('running') && !x.calan) && s; }, 2500);
      assert.ok(sustu, `${ad}: arka planda ses motoru açık kaldı ${JSON.stringify(await ses(p))}`);
      await arkaPlan(p, false);
      const dondu = await kadar(async () => { const s = await ses(p); return s.flatMap((x) => x.motor).filter((v) => v === 'running').length >= acik - (yol === 'index.html' ? 1 : 0) && s.reduce((t, x) => t + x.calan, 0) >= calan && s; }, 3000);
      assert.ok(dondu, `${ad}: dönünce ses geri gelmedi. önce ${JSON.stringify(once)} sonra ${JSON.stringify(await ses(p))}`);
      assert.equal((await ses(p)).reduce((t, x) => t + x.calan, 0), calan, `${ad}: dönünce aynı ses iki kez çalıyor`);
      await p.close();
    }
    gec('arka planda ses motoru ve müzik durur, dönünce bir kez sürer (ana ekran, Futbol XOX, Draft XI maçı)');
  }

  // ── 2. sosyal panel kapalıyken iş yapmaz ──
  {
    for (let i = 0; i < 12; i++) k.s.set(`social/leaderboards/allTime/p${i}`, { username: 'Oyuncu' + i, wins: 20 + i, losses: 3, draws: 1, games: 24 + i, winRate: 50 });
    const o = await k.oyuncu('u2', 'Panel', { init: INIT }), p = await o.sayfa('robots.txt'), c = await p.context().newCDPSession(p), okunan = [];
    await c.send('Network.enable'); c.on('Network.webSocketFrameSent', (e) => { const m = JSON.parse(e.response.payloadData); if (m.t === 'listen' || m.t === 'get') okunan.push(m.path); });
    await p.goto(k.s.url + 'side-games/football-wordle/index.html'); await kadar(() => p.evaluate(() => globalThis.NEON_SOCIAL?.profile?.username), 12000); await bekle(1500);
    const agir = () => okunan.filter((y) => /matchQueues|universalQueues|leaderboards\/[^/]+(\/[\d-]+)?$|higherLower\/allTime$/.test(y));
    assert.deepEqual(agir(), [], 'panel kapalıyken bekleme sıraları ya da liderlik tabloları okunuyor');
    assert.equal(await p.evaluate(() => document.querySelectorAll('.nx-social-shade .nx-play-card').length), 0, 'kapalı panel çizilmiş');
    await p.evaluate(() => globalThis.NEON_SOCIAL.open('play')); assert.ok(await p.evaluate(() => document.querySelectorAll('.nx-social-shade .nx-play-card').length) >= 8, 'OYNA açılınca oyun kartları yok');
    assert.ok(await kadar(() => agir().some((y) => /matchQueues/.test(y)), 3000), 'OYNA açılınca bekleyen sayısı okunmuyor');
    await p.evaluate(() => globalThis.NEON_SOCIAL.open('leaderboard'));
    assert.ok(await kadar(() => p.evaluate(() => /Oyuncu11/.test(document.querySelector('.nx-social-shade [data-view="leaderboard"]').innerText)), 6000), 'LİDERLİK açılınca sıralama gelmiyor');
    k.s.set('social/leaderboards/allTime/p99', { username: 'Yenilider', wins: 99, losses: 0, draws: 0, games: 99, winRate: 100 });
    assert.ok(await kadar(() => p.evaluate(() => /Yenilider/.test(document.querySelector('.nx-social-shade [data-view="leaderboard"]').innerText)), 4000), 'açık liderlik tablosu canlı değil');
    assert.equal(new Set(agir().filter((y) => /leaderboards/.test(y))).size <= 4, true); await p.evaluate(() => globalThis.NEON_SOCIAL.close()); await p.close();
    gec('sosyal panel kapalıyken çizilmez, sıraları ve tabloları okumaz; açılınca kartlar, sıralama ve canlı değişiklik gelir');
  }

  // ── 3. tekrar tekrar oynanınca birikme yok ──
  {
    const o = await k.oyuncu('u3', 'Bellek', { init: INIT });
    const olc = async (c) => { for (let i = 0; i < 3; i++) await c.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return { mb: m.JSHeapUsedSize / 1048576, dugum: m.Nodes, dinleyici: m.JSEventListeners, belge: m.Documents }; };
    const dongu = async (ad, yol, hazirla, tur, sinir, n = TUR, isinma = 4) => {
      const p = await o.sayfa(yol); await bekle(1500); if (hazirla) await hazirla(p); const c = await p.context().newCDPSession(p); await c.send('Performance.enable');
      for (let i = 0; i < isinma; i++) await tur(p, i); await bekle(600); const bas = await olc(c);   // ilk turlar önbellekleri doldurur
      for (let i = 0; i < n; i++) await tur(p, i); await bekle(600); const son = await olc(c);
      const fark = Object.fromEntries(Object.keys(bas).map((x) => [x, son[x] - bas[x]]));
      console.log(`   ${ad}: ${n} tur · bellek ${bas.mb.toFixed(1)} → ${son.mb.toFixed(1)} MB · düğüm ${bas.dugum} → ${son.dugum} · dinleyici ${bas.dinleyici} → ${son.dinleyici} · belge ${bas.belge} → ${son.belge}`);
      for (const [x, s] of Object.entries(sinir)) assert.ok(fark[x] <= s, `${ad}: ${n} turda ${x} ${fark[x].toFixed(1)} arttı (sınır ${s})`);
      await p.close();
    };
    const sayfaSinir = { mb: 2.5, dugum: 900, dinleyici: 250, belge: 3 };
    await dongu('Football Wordle, yeni oyun', 'side-games/football-wordle/index.html', async (p) => { await tikla(p, 'TEK TELEFON'); await tikla(p, 'OYUNU BAŞLAT'); }, async (p) => { await p.evaluate(() => document.getElementById('newBtn').click()); await bekle(40); }, sayfaSinir, 60);
    await dongu('Higher or Lower, yeni seri', 'side-games/higher-lower/index.html', async (p) => { await tikla(p, 'TEK TELEFON'); await tikla(p, 'OYUNU BAŞLAT'); },
      async (p) => { for (let i = 0; i < 40; i++) { const bitti = await p.evaluate(() => { const a = document.getElementById('hlAgain'); if (a) { a.click(); return true; } document.querySelectorAll('.hl-card')[0]?.click(); return false; }); if (bitti) break; await bekle(120); } await bekle(60); }, sayfaSinir, 10);
    await dongu('Draft XI, yeni maç', 'draft-xi/mac.html?tohum=1', null, async (p, i) => { await p.evaluate((t) => { location.hash = ''; globalThis.__t = t; }, i); await p.evaluate(() => document.getElementById('basla')?.click()); await bekle(700); await p.goto(k.s.url + `draft-xi/mac.html?tohum=${i + 2}`, { waitUntil: 'load' }); await bekle(500); }, sayfaSinir, 6);
    const GEZ = ['side-games/index.html', 'side-games/football-xox/index.html', 'index.html?nxShell=1', 'side-games/en11/index.html', 'draft-xi/draft.html', 'side-games/fethet/index.html'];
    await dongu('uygulama kabuğunda ekran gezme', 'index.html', null, async (p, i) => { const f = p.frames().find((x) => x.parentFrame() === p.mainFrame()); await f.goto(k.s.url + GEZ[i % GEZ.length], { waitUntil: 'load' }); await bekle(500); }, { mb: 2, dugum: 900, dinleyici: 250, belge: 3 }, TUR - (TUR % GEZ.length), GEZ.length);   // ölçüm hep aynı ekranda
    gec('tekrar tekrar oynanınca bellek, düğüm ve dinleyici birikmez');
  }
  console.log(`Yaşam döngüsü: ${bolum} / 3 bölüm geçti`);
} finally { await k.kapat(); await bitir(); }
