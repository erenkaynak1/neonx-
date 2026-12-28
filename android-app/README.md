# NEON XI · Android uygulaması

Google Play'deki uygulama (`io.github.erenkaynak1.twa`; eski PWABuilder uygulamasının paket adı, değiştirilemez). Capacitor ile yapılır: web oyununun dosyaları (`main` dalının hali)
uygulamanın içine kopyalanır. Web'de bir şey değiştiğinde uygulamaya yansıması için yeni bir AAB gerekir.

## Yeni sürüm (AAB) üretmek
1. GitHub → **Actions** → **Android AAB** → **Run workflow**.
2. **Sürüm kodu:** Play'deki son sürüm kodundan büyük bir sayı (boş bırakılırsa 1000 + çalıştırma numarası).
   **Sürüm adı:** kullanıcıların gördüğü ad (ör. `1.1`).
3. Bitince çalıştırmanın altındaki **Artifacts** bölümünden `neon-xi-aab-<kod>` dosyasını indir (zip içinde `.aab`).
4. Play Console → **Test ve yayın → Üretim** (ya da önce Dahili test) → **Yeni sürüm oluştur** → `.aab`'yi yükle.

## İmza (bir kez kurulur)
GitHub → depo → **Settings → Secrets and variables → Actions → New repository secret**:

| Ad | Değer |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Yükleme anahtarı dosyasının (`.jks`/`.keystore`) base64 hali |
| `ANDROID_KEYSTORE_PASSWORD` | Anahtar deposu şifresi |
| `ANDROID_KEY_ALIAS` | Anahtar takma adı (alias) |
| `ANDROID_KEY_PASSWORD` | Anahtar şifresi (aynıysa boş bırakılabilir) |

Base64 hali: Windows PowerShell'de
`[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\yol\upload.jks")) | Set-Clipboard`
(panoya kopyalar; secret kutusuna yapıştır). macOS/Linux: `base64 -i upload.jks | pbcopy` / `base64 -w0 upload.jks`.
Secret'lar şifreli saklanır; GitHub yalnızca derleme sırasında kullanır, kimse geri okuyamaz. Anahtar dosyası depoya **asla** konmaz.
Secret yoksa iş akışı imzasız AAB üretir (Play kabul etmez; yalnızca derlemenin çalıştığını gösterir).

## Neler var
- `capacitor.config.json`: paket `io.github.erenkaynak1.twa` (Java kodu `com.neonxi.app` altında), sayfalar `https://localhost` kökeninden açılır.
- `stage-web.mjs`: depodaki web dosyalarını `www/`'ye kopyalar; sunucu kodu, betikler, belgeler, test sayfaları ve
  oyunda kullanılmayan büyük kaynak veri (`transfermarkt-players.json`) girmez.
- `android/`: Android projesi (hedef API 36). Simge ve açılış ekranı `assets/app/icon-*.png`'den üretildi.
  İzinler: İnternet, mikrofon (yalnızca RE:VERSE online'da sorulur).
- Uygulamada AdSense yüklenmez (`index.html`, `window.NEON_IN_APP`). Android AdMob kurulumu ve test adımları için docs/android-admob.md dosyasına bakın.
- Uygulamada Google ile giriş henüz yok (Google kendi giriş sayfasını uygulama içinde engeller); misafir girişi çalışır.
  Yerel Google girişi için Firebase'e Android uygulaması ve SHA-1 parmak izleri eklenmesi gerekir.

# NEON XI · iPhone uygulaması

Aynı klasörde (`ios/`), aynı web dosyalarıyla. Paket kimliği `com.neonfootball.app`, yalnızca iPhone, dikey.
Mac gerekmez: derleme GitHub'ın macOS sunucularında yapılır (`.github/workflows/ios-build.yml`).

## Neler var
- `ios/App/App/NXViewController.swift`: tarayıcının iPhone'da yapamadıklarını ekler. `navigator.vibrate` titreşim
  motoruna (Taptic Engine) bağlanır, `navigator.share` iOS paylaşım menüsünü açar, her sayfada `NEON_IN_APP` doğru
  olur ve uygulamada çalışmayan Google girişi düğmeleri gizlenir. Web kodunda değişiklik gerekmez.
- `Info.plist`: mikrofon açıklaması (RE:VERSE), şifreleme beyanı (yalnızca HTTPS), dikey ekran.
- `PrivacyInfo.xcprivacy`: Apple'ın istediği gizlilik bildirimi (izleme yok; kullanıcı kimliği, oyun içeriği, ses).
- Simge ve açılış ekranı `assets/app/icon-512.png`'den üretildi.

## Bir kez kurulacaklar (Apple Developer hesabı açılınca)
1. App Store Connect → **Uygulamalar → +** → paket kimliği `com.neonfootball.app` ile "NEON XI".
2. **Kullanıcılar ve Erişim → Entegrasyonlar → App Store Connect API → +**, rolü **Admin**. `.p8` dosyasını indir.
3. GitHub → depo → **Settings → Secrets and variables → Actions** → şu dört secret:

| Ad | Değer |
|---|---|
| `APPSTORE_KEY_ID` | Anahtarın Key ID'si |
| `APPSTORE_ISSUER_ID` | Listenin üstündeki Issuer ID |
| `APPSTORE_KEY_P8` | `.p8` dosyasının tüm metni (Not Defteri ile açıp kopyala) |
| `APPLE_TEAM_ID` | developer.apple.com → Membership details → Team ID |

## Yeni sürüm
GitHub → **Actions → iOS build → Run workflow** (sürüm adı ör. `1.0.0`). Derleme imzalanıp App Store Connect'e
yüklenir; 5–30 dakika sonra TestFlight'ta görünür. Secret yoksa yalnızca derlenip derlenmediği kontrol edilir.
