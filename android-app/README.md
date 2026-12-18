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
- Uygulamada AdSense yüklenmez (`index.html`, `window.NEON_IN_APP`). Reklam için AdMob ayrı bir sürümde eklenecek.
- Uygulamada Google ile giriş henüz yok (Google kendi giriş sayfasını uygulama içinde engeller); misafir girişi çalışır.
  Yerel Google girişi için Firebase'e Android uygulaması ve SHA-1 parmak izleri eklenmesi gerekir.
