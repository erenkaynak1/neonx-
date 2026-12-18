# Sürüm 1.2.1 planı (Android)

Play'de yayında: 1.2.0 (kod 1008, paket `io.github.erenkaynak1.twa`). Sonraki sürüm 1.2.1 için kararlaştırılanlar:

- [ ] **AdMob reklamları** — kullanıcı AdMob'da uygulamayı ekleyip uygulama kimliğini (`ca-app-pub-7111161885486255~…`) ve reklam birimi kimliklerini (`…/…`) verecek; GDPR mesajı AdMob'da oluşturulacak. Önerilen yerleşim: ödüllü reklam + birkaç maçta bir geçiş reklamı. Kod: `@capacitor-community/admob`, test reklamlarıyla dene. Ayrıntı: `docs/play-store/README.md` (AdMob bölümü).
- [ ] **Play Console** — Uygulama içeriği → Reklamlar: "reklam içeriyor"; Veri güvenliği: reklam kimliği.
- [ ] **R8** — `android-app/android/app/build.gradle` release: `minifyEnabled true`, `shrinkResources true`; mapping.txt Play'e yüklenecek. AGP 9 şimdilik yok (Capacitor 8 AGP 8.13 ile).
- [ ] **Soru havuzları uzaktan** — Açık Artırma (`konular.mjs`), Saha Fethi (`fethet/data/questions.json`), EN11 verileri uygulamada önce `https://neonfootball.com/...` adresinden çekilsin, olmazsa paketteki kopya kullanılsın. Böylece soru değişiklikleri güncelleme gerektirmez.
- [ ] **Yeni sorular** — kullanıcı ekleyecek (Saha Fethi'de lakap/sembol/renk/lig gibi az sorulu tipler, Açık Artırma'da 10 maddelik "kazma futbolcular" ve 2 taslak konu).
- [ ] **Kullanıcının ekleyeceği diğer maddeler** — buraya eklenecek.
- [ ] **GitHub secret'ları** (ANDROID_KEYSTORE_BASE64, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS, ANDROID_KEY_PASSWORD) — eklenirse AAB'yi Actions kendisi imzalar.
- [ ] Sürüm adı `1.2.1`, sürüm kodu 1008'den büyük.
