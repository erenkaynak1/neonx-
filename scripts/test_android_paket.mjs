// Android/iOS paketine giren dosyalar (android-app/paket-listesi.mjs): sayfaların açtığı her dosya pakette mi, gereksiz büyük veri dışarıda mı.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { posix } from 'node:path';
import { ROOT, depodaki, pakete } from '../android-app/paket-listesi.mjs';
const hepsi = depodaki(), depo = new Set(hepsi), paket = hepsi.filter(pakete), P = new Set(paket), oku = (f) => readFileSync(ROOT + f, 'utf8');

// Sayfalarda ve betiklerde yazan her yol: depoda olup pakette olmayan dosya uygulamada açılamaz
const YEDEK = new Set(['side-games/career-twin/data/players.json', 'side-games/data/master/xox-players.json']);   // ince dosya varken hiç istenmez
const ANILAN = new Set(['sw.js', 'scripts/build_havuz_surum.mjs']);   // sw.js yalnız sitede kaydedilir; öteki yorumda anılıyor
const eksik = new Map();
for (const f of paket) {
  if (!/\.(html|js|mjs|css|webmanifest)$/.test(f)) continue;
  for (const [, s] of oku(f).matchAll(/["'`(]((?:\.{0,2}\/)?[\w@.\/-]+\.(?:json|mjs|js|css|png|webp|jpe?g|svg|mp3|ogg|wav|mp4|webm|woff2?|html|ico|txt))(?:\?[^"'`)]*)?["'`)]/g)) {
    for (const y of [posix.normalize(posix.join(posix.dirname(f), s)), posix.normalize(s.replace(/^\//, ''))]) if (depo.has(y) && !P.has(y) && !YEDEK.has(y) && !ANILAN.has(y)) eksik.set(y, f);
  }
}
assert.equal(eksik.size, 0, 'pakette olmayan dosyayı açan sayfalar: ' + [...eksik].map(([y, f]) => `${f} → ${y}`).slice(0, 10).join('; '));
// Yolu parça parça kurulan dosyalar ('./parts/' + ad, `social/icons/${ad}.webp`): klasörün tamamı pakette olmalı
const klasor = new Map(), acan = new Map(); for (const f of hepsi) { const d = posix.dirname(f) + '/'; klasor.set(d, [...(klasor.get(d) || []), f]); }
for (const f of paket) if (/\.(html|js|mjs|css|txt)$/.test(f)) for (const [, s] of oku(f).matchAll(/["'`(]((?:\.{0,2}\/)?[\w@.\/-]*\/)(?:["'`]|\$\{)/g))
  for (const d of [posix.normalize(posix.join(posix.dirname(f), s)), posix.normalize(s.replace(/^\//, ''))]) if (klasor.has(d) && d !== './' && d !== 'admin/') acan.set(d, f);   // kök klasör değil; admin/ yalnız sitede
assert.ok(acan.size >= 10 && acan.has('side-games/parts/') && acan.has('social/icons/'), 'klasör taraması çalışmıyor: ' + [...acan.keys()]);
for (const [d, f] of acan) { const yok = klasor.get(d).filter((x) => !P.has(x) && !x.endsWith('.md')); assert.deepEqual(yok, [], `${f} bu klasörden dosya açıyor, pakette yok`); }

// Yedekleri pakette olmadığı için ince havuzlar eksiksiz olmalı
for (const [ince, en] of [['side-games/career-twin/data/players.slim.json', 20000], ['side-games/data/master/xox-players.slim.json', 20000], ['side-games/higher-lower/data/players.slim.json', 2500],
  ...['goalkeeper', 'defender', 'midfield', 'attack'].map((r) => [`side-games/en11/data/players-${r}.slim.json`, 6000])]) {
  assert.ok(P.has(ince), ince + ' pakette yok'); const d = JSON.parse(oku(ince)); assert.ok(Array.isArray(d.keys) && d.keys.includes('id') && d.rows.length > en && d.rows.every((r) => r.length === d.keys.length), ince + ' bozuk');
}
for (const f of ['index.html', 'neon-shell.html', 'draft-xi/mac.html', 'draft-xi/data/havuz-neon.mjs', 'side-games/en11/index.html', 'side-games/fethet/data/questions.json']) assert.ok(P.has(f), f + ' pakette yok');
const mb = paket.reduce((t, f) => t + statSync(ROOT + f).size, 0) / 1048576; assert.ok(mb < 45, `paket büyüdü: ${mb.toFixed(1)} MB`);

// modulepreload: önden indirilen her modül, sayfanın gerçekten yüklediği adresle (sürüm etiketi dahil) aynı olmalı; yoksa iki kez iner
for (const f of paket.filter((x) => x.endsWith('.html'))) {
  const html = oku(f), on = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]); if (!on.length) continue;
  const coz = (kim, yol) => posix.normalize(posix.join(posix.dirname(kim), yol)), gorulen = new Set(), sira = [...html.matchAll(/<script type="module"[^>]* src="([^"]+)"/g)].map((m) => coz(f, m[1]));
  while (sira.length) { const u = sira.pop(); if (gorulen.has(u)) continue; gorulen.add(u); const d = u.split('?')[0]; if (depo.has(d)) for (const m of oku(d).matchAll(/(?:^|[;\n])\s*(?:import|export)\b[^'"\n;]*?["'](\.{1,2}\/[^"']+)["']/g)) sira.push(coz(d, m[1])); }
  for (const h of on) assert.ok(gorulen.has(coz(f, h)), `${f}: modulepreload ${h} sayfanın yüklediği bir modül değil (etiketi eski olabilir)`);
}

// Sayfadan sayfaya solma: kural her sayfanın <head> başında. Bağlı CSS'ten geç gelir; Chrome o zaman geçişi bırakıp hata yazar
for (const f of paket.filter((x) => x.endsWith('.html') && !/(inceleme|lab)\.html$/.test(x))) assert.match(oku(f).slice(0, 700), /<style media="\(prefers-reduced-motion:no-preference\)">@view-transition\{navigation:auto\}<\/style>/, f + ': sayfa geçişi kuralı <head> başında yok');

// Yazı tipleri depoda (docs/DESIGN_SYSTEM.md). Dışarıdan istenen bir yazı tipi ilk çizimi bekletir, internet yokken başka bir tipe düşer
for (const f of paket) if (/\.(html|css|js|mjs|txt)$/.test(f)) assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(oku(f)), f + ': Google Fonts isteği');

// Uygulama kabuğu: Türkçe harfler ve geri tuşu (Capacitor'ın captureInput ayarı ğ ı ö ş ü harflerini düşürüyor)
assert.ok(!JSON.parse(oku('android-app/capacitor.config.json')).android.captureInput, 'captureInput açılmamalı');
assert.match(oku('android-app/android/app/src/main/java/com/neonxi/app/MainActivity.java'), /new OnBackPressedCallback\(true\)[\s\S]*handleOnBackPressed\(\)[\s\S]*canGoBack\(\)\) view\.goBack\(\);\s*else moveTaskToBack\(true\)/);
console.log(`Uygulama paketi: ${paket.length} dosya, ${mb.toFixed(1)} MB; sayfaların açtığı bütün dosyalar içinde.`);
