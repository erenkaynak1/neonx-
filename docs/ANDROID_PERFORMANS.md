# Android: açılış, akıcılık, bellek ve yaşam döngüsü

Ölçümler 1 Ocak 2027'de masaüstü Chrome'da, telefon ekranı ve 4 kat yavaşlatılmış işlemciyle yapıldı. Aynı makinede iki sürümü karşılaştırır. **Gerçek bir Android telefonda ölçüm yapılmadı.**

## Açılış (5 ölçümün ortancası, `e45fd9e` → bu dal)

| Oyun | İndirilen veri | Menü hazır | Maç hazır | Ekranı en uzun kilitleyen iş | Bellek |
|---|---:|---:|---:|---:|---:|
| EN 11 | 31,2 → 9,6 MB | 479 → 469 ms | 3.397 → 1.246 ms | 862 → 87 ms | 65,7 → 20,1 MB |
| Kariyer İkizi | 9,4 → 7,0 MB | 3.808 → 717 ms | 72 → 1.150 ms¹ | 669 → 184 ms | 35,3 → 19,2 MB |
| Futbol XOX | 6,3 → 5,7 MB | 2.717 → 474 ms | 6 → 4 ms | 149 → 131 ms | 20,9 → 19,9 MB |
| Higher or Lower | 4,8 → 1,7 MB | 1.377 → 331 ms | 98 → 69 ms | 103 → 63 ms | 8,6 → 3,2 MB |
| Saha Fethi | 5,4 → 4,7 MB | 1.685 → 351 ms | 93 → 45 ms | 390 → 189 ms | 8,2 → 8,1 MB |

¹ Menü artık oyuncu havuzunu beklemiyor. Menü açılır açılmaz başlayan biri havuzu maç öncesinde bekler; toplam süre yine 3,9 saniyeden 1,9 saniyeye indi.

Ana ekran, Draft XI, Açık Artırma ve RE:VERSE zaten hafifti, süreleri benzer. Her sayfa 9–13 dosya ve 0,7–0,85 MB daha az indiriyor.

Web'de oyun kartına dokunmaktan menünün görünmesine kadar geçen süre, her isteğe yapay gecikme eklenerek:

| Oyun | 80 ms gecikme | 220 ms gecikme |
|---|---:|---:|
| Saha Fethi | 969 → 308 ms | 1.600 → 993 ms |
| Higher or Lower | 951 → 317 ms | 2.592 → 1.005 ms |
| Açık Artırma | 947 → 405 ms | 1.578 → 1.009 ms |
| Futbol XOX | 1.464 → 400 ms | 2.093 → 1.002 ms |

## Ne değişti

- **Oyuncu dosyaları.** EN 11, Higher or Lower ve Kariyer İkizi'nin dosyalarında alan adları bir kez yazılır ve ortak kariyer sayıları hazır gelir. Oyunlar artık 2,2 MB'lık kariyer katmanını 15 istekle indirip telefonda birleştirmez. `scripts/build_side_slim.py` üretir, `scripts/test_side_slim.mjs` 150.000'den fazla oyuncunun her değerini oyunun eski birleştirme koduyla karşılaştırır.
- **Dosya indikçe çözülür.** `side-games/player-pool-v1.js` satır satır okur ve en geç 8 ms'de bir ekrana sıra verir.
- **Menü veriyi beklemez.** Futbol XOX, Kariyer İkizi, Higher or Lower ve Saha Fethi'nin menüsü hemen açılır, veri arkadan gelir.
- **Sosyal panel yalnız açılınca çizilir.** Kapalıyken de dört görünüm çiziliyor, dokuz bekleme sırası ve altı liderlik listesi okunuyordu. Bir oyun sayfası açılırken veri tabanına giden istek 33'ten 18'e indi. Sıralama artık LİDERLİK ilk açıldığında okunur.
- **Arama.** EN 11 yazarken 120 ms bekleyip arar. Ad sadeleştirme yaklaşık 3 kat hızlı, sonuç aynı (62.244 ad).
- **Sayfalar arası geçiş.** Destekleyen tarayıcı ve WebView'da (126 ve üstü) sayfalar 0,18 saniyelik solmayla değişir, ötekilerde eskisi gibi. Hareket azaltma açıksa solma yok. Kuralın her sayfanın `<head>` başında durması gerekir: bağlı bir CSS dosyasından gelince ilk çizime yetişmiyor, Chrome geçişi bırakıp konsola hata yazıyordu.
- **Dış yazı tipi yok.** Football Wordle, Kariyer İkizi, RE:VERSE, Futbol Imposter ve kılavuz sayfası, ekranda hiç görünmeyen iki yazı tipi için Google Fonts'a istek atıyor ve cevap gelene kadar çizilmiyordu. Google'ın cevabı 300 ms gecikince menü 179–235 yerine 424–543 ms'de, 1,5 saniye gecikince yaklaşık 1,7 saniyede açılıyordu. Artık hepsi depodaki Barlow dosyalarını kullanıyor; internet yokken kılavuzun başlıkları Times'a düşmüyor. Kariyer İkizi ve Imposter'ın menü başlığı, öteki oyunlardaki gibi 800 kalınlıkta (Google'dan 900 geliyordu).
- **Dokununca indirme (yalnız web).** Parmak karta değdiği anda oyunun stil ve kod dosyaları inmeye başlar. Veri tasarrufu açıksa kapalı.
- **Uygulama paketi.** İçerik 89,3'ten 36,6 MB'a indi: hiçbir sayfanın açmadığı eski görseller, kaynak veriler ve ince karşılığı olan tam havuzlar pakete girmiyor (`android-app/paket-listesi.mjs`).

