# Görev 1: Android'de akıcı geçişler ve eski kodun temizliği

> Bu dosya bir uygulama görevidir. Kodu bu dosyadaki plana göre bu dalda (`perf/android-gecis-ve-temizlik`) yaz. Tasarım ve davranış aynı kalmalı; amaç hız ve sadelik.

## Sorun (Eren'in sözleriyle)

"Sahne geçişleri, sayfa geçişlerinde akıcılık sorununu hissediyoruz. Özellikle Android mobilde." Ana dal ayrı dallar açılmadan doldu, artık kullanılmayan eski şeyler de duruyor.

## Kodda görülenler (main, 9fc88e9)

1. **Ana sayfa her açılışta 1 MB'lık emekli oyunu indiriyor.** `index.html` `boot()` içinde `fetch('./neon-xi-core.html')` ile 17.500 satırlık, ~1 MB'lık belgeyi çekiyor, metin olarak yamalayıp yazıyor. `side-games/neon-home-v2.js` başındaki yorum klasik oyunun (neon-xi-core) emekli olduğunu, hiçbir girişin onu açmadığını söylüyor; sayfa yalnızca ortak katmanları (giriş, sosyal, ana menü) taşımak için yükleniyor.
2. **Emekli oyunun yamaları hâlâ her açılışta yükleniyor.** `index.html` içindeki `injector` dizesi şu dosyaları ana sayfaya ekliyor: `match-depth.*`, `match-stadium-user-v3.*`, `tactical-load.js`, `tactical-workshop.*`, `draft-mobile*`, `draft-readability-v1.css`, `prematch-mobile-v2.*`, `prematch-compare-v1.css`, `chem-inspector-fix.js`, `draft-player-club-refresh-20260903.js`, `draft-pool-scoreboard-refresh-20260904.js`, `superlig-player-data-fm26-refresh-20260904.js`, `match-2d-performance-sync-v1.js`, `match-2d-compositor-v2.js`, `match-2d-prebuffer-v1.js` ve devamı. Canlı Draft XI artık `draft-xi/` altında ayrı bir oyun.
3. **Her oyuna giriş ve ana sayfaya dönüş tam sayfa yüklemesi.** Ana menü kartları `side-games/<oyun>/index.html`'e gidiyor; geri dönünce yukarıdaki 1 MB + ~20 dosya yeniden işleniyor. Android WebView'da (Capacitor, `android-app/`) bu, geçişteki takılmanın en olası nedeni.
4. **Kök dizinde yalnızca emekli oyunun kullandığı dosyalar var** (`match-player-*.svg`, `match-stadium.svg`, `match-*.js/css`, `*-refresh-2026090*.js` vb.). Bunları `neon-xi-core.html` ve `index.html` dışında kullanan yok gibi görünüyor; silmeden önce aşağıdaki adımla doğrula.
5. Veri dosyaları büyük: `side-games/data/master/transfermarkt-players.json` 85 MB, `xox-players.json` 12 MB. Oyunlar bunların küçük türevlerini mi yüklüyor, yoksa bir yerde bütününü mü çekiyor, kontrol et (ör. `rg -n "transfermarkt-players.json|xox-players.json" --glob '!scripts/**'`).

## Yapılacaklar (sırayla, her biri ayrı commit)

### A. Ölçüm (önce ve sonra)
- Android Chrome'da (veya Chrome DevTools'ta "Moto G Power" + 4x CPU yavaşlatma ile) şunları ölç ve PR açıklamasına tablo olarak yaz: ana sayfanın ilk açılışı (LCP, toplam indirilen bayt, JS çalıştırma süresi), ana sayfa → EN 11 → ana sayfa dönüş süresi, Draft XI'ye giriş süresi.
- `scripts/preview-server.cjs` yerel sunucu olarak kullanılabilir.

