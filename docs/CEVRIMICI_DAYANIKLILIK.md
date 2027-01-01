# Çevrimiçi maçlar: kopma, çıkış ve hükmen sonuç

31 Aralık 2026 denetiminde yeniden üretilen hatalar, bugünkü kurallar ve bunları koruyan test.

## Kurallar

| Durum | Sonuç |
|---|---|
| Bağlantı 45 saniyeden kısa süre koptu | Maç kaldığı yerden sürer. Oda silinmez, yalnız "ev sahibi yok" diye işaretlenir |
| Bağlantı 45 saniye ya da daha uzun koptu | Kopan mağlup, bekleyen galip. Kopan oyuncu geri sayımı kendi ekranında görür |
| Oyuncu bilerek çıktı ("‹", bağlantı, geri, sekme) | Çıkan mağlup. Ağ yoksa bir sonraki girişte yazılır, oyuncu ekranda kilitlenmez |
| Rakip kopmuşken öteki oyuncu çıktı | Sonuç yazılmaz |
| Oyun kendi sonraki sayfasına geçti (Draft XI: draft → taktik → maç) | Hükmen sayılmaz: `NEON_FORFEIT.handover()` |
| Eşleşen rakip hiç gelmedi | 60–75 saniye sonra açıklama ve ana menü düğmesi |
| Futbol Imposter'da oyuncu 30 saniye yok | Listeden çıkar, sıra ve oylar yeniden hesaplanır; oylama en çok 60 saniye |
| Saha Fethi'nde (3–4 kişi) oyuncu iki soruyu cevapsız bıraktı | Dönene kadar yerine bot oynar |

Süre ve sonuç tek yerdedir: `social/match-forfeit-v1.js`. Oyunun kendi çıkış düğmesi `NEON_FORFEIT.leave(devam)` çağırmalıdır; yoksa çıkan değil kalan oyuncu mağlup yazılır.

## Taşıyıcılar

`side-games/career-twin/firebase-peer-shim-v1.js` (Kariyer İkizi, EN 11, Saha Fethi, Açık Artırma, Draft XI), `football-xox/firebase-arcade-realtime-xox-v1.js` ve `firebase-arcade-realtime-imposter-v1.js` aynı davranır:

- Ev sahibi bağlanınca sunucuya "kopunca `hostConnected:false` yaz" kaydı bırakır, dönünce işareti geri alır. Eskiden sunucu odayı siliyordu.
- Misafir 45 saniye bekler, sonra odayı kapatır ve siler.
- `gameType` alanı olmayan (sahipsiz) ya da 90 saniyedir terk edilmiş oda kodu yeniden kullanılabilir.
- Oturum `authStateReady()` ile beklenir. Eskiden 1,4 saniyede bulunamayan oturumun yerine yeni misafir hesabı açılabiliyordu.

## Test

```sh
npm install --no-save --package-lock=false playwright@1.57.0
node scripts/test_cevrimici_mac.mjs            # 19 senaryo, yaklaşık 100 saniye
node scripts/test_cevrimici_mac.mjs auction    # adı eşleşenler
```

Oyunun gerçek sayfalarını ayrı tarayıcı bağlamlarında açar; Firebase yerine bellekte bir veri tabanı koyar (`scripts/cevrimici/`). Dış ağa ve canlı veriye çıkmaz. Aynı senaryolar düzeltmeden önceki `main` üzerinde çalıştırıldığında hiçbiri geçmedi.

**Sınırları:** Güvenlik kurallarını uygulamaz, gerçek Firebase SDK'sının yeniden bağlanma süresini ve mobil ağ gecikmesini taklit etmez, gerçek telefon değildir.

## Düzeltilen hatalar

| Önem | Sorun | Neden |
|---|---|---|
| P0 | Futbol XOX'ta misafir odaya hiç giremiyordu | Tanımsız değişken (`rt`) |
| P0 | Draft XI'de draft bitince maç oynanmadan hükmen sonuç yazılıyordu | Oyunun sayfa geçişi "kaçtı" sayılıyordu |
| P1 | Ev sahibi birkaç saniye kopunca maç iki tarafta da ölüyor, mağlubiyet misafire yazılıyordu | Oda bağlantı düşer düşmez siliniyordu |
| P1 | Açık Artırma'da "‹" ile çıkan galip, kalan mağlup yazılıyordu | Çıkış hükmen modülüne bildirilmiyordu |
| P1 | Futbol Imposter lobisinde oyuncu adı kod olarak çalışabiliyordu (XSS) | Ad HTML olarak basılıyordu |
| P1 | Imposter'da bir oyuncu kapanınca rol ekranı ve oylama kilitleniyordu | Kopan oyuncu izlenmiyordu, oylamada süre yoktu |
| P1 | Rally'nin dördüncü oyunu puanlanmıyor, seri bitmiyordu | Maç sayfası parti kimliğini taşımıyordu |
| P1 | Yavaş ağda kayıtlı oyuncu yerine misafir hesabı açılabiliyordu | Oturum beklemesi 1,4 saniyeyle sınırlıydı |
| P2 | Imposter ev sahibinde yükleme ekranı lobinin üstünde 20 saniye kalıyordu | Lobi "hazır" sayılmıyordu |
| P2 | Uzun kopmada iki oyuncu da galip oluyordu | Kopan oyuncu, çıkmış rakibini bekleyip kazanıyordu |
| P2 | Sahipsiz oda düğümü kodu kalıcı kilitliyordu | Temizlik koşulu `gameType` istiyordu |
| P2 | Ağ yokken maçtan çıkılamıyordu ("KAYDEDİLİYOR…") | Cevap süresiz bekleniyordu |
| P2 | Biten maçın sonucu, rakip çıkınca siliniyordu (XOX, İkiz, EN 11, Açık Artırma) | Kapanış, maçın bittiğine bakmıyordu |
| P2 | XOX'ta ev sahibi kaybederken yeni tahta açabiliyordu | Düğme maç sürerken de görünüyordu |
| P2 | Açık Artırma süresi, ev sahibi arka plana geçince duruyordu | Süre çizim döngüsüne bağlıydı |
| P2 | Turnuvada kısa kopmadan dönen oyuncu "çevrimdışı" kalıyordu | İşaret geri alınmıyordu |
| P2 | Taktik ve turnuva sayfasındaki oyuncu 30 saniyede partiden atılıyordu | O sayfalar çevrimiçi işareti yazmıyordu |
| P2 | Farklı oyuncu havuzu sürümündekiler eşleşip odada reddediliyordu | Kuyruk adı yalnız motor sürümünü taşıyordu |
| P2 | Arka plandaki telefon eşleştirilmeye devam ediyordu; bitmiş maça geri atılma; ikinci davetin sessiz kalması; arkadaş ararken yazının silinmesi | Ayrı küçük nedenler |

## Kalanlar

- **Hamle süresi yok** (XOX, Kariyer İkizi, EN 11): bağlı ama oynamayan rakip beklenir. Süre koymak ürün kararıdır.
- **Imposter'ın kimliği odadaki herkesin verisinde** (`state_json.imposterId`). Ekranda görünmez, ama teknik bilen okuyabilir. Çözüm: rolü oyuncuya özel, yalnız onun okuyabildiği düğüme yazmak; güvenlik kurallarıyla (#311) birlikte yapılmalı.
- **RE:VERSE'te rakibin çıktığı gösterilmiyor.**
- Yoklama fazlası: XOX ve Imposter, dinleyici varken odayı 2,2 saniyede bir yeniden okuyor.
