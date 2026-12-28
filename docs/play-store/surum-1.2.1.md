# Sürüm 1.2.1 planı (Android)

Play'de yayında: 1.2.0 (kod 1008, paket `io.github.erenkaynak1.twa`). Sonraki sürüm 1.2.1 için kararlaştırılanlar:

- [x] **AdMob reklamları** — yerel `NeonAdsPlugin` köprüsü: geçiş, ödüllü ve maç ekranında banner; sıklık ve kapatma `neon-ads-v1.json` ile uzaktan (`docs/android-admob.md`). Oyunlar üst sayfanın çerçevesinde açıldığı için reklam çağrıları üst sayfadan gider (`scripts/test_android_ads_frame.cjs`).
- [ ] **Play Console** — Uygulama içeriği → Reklamlar: "reklam içeriyor"; Reklam kimliği beyanı: Evet (reklam); Veri güvenliği: reklam kimliği ve AdMob verileri; mağaza açıklamasından "Reklam yok." cümlesi çıkar. AdMob → Gizlilik ve mesajlaşma: rıza mesajı yayımlanmış olmalı.
- [x] **R8** — açık (`build.gradle`), eşleme dosyası AAB içinde. AGP 9 şimdilik yok (Capacitor 8 AGP 8.13 ile).
- [x] **Soru havuzları uzaktan** — Açık Artırma ve Saha Fethi (`side-games/nx-havuz-v1.mjs`). Oyun eldeki kopyayla hemen açılır, yenisi arka planda iner. EN 11 dışarıda bırakıldı: verisi 28 MB ve her hafta değişiyor, telefonun internetini tüketir.
- [ ] **Yeni sorular** — kullanıcı ekleyecek (Saha Fethi'de lakap/sembol/renk/lig gibi az sorulu tipler, Açık Artırma'da 10 maddelik "kazma futbolcular" ve 2 taslak konu).
- [ ] **Kullanıcının ekleyeceği diğer maddeler** — buraya eklenecek.
- [x] **GitHub secret'ları** — eklendi; Play dosyası yalnızca `main` derlemesinden, tek adla (`NEON-XI-<sürüm>-kod-<kod>`) ve denetlenerek çıkar.
- [x] Sürüm adı `1.2.1` (`android-app/package.json`), sürüm kodu 1008'den büyük (otomatik).
- [x] **Draft XI online sürüm uyumu** — 1.2.0'daki motor 0.5.5, web 0.8.0; eşleşme artık motor sürümüne göre ayrılıyor.
- [ ] **Davet bağlantısı uygulamayı açsın** — uygulama tarafı hazır; `assetlinks.json` için Play uygulama imzalama anahtarının SHA-256'sı bekleniyor.

## Play "Yenilikler" metni (tr-TR, en çok 500 karakter)

```
• Draft XI maçı baştan aşağı yenilendi: hareketli futbolcular, tribünler, daha gerçekçi top, korner, frikik ve penaltılar
• Yeni maç motoru: daha dengeli taktikler, daha doğru puanlar ve istatistikler
• Ana ekran yeni oyun kapaklarıyla geldi, oyunlar daha hızlı açılıyor
• Giriş ekranı kalktı: aç ve hemen oyna
• Oyuncu verileri güncellendi, sorular artık güncelleme beklemeden yenileniyor
• Online eşleşme düzeltmeleri
```
