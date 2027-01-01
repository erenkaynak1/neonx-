# Kalite çalışması: 31 Aralık 2026 – 1 Ocak 2027

Oyunun bütününde yapılan inceleme, düzeltme ve test çalışmasının kaydı. Sonraki çalışma buradan devam edebilir: ne bulundu, ne düzeldi, nasıl ölçüldü, ne kaldı.

Ölçümler üç türdür ve karıştırılmaz: **ölçüm** (gerçek kod, bilgisayarda Chrome), **benzetim** (gerçek oyun kodu, yapay maçlar), **denenmedi**. Hiçbir ölçüm gerçek telefonda ya da canlı Firebase ile yapılmadı.

## Durum

| Konu | PR | Durum | Ayrıntı |
|---|---|---|---|
| CI'ın yeniden çalışması | #331 | `main`'de | bu belge |
| Oyuncu verisi denetimi ve düzeltmeler | #335, #341 | `main`'de | [OYUNCU_VERISI_DOGRULAMA.md](OYUNCU_VERISI_DOGRULAMA.md) |
| Haftalık veri işinin kaydetmesi, ülke ve mevki seçimi | #349 | açık | aynı belge |
| Çevrimiçi maçlar | #336 | `main`'de | [CEVRIMICI_DAYANIKLILIK.md](CEVRIMICI_DAYANIKLILIK.md) |
| Draft XI motorunun hızı | #337 | `main`'de | bu belge |
| Draft XI dengesi (0.10.0) | #340, üstüne #345 (0.10.2) | `main`'de | [engine/draft-xi-0.10.md](engine/draft-xi-0.10.md) |
| Yan oyunların kuralları ve soruları | #339 | `main`'de | bu belge |
| Android açılışı, paket, yaşam döngüsü | #342 | `main`'de | [ANDROID_PERFORMANS.md](ANDROID_PERFORMANS.md) |
| Firebase kurallarının testi | #343 | `main`'de | [KURAL-TESTLERI.md](../security/KURAL-TESTLERI.md) |
| Statik denetim | #344 | `main`'de | bu belge |
| Bağımsız incelemenin düzeltmeleri, sürüm etiketi aracı, nasıl oynanır, bu belgeler | bu belgenin PR'ı | açık | [GITHUB_ARASTIRMASI.md](GITHUB_ARASTIRMASI.md) |

## Başlangıç

- `main`'deki test iş akışı 29 Aralık'tan beri kırmızıydı ve ilk hatada durduğu için sonraki 40 adım hiç çalışmıyordu. 31 test dosyası hiçbir iş akışında yoktu.
- Futbol XOX'ta misafir odaya hiç giremiyordu. Draft XI'da draft ekranından taktiğe geçmek bazen hükmen yenilgi sayılıyordu.
- Tanınan oyuncuların Dünya Kupası sayıları bir kaynak hatası yüzünden eksikti (Neymar 3, Di María 1 görünüyordu).
- EN 11 açılırken 31 MB veri indiriyor, yavaş işlemcide 0,9 saniye donuyordu.
- Veri tabanı kurallarının testi, bozulan 155 koşulun 9'unu fark ediyordu.

## Bulunan sorunlar

| Alan | P0 | P1 | P2 | P3 | Toplam | Düzeltildi | Kaldı |
|---|---:|---:|---:|---:|---:|---:|---:|
| Çevrimiçi | 2 | 8 | 22 | 9 | 41 | 37 | 4 |
| Yan oyunlar |  | 5 | 21 | 33 | 59 | 53 | 6 |
| Test ve CI |  | 3 | 1 | 3 | 7 | 7 |  |
| Oyuncu verisi |  | 11 | 12 | 3 | 26 | 26 |  |
| Draft XI motoru |  |  | 9 | 2 | 11 | 11 |  |
| Android ve hız |  | 1 | 7 | 4 | 12 | 12 |  |
| Güvenlik testi |  | 1 |  | 1 | 2 | 2 |  |
| Metin |  |  | 2 | 1 | 3 | 3 |  |
| **Toplam** | 2 | 29 | 74 | 56 | 161 | 151 | 10 |

