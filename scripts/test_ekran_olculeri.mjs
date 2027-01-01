// Ana ekranlar farklı telefon, tablet ve katlanır ekran boylarında: yatay taşma yok, düğmeler ekranda, dokunulabilir büyüklükte
// ve üstleri örtülü değil, sayfa hata vermiyor. Tarayıcı öykünmesidir; gerçek cihaz testi yerine geçmez.
//   node scripts/test_ekran_olculeri.mjs            6 ekran boyu (CI)
//   node scripts/test_ekran_olculeri.mjs --hepsi    18 ekran boyu · --rapor: sorunları yaz ama hata verme
// Gerekenler: playwright ve Chrome (CHROMIUM_PATH).
import { kur, bitir, bekle, ic } from './cevrimici/duzenek.mjs';
const BOY = [[320, 568, 'iPhone SE 1'], [360, 640, 'küçük Android'], [390, 844, 'iPhone 14'], [412, 915, 'Pixel 7'], [673, 841, 'katlanır açık'], [844, 390, 'yatay telefon'],
  [360, 740, 'Galaxy S8'], [360, 800, 'Galaxy S21'], [375, 667, 'iPhone 8'], [384, 854, 'Galaxy S24'], [393, 851, 'Pixel 5'], [393, 873, 'Redmi Note'], [412, 892, 'Galaxy A'], [414, 896, 'iPhone 11'], [430, 932, 'iPhone 15 Pro Max'], [600, 960, 'küçük tablet'], [768, 1024, 'tablet'], [800, 360, 'yatay küçük']];
const SAYFA = { 'ana ekran': 'neon-shell.html', 'yan oyunlar': 'side-games/index.html', 'Draft XI': 'draft-xi/draft.html', XOX: 'side-games/football-xox/index.html', 'EN 11': 'side-games/en11/index.html', 'Kariyer İkizi': 'side-games/career-twin/index.html',
  'Higher or Lower': 'side-games/higher-lower/index.html', 'Açık Artırma': 'side-games/acik-artirma/index.html', 'Saha Fethi': 'side-games/fethet/index.html', Imposter: 'side-games/futbol-imposter.html', 'RE:VERSE': 'side-games/reverse-xi/index.html', Wordle: 'side-games/football-wordle/index.html', 'Nasıl oynanır': 'side-games/how-to-play.html' };
const hepsi = process.argv.includes('--hepsi'), rapor = process.argv.includes('--rapor'), suz = process.argv.find((a) => a.startsWith('--sayfa='))?.slice(8);
const boylar = hepsi ? BOY : BOY.slice(0, 6), sayfalar = Object.entries(SAYFA).filter(([ad]) => !suz || ad === suz);