### B. Ana sayfayı çekirdekten ayır
- Ana sayfanın gerçekten ihtiyaç duyduğu parçaları çıkar: giriş ekranı (`side-games/neon-entry-*`), ana menü (`side-games/neon-home-v2.*`, `neon-arcade-ui-v1.*`, `neon-screens-v2.css`), sosyal katman (`social/neon-social*`), yükleme ekranı, müzik, servis çalışanı kaydı.
- `neon-xi-core.html` içinde bu parçaların dayandığı kimlikleri (`#bootHome`, `#nxEntry`, `nx-approved-home-v1` sözleşmesi, `REVEAL_SCRIPT`/`BOOT_GUARD`) bul. Yeni, küçük bir ana sayfa belgesi (ör. `home.html` ya da doğrudan `index.html`) bu parçaları doğrudan yüklesin; 1 MB'lık belgeyi `fetch` edip yazma adımı kalksın.
- Klasik oyun hâlâ bir bağlantıyla açılabiliyorsa (ör. turnuva gömülü belgesi, `TOURNAMENT_SKIN`), o yol çekirdeği yalnızca o an, tembel olarak yüklesin.
- Bu en riskli adım: giriş, oturum, arkadaşlar, parti daveti, bildirimler ve ana menüdeki her kart elle denenmeli.

### C. Emekli yamaları ana sayfadan çıkar
- `injector` listesindeki her dosya için: ana sayfa (yeni hali) ya da canlı bir oyun onu kullanıyor mu? Kullanmıyorsa listeden çıkar.
- Kullanılmadığı kesinleşen dosyaları `legacy/` klasörüne taşı ya da sil (silmeyi tercih et; git geçmişinde kalır). `android-app/stage-web.mjs` atlama listesini ve `scripts/test_runtime_hygiene.py` içindeki `test_entrypoints_only_load_current_runtime_layers` ve `test_obsolete_runtime_artifacts_stay_removed` testlerini buna göre güncelle.

### D. Kullanılmayan kod ve varlıkları bul
- Her kök ve `side-games/` dosyası için başka bir dosyadan referans var mı tara (ör. `for f in *.js *.css *.svg; do rg -l -F "$f" --glob '!.git' . ; done`). Testler ve `docs/` dışında referansı olmayanları listele, PR açıklamasına ekle, sonra sil.
- `assets/` (7,4 MB) içinde kullanılmayan görselleri aynı yöntemle bul. Büyük PNG/JPG'leri WebP'ye çevir.

### E. Geçişleri yumuşat (Android)
- Oyun sayfaları arasında geçişte beyaz/boş kare kalmasın: `<head>`'de koyu zemin rengi (`#050708`) satır içi olsun, yükleme ekranı (`sidegame-loader-v1.js`) ilk boyamadan önce görünsün.
- Destekleyen tarayıcılarda çapraz belge geçişi: `@view-transition { navigation: auto; }` ve kısa bir solma. Desteklemeyende davranış değişmesin.
- Ana menüde bir karta dokununca hedef sayfayı önceden getir (`<link rel="prefetch">` veya Speculation Rules), ama yalnızca Wi-Fi/`navigator.connection.saveData` kapalıyken.
- Sahne içi animasyonlarda `top/left/width/height` yerine `transform`/`opacity` kullan; uzun listelerde (`fillCandidates` gibi) her tuşta tüm listeyi yeniden çizme, debounce et.
- Android WebView için `android-app/capacitor.config.json` ve `MainActivity` tarafında donanım hızlandırma açık mı kontrol et.

### F. Büyük çekirdeği modüllere böl (B'den sonra, gerekiyorsa)
- `neon-xi-core.html` içindeki 24 satır içi `<script>` bloğundan hâlâ kullanılanları ayrı dosyalara taşı (`core/*.js`), sürüm parametresiyle yükle. Kullanılmayanları sil.

## Kabul ölçütleri
- Ana sayfa ilk açılışta `neon-xi-core.html` indirmiyor (DevTools Ağ sekmesinde görünmüyor) ya da yalnızca klasik oyun açılınca indiriyor.
- Ana sayfanın toplam JS+HTML boyutu en az yarı yarıya küçülmüş; ölçüm tablosu PR açıklamasında.
- Ana sayfa → herhangi bir yan oyun → ana sayfa geçişinde beyaz kare yok; orta seviye bir Android telefonda gözle görülür takılma yok.
- Giriş, oturum açık kalma, arkadaşlar, parti daveti, rakip arama, tüm ana menü kartları ve Draft XI eskisi gibi çalışıyor.
- `.github/workflows/` altındaki testler ve `python3 scripts/test_runtime_hygiene.py` geçiyor; Android AAB iş akışı yeşil.
- Görsel tasarım değişmedi (ana menü ve en az iki oyun için önce/sonra ekran görüntüsü PR'da).

## Kapsam dışı
- Oyun kuralları, sorular, oyuncu verisi ve puanlar değişmez.
- Firebase kuralları ve reklam (AdMob/AdSense) kodu değişmez.