## Yaşam döngüsü

- **Türkçe harfler.** `captureInput` ayarı ğ, ı, ö, ş, ü harflerini düşürüyordu; kaldırıldı.
- **Geri tuşu.** Önce oyun içinde bir önceki sayfaya döner; geri gidecek sayfa yoksa uygulamayı kapatmadan arka plana alır.
- **Ses.** Uygulama arka plana geçince ses motorları durur, dönünce sürer. Telefon görüşmesinden dönüş de aynı yoldan açılır.
- **Boşta.** Menülerde ana iş parçacığı %0–0,1 çalışıyor, sürekli dönen bir animasyon ya da zamanlayıcı yok.
- **Maç ekranı.** 4 kat yavaş işlemcide, ekran kartı hızlandırması olmadan 55–58 kare/sn; 50 ms'yi aşan iş yok. Bu ekranda değişiklik yapılmadı.

- **Reklam.** Reklam SDK'sı ancak oyuncu "Gizlilik tercihlerin" kartında izin verince başlar; ret sonrası hiçbir çağrı gitmez. Bunu denetleyen test, izin kartı geldiğinden (29 Aralık) beri kırıktı ve `main`'de **Android AAB** işini durduruyordu. Artık izin akışıyla birlikte ve her PR'da çalışıyor.

Java kodunun derlendiğini `.github/workflows/android-derleme.yml` denetler; APK ya da AAB üretmez. Telefonda denenmedi. Yeni uygulama sürümünden önce bir telefonda şunlara bak: isim kutusuna "ğışöü" yaz, oyun içinde geri tuşuna bas, maç sırasında uygulamayı arkaya al.

## Testler

| Komut | Ne denetler |
|---|---|
| `node scripts/test_side_slim.mjs` | ince dosyalar, tarayıcıdaki okuyucu, bozuk ve eski biçimler |
| `node scripts/test_yasam_dongusu.mjs` | arka planda ses, kapalı sosyal panel, tekrar tekrar oynanınca bellek, düğüm ve dinleyici sayısı |
| `node scripts/test_ekran_olculeri.mjs [--hepsi]` | 13 ekran, 6 ya da 18 ekran boyu: taşma, örtülen ve küçük düğmeler |
| `node scripts/test_android_paket.mjs` | sayfaların açtığı her dosya pakette mi, paket boyu, kabuk ayarları |
| `node scripts/test_android_ads_frame.cjs` | reklam köprüsü uygulama çerçevesinin içinden: izinden önce sessiz, izinden sonra yükleme, ödül ve banner |
| `node scripts/olcum_acilis.mjs --json yeni.json` | bu belgedeki ilk tablo (test değil, ölçüm) |

Bellek testi: Football Wordle'da 60 yeni oyun, Higher or Lower'da 10 seri, Draft XI'da 6 maç, uygulama kabuğunda 24 ekran geçişi. Bellek en çok 0,3 MB arttı, dinleyici sayısı 2.