Kalanların çoğu ürün kararı ya da doğrulanacak veri bekliyor: [Kalan işler](#kalan-işler).

Önem: P0 oyun oynanamıyor ya da sonuç yanlış yazılıyor, P1 çok oyuncuyu etkileyen hata, P2 belirli durumda görülen hata, P3 küçük kusur.

## Önce ve sonra

### Açılış ve bellek (ölçüm)

Masaüstü Chrome, işlemci 4 kat yavaşlatılmış, beş ölçümün ortancası. Telefon ölçümü değildir.

| Oyun | İndirilen veri | Menü hazır | En uzun donma | Bellek |
|---|---|---|---|---|
| EN 11 (maça hazır) | 31,2 → 9,6 MB | 3.397 → 1.246 ms | 862 → 87 ms | 65,7 → 20,1 MB |
| Kariyer İkizi | 9,4 → 7,0 MB | 3.808 → 717 ms | 669 → 184 ms | 35,3 → 19,2 MB |
| Futbol XOX | 6,3 → 5,7 MB | 2.717 → 474 ms | | |
| Higher or Lower | 4,8 → 1,7 MB | 1.377 → 331 ms | | 8,6 → 3,2 MB |
| Saha Fethi | 5,4 → 4,7 MB | 1.685 → 351 ms | 390 → 189 ms | |

Uygulama paketindeki oyun dosyaları 89,3 → 36,6 MB. Oyun sayfası açılırken Firebase'e giden okuma 33 → 18. Maç ekranı aynı koşulda 55–58 kare/sn; burada değişiklik gerekmedi.

### Draft XI motoru (benzetim)

| Ölçü | 0.8.0 | 0.10.0 | Gerçek (17.937 maç) |
|---|---:|---:|---:|
| Gol / maç | 3,42 | 3,36 | 2,79 |
| Beraberlik | %20,0 | %20,4 | %25,0 |
| Ofsayt / takım | 3,50 | 2,23 | 1,55 |
| Kırmızı kart / maç | 0,56 | 0,41 | 0,20 |
| Korner / takım | 3,94 | 4,65 | 4,9 |
| Dizilişler arası fark (gol) | 0,46 | 0,25 | |
| En kazançlı hazır planın ortalama puanı | 1,68 (otobüs) | 1,48 (pres) | |
| Bir maçın hesabı | 168–206 ms | 36–47 ms | |

0.10.0 sütunu 50.000 maç, planlar 11.520 maçtır. Hızlanma sonuçları değiştirmedi (1.500 maçta fark yok). On kişi kalan takımın golü 0,69 katına iner, rakibinki 1,32 katına çıkar; kazanma oranı %38,3'ten %28,5'e düşer. `main`'deki 0.10.2 için 12.000 maç: 3,45 gol, %20,9 beraberlik, 1,85 ofsayt, 0,43 kırmızı kart, 4,69 korner; en kazançlı tek ayar maç başına +0,14, en zayıfı −0,15 gol.

### Oyuncu verisi

| Sorun | Önce | Sonra |
|---|---:|---:|
| Dünya Kupası sayısı eksik | 689 | 1 |
| Uyruk boş | 885 | 831 (#349 birleşip haftalık iş kaydedince 531) |
| Uyruk A millî takımla çelişiyor | 158 | 55 (aynı işten sonra 20) |
| Kulüp listesinde yedek takım | 1.810 | 0 |
| Saha Fethi'nde eskimiş cevap | 1.045 / 5.978 | 0 / 6.085 |
| İki doğru şıkkı olan soru | 15 | 0 |
| Higher or Lower'da kendiyle çelişen kart | 205 | 0 |

5.479 düzeltmenin her birinin gerekçesi kayıtlıdır. Oyuncu puanlarına ve özelliklerine dokunulmadı.

### Yan oyunlar (benzetim, sabit tohum)

| Oyun | Denenen | Sonuç |
|---|---|---|
| Futbol XOX | 100.800 soru | Her hücre kurala uygun, her tahta 9 ayrı tanınmış oyuncuyla doldurulabiliyor |
| Higher or Lower | 100.000 karşılaştırma | Yanlış ya da eşit görünen cevap yok |
| Açık Artırma | 10.000 maç | İlk açan %49,3 kazanıyor |
| Futbol Imposter | 20.000 tur | Rol dağılımı eşit |
| Saha Fethi | 300'er maç, eşit botlar | Üslerin kazanma payı dört kişide %3, 46, 0 ve 47 yerine %20–32; üç kişide %25, 57 ve 10 yerine %27–45 |

### Çevrimiçi ve güvenlik

- İki telefonlu 22 senaryonun hepsi geçiyor, oyunun gerçek sayfaları ve gerçek veri tabanı kurallarıyla. Eski `main`'de ilk 17 senaryonun hiçbiri geçmiyordu.
- Her senaryoda oyuncu adlarının içinde bir HTML etiketi var; hiçbir ekran onu çalıştırmıyor. Kaçış kodu kapatılınca senaryolar hatanın yerini göstererek düşüyor.
- Kural testi, bozulan 311 koşulun 308'ini fark ediyor (önce 155'te 9).

### Bağımsız inceleme

Birleşen #339–#342, işi yapmamış üç ajana yeniden inceletildi. Motorun ölçümleri doğrulandı; veri işinde dört P2, yan oyunlarda ve Android'de canlıya çıkmış bir P1 ve dört P2 bulundu. Düzeltmeler bu belgenin ve veri işinin PR'ında. Bu turda kendi bulduklarımla birlikte öğretici olanlar:

| Bulgu | Neden kaçmıştı |
|---|---|
| Saha Fethi'nde "SONUCU GÖR" ve "OYUNA DÖN" alt çubuğun arkasında, %4'üne dokunulabiliyor | Düğme hiçbir testte ekranda ölçülmemişti |
| Saha Fethi'nde iki üs neredeyse hiç kazanamıyor | Test koltukları sayıyordu, üsleri değil. #339'daki "%21–25" koltukların payıydı |
| Saha Fethi'nde üssü doğuda olan oyuncu telefonda üssünü görmüyor | Üslerin karılmasının yan etkisi |
| RE:VERSE "Rodrigo", "Neymar Jr", "Ibra" gibi doğru tahminleri reddediyor | Test yalnız yanlış kabul edilenlere bakıyordu |
| Futbol Imposter açılırken hâlâ Google Fonts bekliyor | Test `.txt` parçalarını okumuyordu |
| Yayından sonraki on dakikada Higher or Lower ve Kariyer İkizi açılmıyor | Değişen dosyaların `?v=` etiketi yükselmemişti |
| Haftalık veri, iki ülkede oynayan üç tanınmış oyuncuyu yanlış ülkeye geçirecekti | Deneme koşusu yayımlanmadan gösterdi |
| Uygulama paketinin son denetimi, #342'nin paketten çıkardığı bir dosyayı arıyor | O denetim yalnız imzalı paketle çalışıyor; #348 düzeltiyor |

## Testleri çalıştırmak

```bash
node scripts/test_ci_kapsami.mjs            # her test dosyası bir iş akışında mı?
node scripts/test_statik.mjs                # tanımsız ad, kırık import, çift etiket (eslint gerekir), 5 sn
node scripts/test_cevrimici_mac.mjs         # iki telefonlu senaryolar (playwright gerekir), yaklaşık 3 dk
node scripts/test_yan_ekranlar.mjs          # yan oyunların yalnız tarayıcıda görülen davranışları, 1 dk
node scripts/surum_etiketi.mjs --yaz        # değişen dosyaların ?v= etiketini yükseltir
python scripts/test_oyuncu_verisi.py        # veri kuralları, birleştirme, karşılaştırma, 15 sn
python scripts/oyuncu_verisi/denetim.py --denetle
node scripts/test_draft_xi_motor_altin.mjs  # motorun sonucu değişti mi? Bilerek değiştiyse --yaz
node scripts/test_draft_xi_gerceklik.mjs    # futbola benzerlik ve denge sınırları, 2–3 dk
node scripts/test_kural_korumalari.mjs      # kim neyi yazamaz, okuyamaz, silemez
node scripts/olcum_acilis.mjs               # açılış ölçümü
```

İş akışlarındaki adımların tamamı `.github/workflows/runtime-integrity.yml` içindedir. Büyük motor koşuları: `scripts/draft_xi_sim/kos.mjs` (`genel`, `plan`, `kirmizi`, `guc`).

## Teknik kararlar

- **Motorun sonucu değişirse** `ENGINE_VERSION` ve değişen modüllerin `?v=` etiketi birlikte yükselir, altın dosya yeniden yazılır. İki telefon aynı maçı ayrı ayrı hesapladığı için farklı sürümler eşleştirilmez.
- **Ortak dosyaların tek etiketi olur ve dosya değişince etiketi de değişir.** İki etiket dosyayı iki kez indirir; yükselmeyen etiket, yeni sayfayı on dakika boyunca eski dosyayla çalıştırır. Statik denetim ikisini de her PR'da arar.
- **Veri kaynağı bozulursa yayın durur.** Haftalık iş önceki sürümle karşılaştırma ve kural denetiminden geçmeden kaydetmez. Kaynak listesi ve öncelikler veri belgesindedir.
- **Yeni test dosyası bir iş akışına eklenmezse CI düşer.**
- **Testler rastgele kırılmaz:** benzetimler sabit tohumla çalışır, sınırlar örnek payıyla karşılaştırılır.
- **Oyuna bağımlılık eklenmedi.** ESLint, Ruff ve Playwright yalnız CI'da, sabit sürümle kurulur.

## Araçlar, eklentiler ve skill'ler

Dış ağ yalnız GitHub'a açıktı. Hiçbir eklenti ya da MCP sunucusu kurulmadı; kaynakları okundu, yararlı yöntemler uygulandı.

| Aday (sürüm, lisans) | İstediği izin | Karar |
|---|---|---|
| security-guidance (`c9308d8`, Apache-2.0) | Her düzenlemede, komutta ve oturum sonunda betik çalıştırır | Kurulmadı. 28 kalıbı depoda tarandı: 204 eşleşmenin 175'i HTML yazan satırdı. Sonucu, adında HTML olan oyuncularla oynanan senaryolar oldu |
| pr-review-toolkit (aynı depo) | Yok, yalnız inceleme tarifleri | Yöntemi kullanıldı: birleşen PR'lar, işi yapmamış üç ajana incelettirildi |
| typescript-lsp (aynı depo) | Dil sunucusu | Kurulmadı. Aynı işi yapan `tsc --checkJs` ve ESLint bir kez çalıştırıldı; kalıcı hâli `test_statik.mjs` |
| superpowers (`522986d`, MIT) | Her oturumun başında betik çalıştırıp metin ekler | Kurulmadı. Projenin kendi kuralları `CLAUDE.md`'de |
| playwright (aynı depo) | `npx @playwright/mcp@latest`, sürümü sabit değil | Kurulmadı. Testler Playwright kütüphanesini doğrudan kullanıyor |
| frontend-design (aynı depo) | Yok | Gerekmedi: onaylı tasarım korunuyor, kuralları `DESIGN_SYSTEM.md`'de |
| optimize-web-games (Hephaera `b82d547`, MIT) | Yok | Okundu. Ölçüm listesi `ANDROID_PERFORMANS.md`'dekiyle aynı |
| trailofbits/skills (`c8b8821`, CC BY-SA 4.0) | Yok | Kodu bozup testi sınama yöntemi uygulandı |
| chrome-devtools-mcp (`c8b74b6`), firebase/agent-skills (`0cda37b`), android/skills (`c3391a1`) | Tarayıcı, Firebase hesabı ya da Android araçları | Gerekmedi: aynı ölçümler Playwright ile, kurallar depodaki motorla sınanıyor |

Depodaki `.claude/skills` klasörüne dokunulmadı.

## Kalan işler

| İş | Neden kaldı |
|---|---|
| Gerçek telefonda deneme: isim kutusuna "ğışöü" yazmak, oyunda ve maçta geri tuşu, maç sırasında uygulamayı arkaya almak, test reklamı, RE:VERSE mikrofonu, zayıf bir telefonda açılış süresi ve ısınma | Bu ortamda telefon yok |
| XOX, Kariyer İkizi ve EN 11'de çevrimiçi hamle süresi | Ürün kararı |
| RE:VERSE'te skor ve bitiş | Ürün kararı |
| RE:VERSE'te rakibin çıktığının gösterilmesi | Küçük geliştirme |
| Açık Artırma'da "kontrol edilecek" işaretli 35 madde ve doğrulanamayan künyeler | Doğrulayacak lisanslı kaynak yok |
| Futbol XOX'un bilinen bazı doğru cevapları reddetmesi | Açık kaynaklarda o kulüp dönemi yok; `xox-club-supplement.json` ile eklenebilir |
| EN 11 hedef sayılarının bütün kariyer verisine göre gözden geçirilmesi | Oyun dengesi kararı |
| Kaynakların çeliştiği doğum tarihleri ve kulüp sayıları | Üçüncü bir kaynak gerekiyor. Liste haftalık işin raporunda (`supheli.csv`) |
| Güvenlik kurallarının sıkılaştırılması | #311'de sürüyor |
| Gereksiz veri tabanı okumaları: profil makbuzlarının tamamı, XOX ve Imposter'da canlı dinlemenin yanında yoklama | Küçük iyileştirme |
| Football Wordle'ın kapalı duran çevrimiçi modunda iki oyuncuya farklı kelime gelmesi | Mod "YAKINDA"; açılmadan önce düzeltilmeli |
| Android geri tuşu: sosyal panel açıkken paneli kapatmıyor, tek telefonda süren oyundan sormadan çıkıyor | Ürün kararı |

## Motorun bilinen sınırları

Gollerin %57'sini santrforlar atıyor ve maçların %14'ünde hat-trick var; kırmızı kart gerçeğin iki katı; gollerin %18'i son 10 dakikada. Santrfor payını düşürmek için denenen beş değişiklik sonucu etkilemediği için uygulanmadı.

## Buradan devam etmek

1. `git log --oneline --merges` ile yukarıdaki PR'lardan sonra neyin değiştiğine bakın.
2. `node scripts/test_ci_kapsami.mjs` ve ilgili alanın testini çalıştırın.
3. Veri işinin son koşusu: Actions → "Update Transfermarkt Master Player Pool". Yayımlamadan denemek için `deneme=true`.
4. Motoru değiştirmeden önce `docs/engine/draft-xi-0.10.md`, kuralları değiştirmeden önce `security/KURAL-TESTLERI.md` okunmalı.