// ilk giriş öğreticisi açılmasın: düğmelerin önünü kapatan bir pencere olduğu için denetim anlamsız kalır
const OGRETICI = "{const g=Storage.prototype.getItem;Storage.prototype.getItem=function(k){return /^nx\\.tutorial\\./.test(k)?'1':g.call(this,k)}}";
/** sayfanın içinde çalışır */
function bak() {
  const W = innerWidth, H = innerHeight, sorun = [], ad = (e) => (e.innerText || e.getAttribute('aria-label') || e.title || e.id || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 34);
  const tasma = document.documentElement.scrollWidth - W; if (tasma > 1) sorun.push(`yatay taşma ${tasma} px`);
  const gorunur = (e) => { const s = getComputedStyle(e), r = e.getBoundingClientRect(); return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1 && e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false; };
  const yanaKayan = (e) => { for (let u = e.parentElement; u; u = u.parentElement) if (u.scrollWidth > u.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(u).overflowX) && u !== document.scrollingElement) return true; return false; };
  const dugme = [...document.querySelectorAll('button, a[href], [role=button], input:not([type=hidden]), select')].filter((e) => gorunur(e) && !e.disabled);
  const ortu = (e) => { const r = e.getBoundingClientRect(), x = Math.min(W - 1, Math.max(0, r.left + r.width / 2)), y = r.top + r.height / 2, u = y >= 0 && y < H ? document.elementFromPoint(x, y) : null; return u && u !== e && !e.contains(u) && !u.contains(e) && !u.closest('label')?.contains(e) ? u : null; };
  for (const e of dugme) {
    const r = e.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= H) continue;
    if (r.right <= 0 || r.left >= W) { if (!yanaKayan(e)) sorun.push(`ekranın dışında düğme: ${ad(e)} (${Math.round(r.left)}…${Math.round(r.right)} / ${W})`); continue; }   // yana kaydırılan listedekiler kaydırınca gelir
    const kaydirilan = e.closest('[style*=overflow],nav,ul,ol,.scroll') && (r.left < 0 || r.right > W);
    if (!kaydirilan && (r.left < -2 || r.right > W + 2)) sorun.push(`ekran dışına taşan düğme: ${ad(e)} (${Math.round(r.left)}…${Math.round(r.right)} / ${W})`);
    if (Math.min(r.width, r.height) < 32 && e.tagName !== 'A' && !/^(checkbox|radio|range)$/.test(e.type || '')) { sorun.push(`küçük dokunma alanı: ${ad(e)} ${Math.round(r.width)}×${Math.round(r.height)}`); }
    if (r.top + r.height / 2 >= H || r.top + r.height / 2 < 0) continue;
    let u = ortu(e);
    if (u) { const y = scrollY; e.scrollIntoView({ block: 'center', behavior: 'instant' }); u = ortu(e); scrollTo({ top: y, behavior: 'instant' }); }   // alttaki sabit menünün altından kaydırınca çıkıyorsa sorun değil
    if (u && !u.closest('.rotate-overlay') && ad(u.closest('a,button') || u) !== ad(e)) sorun.push(`üstü örtülü düğme: ${ad(e)} ← ${u.tagName.toLowerCase()}.${String(u.className?.baseVal ?? u.className).split(' ')[0]}`);
  }
  return { sorun: [...new Set(sorun)], dugme: dugme.length };
}
const hepsiSorun = new Map(); let n = 0;
for (const [w, h, cihaz] of boylar) {
  const k = await kur();
  try {
    const o = await k.oyuncu('u1', 'Deneme', { ekran: { width: w, height: h }, init: OGRETICI });
    for (const [ad, yol] of sayfalar) {
      o.olaylar.length = 0; const p = await o.sayfa(yol); await bekle(900);
      if (ad === sayfalar[0][0]) { await p.getByRole('button', { name: 'Reddet' }).first().click({ timeout: 6000 }).catch(() => {}); await bekle(300); }   // çerez penceresi bir kez sorulur
      let son = null; for (let i = 0; i < 25; i++) { const s = await ic(p).evaluate(bak).catch(() => null); if (s && s.dugme && JSON.stringify(s) === JSON.stringify(son)) break; son = s; await bekle(300); }
      n++; const s = [...(son?.sorun || ['sayfa okunamadı']), ...(son && !son.dugme ? ['hiç düğme yok'] : []), ...o.olaylar.filter((x) => x.startsWith('hata'))];
      for (const x of s) { const a = `${ad} · ${x.replace(/\d+…\d+ \/ \d+|\d+×\d+|\d+ px/g, (m) => m)}`; hepsiSorun.set(a, [...(hepsiSorun.get(a) || []), `${w}×${h}`]); }
      if (process.env.GORUNTU) await p.screenshot({ path: `${process.env.GORUNTU}/${ad.replace(/\W+/g, '-')}-${w}x${h}.png` });
      await p.close();
    }
  } finally { await k.kapat(); }
}
await bitir();
for (const [s, b] of hepsiSorun) console.log(`- ${s} [${b.join(', ')}]`);
console.log(`Ekran boyları: ${sayfalar.length} ekran × ${boylar.length} boy = ${n} görünüm, ${hepsiSorun.size} sorun.`);
process.exit(hepsiSorun.size && !rapor ? 1 : 0);
