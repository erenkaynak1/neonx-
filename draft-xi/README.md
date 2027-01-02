# Draft XI v2 — prototype engine

Headless match engine for the Draft XI rebuild. The design and every rule it implements are in
[`docs/draft-xi-v2-tasarim.md`](../docs/draft-xi-v2-tasarim.md); lab results are in
[`docs/draft-xi-v2-lab-raporu.md`](../docs/draft-xi-v2-lab-raporu.md).

- `engine/core.mjs`: integer maths (seeded RNG, logistic lookup, tactic combination, event-log hash). No `Math.exp`/`Math.random`, so every browser computes the same match.
- `engine/logistic-table.mjs`: precomputed logistic table.
- `engine/formations.mjs`: all 17 formation templates from the design doc (section 15).
- `engine/sample-players.mjs`: 44 sample players in four squads. First-pass values for testing, not reviewed.
- `engine/match.mjs`: `simulateMatch({ home, away, seed, tacticHome, tacticAway })` → `{ score, stats, events, digest, ratings, motm }`.

Run the lab: `node scripts/draft_xi_lab.mjs 400` (add `--meta` for the meta hunter). Fast CI checks: `node scripts/test_draft_xi_engine.mjs`.

**Turnuva (2026-11-28):** `draft.html?mod=turnuva` → 4 ya da 8 takımlı yılan draft (sen + botlar) → `turnuva.html` eleme ağacı. Kendi maçın taktik ve maç ekranından geçer, diğer maçlar aynı motorla `ui/turnuva-ortak.mjs` içinde oynanır; beraberlik penaltılarla biter. Ana menüdeki TURNUVA bunu açar.

**Turnuva ekranı (2026-11-30):** `turnuva.html` yeniden yapıldı:
- **Sıradaki maçın:** iki armalı karşılaşma kartı (bot takımlar kurgusal; armaları renk ve baş harflerle çizilir), takım gücü (on birin kendi mevkilerindeki gücü), plan, rakibin üç yıldızı ve turnuva yolu.
- **Maç öncesi diziliş:** kadro aynı kalır; oyuncular yeni dizilişte en güçlü oldukları yerlere geçer (`dizilisDegis`). Plan ve ayarlar her maçtan önce taktik ekranında yeniden seçilir.
- **Aşamalar ve ağaç:** tur adımları; bağlantı çizgili eleme ağacı (telefonda yana kayar).
- **Maç sayfası:** oynanmış her maçta golcüler ve dakikaları, topla oynama, şut, korner, kart, penaltı sırası ve maçın oyuncusu. **MAÇI İZLE** maçı aynı tohum ve taktiklerle maç ekranında yeniden oynatır; tekrar sonuç yazmaz.
- **Tur sonuçları ve tablolar:** biten tur sırayla açılır (senin maçın üstte); gol krallığı ve takımlar listesi (DEVAM / ELENDİ / ŞAMPİYON).
- **Şampiyonluk ekranı:** kupa, şampiyonun yolu, gol kralı ve turnuvanın yıldızı (en yüksek ortalama maç puanı).
- **Elendiysen:** kalan turlar tek tek ya da hepsi birden oynatılır.
- **Görünüm (2027-01-01):** taktik ve maç önü ekranlarıyla aynı dil: gece stadyumu zemini, `hazirlik.css` başlıkları (`.dx-top`, `.dx-step`, `.dx-label`), lime ana renk, rakip kendi renginde. Ana düğme ekranın altında sabit durur. Ağaçta takımının geçtiği yol parlak çizgiyle gösterilir, açılışta oynanan tur görünür. Kupa: `ui/kupa-v2.webp` (oyunun renkleriyle hazırlanmış 3B neon kupa; kaynağı `scripts/art/kupa-v2.py` ve `kupa-v2-isle.py`).
- **Kalıcı kayıt:** turnuva cihazda tutulur (`localStorage`); uygulama kapanınca kaybolmaz. Draft menüsünde devam eden turnuva gösterilir, TURNUVADAN ÇIK onaylıdır.

**Adil seçim sırası:** turnuva draftında sıra her seferinde kurayla çekilir ve draft başlamadan gösterilir (önceden ilk seçim hep oyuncudaydı). Ardından yılan sırası 3. tur dönüşüyle uygulanır: 1. tur 1→N, 2. ve 3. tur N→1, sonra yön her tur değişir. Erken seçim daha değerli sayıldığında (her seçimde değeri azalan ölçü) takımlar arası seçim değeri farkı yaklaşık üçte birine iner (8 takım: 0,22 → 0,08). Açgözlü bot draftlarında, seçim sırasına göre ortalama takım gücü farkı 0,38 → 0,34.

**Testler:** `test_draft_xi_turnuva.mjs`:
- maç özeti, golcülerin skora uyması, turnuva sonucunun maç ekranı ve tekrar izleme sonucuyla aynı olması;
- gol krallığı, adil sıra, diziliş değişiminde kadronun aynı kalması;
- sayfa sözleşmeleri.

**Sitede yayında (2026-11-23):** ana menüdeki Draft XI (HEMEN BAŞLA, BOTA KARŞI, AYNI TELEFON) bu oyunu açar: `draft.html?mod=bot|iki` → `taktik.html` → `mac.html`. Klasik Draft XI (`neon-xi-core.html`) silinmedi: ONLINE ve TURNUVA modları ile ana menünün altındaki "Klasik Draft XI" bağlantısı onu açar; geri dönmek için `side-games/neon-home-v2.js` içindeki `single`/`bot` eylemlerini eski `clickTarget(...)` haline getirmek yeterli.

## Maç ekranı · 2D motor (2026-11-23)

`ui/mac.mjs` + `ui/mac/` beş katman (kullanıcının 2D maç motoru istemi): **durum** (olay kaydından oyun durumu, takım/oyuncu istatistikleri, önemli anlar), **taktik** (diziliş + taktik ayarlarından her oyuncunun hedefi: düz savunma çizgisi, bloğun topa kayması, pres + kademe + pas yolu kapatma, son üçte birde markaj; hücumda stoperlerin açılması, kanat genişliği, bindiren bek, pas üçgenleri, savunma arkasına koşu, ortada ceza sahası doldurma; duran toplar ve gol sevinci), **fizik** (oyuncu hız/ivme Hız'dan, yorgunluk; top yerden/havadan/şut/yuvarlanma; sabit 50 Hz), **yönetmen** (motor olayı → aksiyon: pas, orta, şut + kaleci, müdahale, faul, duran top), **çizim** (canvas, adımlar arası ara değer). Sonucu motor belirler; ekran onu oynatır. Oyuncu görevleri kullanılmaz (davranış mevkiden).
Kurallar: top yalnızca bir oyuncu dokununca hareket eder (vuran topa koşar, kafa topunu kazanan vurur, sahipsiz topa koşulur, kurtarış kalecinin erişiminde); top bir sonraki oyuncunun motordaki konumuna gider; oyundaki ölü top atışı kullanan oyuncuca noktaya taşınır, oyun dışına çıkan top yerine yeni top konur; korner her zaman topun çizgiyi geçmesiyle başlar; santralar (maç başı, ikinci yarı) iki yarıda dizilişle; devre arasında taraflar değişir. İzleme şekilleri: **Sadece spiker** (saha yok, ~1,5 dk), **Önemli anlar** (~4 dk), **Uzun özet** (~7 dk, daha uzun atak kuruluşları); hızlı maç kurulumunda ve draft→maç geçişinde seçilir, son seçim hatırlanır (`?izle=spiker|onemli|uzun`). Önemli anlar tam oynanır (1x: maç saniyesi ×1,6, ölü top hazırlığı hızlı), aralarda saat ilerler; maç 1x'te ~2,5–4 dk. Test yardımcıları: `?tohum=N`, `?an=N`, `?hizli`. CI: `scripts/test_draft_xi_mac.mjs` (istatistikler = motor, goller özette).

## Maç ekranı: seyir — atak, top, gol tekrarı, kamera, gerilim, gece stadı (2027-01-02)

Yalnızca maç ekranı değişti; **motor (`engine/`), sonuçlar ve olasılıklar, oyuncu güçleri, kimya, taktiklerin motora etkisi, draft, online eşleme aynı** (`git diff draft-xi/engine` boş, altın maçlar aynı).

- **Atak ve savunma (`ui/mac/taktik.mjs`, `ui/mac/yonetmen.mjs`)**: oyuncuların yeri iki gerçek maçın konum verisine göre ayarlandı (Metrica Sports örnek verisi, github.com/metrica-sports/sample-data).
  - Top ilerledikçe takım da çıkar: stoperler orta çizgiye, bekler ve orta saha topun hizasına gelir. Şekil topla sürekli kayar; faz değişince ya da top sahanın ortasını geçince kimse yeni yerine 10 m koşmaz. Orta sahadan ceza sahasına geç koşu ve uzak kanattan arka direk koşusu eklendi.
  - Savunma kalesine yaklaştıkça topa daha az kayar, üçüncü adam yalnızca top ortadayken basar, ilk adam top kazanılana kadar 2,5–3,6 m'den bekler.
  - Topu alan oyuncu pas vermeden önce kısa bir an topu tutar (boşsa uzun, baskıdaysa kısa; sabırlı planda uzun, hızlı planda kısa).
  - Uzun kale vuruşunu kaleci kullanır (motor topu alan oyuncuyu yazıyor; ekranda forvet geri dönüp topu kendisi dikiyordu).

| 12 maç, önemli anlar, açık oyun | önce | sonra | gerçek maç |
|---|---|---|---|
| top son 30 metredeyken kendi yarısında kalan hücumcu | 3,1 | 1,5 | 1,1 |
| son 35 metredeki hücumcu | 4,9 | 5,6 | 5,9 |
| 5 m/sn üstü ileri koşu (aynı anda) | 0,4 | 0,6 | 0,6 |
| topun 10 m çevresindeki savunmacı, son 30 m, ortada / kenarda | 3,8 / 3,3 | 3,6 / 2,0 | 3,6 / 1,9 |
| top kenardayken arka dörtlünün topa kayması | 11,4 m | 8,7 m | 6,5 m |
| topu tutanın 15 m içindeki pas seçeneği, son 30 m | 1,4 | 1,9 | 1,6 |

- **Top (`ui/mac/fizik.mjs`, `ui/mac/yonetmen.mjs`)**: hareketi gerçek fiziğe göre yeniden yazıldı.
  - Yerdeki top ayaktan hızlı çıkar, çim (1,7 m/sn²) ve hava (0,02·v²) onu yol boyunca yavaşlatır; 12 m'den uzun paslar ortalama 17 m/sn ile çıkıp 7 m/sn ile varır (19 m'lik pasın ortalaması 11,4 m/sn, izlenen gerçek maçlarda 13).
  - Pas, alıcının yetişeceği ağırlıkta atılır; alıcı top çıkar çıkmaz koşar ve topu ayağında karşılar. Boştaki topa, olduğu yere değil olacağı yere koşulur.
  - Havadan top hava direnciyle yavaşlar, yere inince seker ve yuvarlanır; uzaklaştırılan ve seken top oyuncunun önüne düşer, oradan ona doğru yuvarlanır. Gol olan top ağda durur ve yere düşer.
  - Top sürerken dokunuşlar yumuşaktır; koşu hızlandıkça top biraz daha öne açılır. Vuruştan önce bacak geri çekilir (0,14 sn).

| 12 maç, önemli anlar | önce | sonra |
|---|---|---|
| alıcının ayağında biten yerden pas (varınca 0,1 sn içinde) | %36 | %99 |
| top vardığında alıcının uzaklığı (ortanca) | 2,5 m | 0,7 m |
| sahipsiz topun peşinde geçen süre, maç başına | 54 sn | 13 sn |
| top sürerken topun hızı / oyuncunun hızı (p10–p90) | 0,49–1,72 | 0,80–1,35 |
| ayaktaki topun bir anda 5 m/sn'den fazla fırlaması, dakikada | 39 | 1 |

- **Gece stadı (`ui/mac/stadyum.mjs`, `ui/mac/cizim.mjs`; kullanıcının isteği)**: çim ve tribün karardı, saha çizgileri beyaz LED şerit: ışığı çime vurur. Hepsi bir kez saha resmine çizilir, kare başına ek yük yoktur.
- **Gol tekrarı (`ui/mac/tekrar.mjs`)**: ekran son 12,8 maç saniyesini kaydeder. Golden yaklaşık 3 sn sonra perde geçer, golü hazırlayan pas ya da orta, vuruş ve top ağda yakın kamerayla ağır çekim oynar (4,4–6,4 sn). Hiçbir şey yeniden hesaplanmaz; maç arkada bekler. Sahaya dokununca geçilir. Hareket azaltma açıksa tekrar ve kamera hareketi yoktur.
- **Kamera (`ui/mac/kamera.mjs`)**: kurulumda bütün saha görünür, top orta sahayı geçince yavaşça yaklaşır (son 30 metrede ×1,7), topu hep görüntüde tutar; geri pasta hemen uzaklaşmaz. Tekrarda topu, vuranı ve kaleyi birlikte tutan en yakın görüntü (×2,8'e kadar). Yalnızca görüntü değişir; oyuncu ve top konumlarına dokunmaz.
- **Gerilim**: top kaleye yaklaştıkça tribün sesi yükselir ve parlaklaşır, oyun biraz sakinleşir; şut havadayken görüntü yarı hıza iner. Paslarda hafif vuruş sesi var. Şut sesi (`sut.mp3`) yükleniyor ama hiç çalınmıyordu, artık çalıyor.
- **Özetler (`ui/mac/durum.mjs`)**: penaltı, direkt serbest vuruş ve kendi kalesine goller doğrudan golle başlıyordu (200 maçta 698 golün 78'i); artık faulü, ortayı ya da atağı da gösteriliyor.
- Maç süresi (1x, tekrarlar dahil): önemli anlar 5,9 → 6,3 dk, uzun özet 10,6 → 10,7 dk; mod seçimindeki ≈ 6 ve ≈ 11 dk etiketleri geçerli.
- Denetim: `scripts/test_draft_xi_seyir.mjs` (kamera topu kaçırmaz ve sıçramaz, her golün tekrarı var ve kaleyle birlikte görünür, hiçbir gol öncesiz başlamaz; pas yolda yavaşlar ve alıcının ayağında biter, ayaktaki top fırlamaz; hareket ölçüleri).

## Motor 0.7.1 · bire bir, ceza sahası şutları, ofsayt, duran top, xG (2026-12-25)

Denetim raporunun kalan motor bulguları. 800 maçlık pano (kulüp kadroları, karışık planlar; önce 0.7.0 → sonra 0.7.1):

| | önce | sonra | gerçek |
|---|---|---|---|
| gol / maç | 2,96 | 2,78 | ~2,7 |
| şut / takım | 10,8 | 11,2 | 12–14 |
| şut türleri: ceza sahası / uzak / kafa / bire bir | %32 / %26 / %26 / %16 | %42 / %27 / %21 / %9 | ~%50 / %33 / %15 / %7 |
| gol türleri: bire bir / ceza sahası / kafa | %33 / %25 / %23 | %22 / %35 / %23 | ~%15 bire bir |
| penaltı / maç | 0,22 | 0,28 | ~0,3 |
| ofsayt / maç | 2,97 | 2,43 | ~2 |
| en çok şut atanın takım şutlarındaki payı (medyan) | %42 | %40 | %25–35 |
| hat-trick / maç | 0,086 | 0,074 | ~0,035 |
| xG / takım (gol / takım) | 0,73 (1,40) | 1,42 (1,39) | xG ≈ gol |
| +8 güç farkıyla galibiyet | %83 | %82 | %75–80 |

- **Bire bir**: kazanılan her ara pası koşusu kaleciyle yalnız kalmak demekti. Artık yarışı açık farkla kazanan (yarısı) yalnız kalır; ötekinde rakip omzundadır: çoğunlukla baskı altında ceza sahasından vurur (bloklanabilir), yoksa oyun sürer.
- **Ceza sahası şutları**: ceza sahasında boştaki oyuncu daha sık vurur (17/12 → 30/21), ceza sahası dışından şut ağırlığı 19 → 23. Sık şut atan oyuncunun sonraki şutu biraz daha zor (her şut −%15, en az %25), pas da ona biraz daha az gider.
- **Ofsayt**: orta ve alçak blokta ofsayt toleransı 4/6 (önce 2/4); ara pası iki katına çıktığı için ofsayt 3'e yükselmişti.
- **Penaltı**: ceza sahası içindeki faul payı %12 → %15.
- **Duran top**: korner köşe bayrağından, ceza sahası yakınındaki serbest vuruş ortası faulün yerinden kullanılır (önce düello kullananın durduğu yerden ölçülüyordu). Kafa topu kazanan her zaman kaleye vurmaz: uzaktan, dar açıdan, kötü toptan indirir ya da uzatır (temel olasılık %95 → %75, en çok %90). Kafa şutu payı %26 → %21, kafa golü payı %23'te kaldı.
- **Yerleşme (posn)**: ceza sahası şutunda bitiricilik 70, yerleşme 15, ilk dokunuş 15 (önce 80/0/20); rakip yarı sahada yerleşmesi iyi oyuncu pas seçiminde ±1,5 m daha boş sayılır. Ayna testinde ±15 yerleşme: galibiyet %29/%33 → %32/%38.
- **xG**: her şut için (bloklanan ve dışarı giden dahil), zarı atmadan önce, ortalama vuruşla hesaplanır; penaltının xG'si de sayılır. Önce yalnızca isabetli şutlarda ekleniyordu, bu yüzden golün yarısıydı. Zar sırası değişmedi.
- Ekran: ara pasının peşindeki rakibin faulü artık pastan sonra kaydedilir (önce pastan önceydi: top hâlâ pasörün ayağındayken serbest vuruş oradan, 60–90 m öteden kullanılıyordu; 8 maçlık ölçümde topun 40 m/sn'yi aştığı adım 139 → 4, eski motorda 2).
- Taraf simetrisi: aynı kadro iki tarafta, 800 maç %34,9 / %36,0; kulüp başına 60 kulüp × 24 maç ev/deplasman farkı gürültü düzeyinde (eski motorla aynı).
- Kalan: şut sayısı hâlâ gerçeğin biraz altında (11,2), en çok şut atanın payı ve hat-trick yüksek, +8 güç farkı %82.

## Maç ekranı: korner yerleşimi, kanat planının eni (2026-12-26)

- **Korner**: ceza sahasındaki her oyuncunun kendi noktası var (forma sırasıyla `i % 6` / `i % 7` dağıtılıyordu, iki oyuncu aynı noktaya düşüyordu). Hücum: ön direk, arka direk, altı pas ortası, penaltı noktası, geç gelen, ceza sahası ağzı. Savunma: altı pas çizgisinde bölge, önünde ikinci hat, ağızda bir kişi. Savunmacı adamını bir adım öteden tutar (rakibinin durduğu yere ve koştuğu noktaya en az 2,2 m; topa giden ve kaleci hariç, top havadayken değil); takım arkadaşları arasında en az 2,2 m (barajda ve gol sevincinde 1,6 m kalır).
  - 12 maçlık uzun özet, korner kurulumunun her karesi: 2 m içindeki oyuncu çifti 5,3 → 1,1; 1,5 m içindeki 3,0 → 0,6.
  - 8 maçlık ekran ölçümü (`draft_xi_fizik_olcum.mjs 8 uzun`, önce → sonra): itişme adımı 20 494 → 16 889, zaman aşımı 5 → 5, sahipsiz top sıçraması 4 → 0, ışınlanma 0 → 0, izleme süresi 10,7 → 10,8 dk. Orta düellosu görsel eşleşmesi aynı (iniş farkı p90 0,00 m, karşılayanın topa uzaklığı medyan 0,05 → 0,04 m).
- **Kanat planının orta sahada dar görünmesi bir ölçüm yanılgısıydı**: top aynı yerdeyken kanat planı dengeli kadar geniş (top kenardayken 46,2 m / 44,7 m, ortadayken 48,7 m / 51,4 m). Kanat planı topu daha sık kenarda tutuyor (2060 / 1395 kare) ve top kenardayken uzak taraf doğal olarak daralıyor; ortalamayı düşüren bu. Kod değişmedi.

## Maç ekranı: top hızı, bekleyişler, yürüyüş, destek (2026-12-25)

Denetim raporunun 4. paketi. Sadece görsel katman değişti (`ui/mac/taktik.mjs`, `ui/mac/yonetmen.mjs`); motor, sonuçlar, olasılıklar aynı. Ölçüm: 24 maçlık uzun özet, ekrandaki 22 oyuncu ve top (önce → sonra):

| | önce | sonra |
|---|---|---|
| top 40 m/sn'yi aşan adım | 1802 | 5 |
| 35 m+ havadan topun en yüksek hızı (ort.) | 23,3 m/sn | 20,3 m/sn |
| zaman aşımına düşen bekleyiş (serbest vuruş, aut, ikinci top…) | 69 | 17–21 |
| topa 30 m+ uzaktaki oyuncunun yürüdüğü süre | %32 | %58 |
| topu tutanın 15 m içinde 2+ takım arkadaşı | %49 | %60 |
| kontra planı savunurken orta sahada top taşıyana en yakın oyuncu | 11,6 m | 8,8 m |
| kanat planı son üçte birde hücum eni (dengeli) | 50,2 m (50,3) | 52,0 m (49,9) |
| savunma hattının düzlüğü (std, medyan / p90) | 1,72 / 7,89 m | 1,79 / 8,18 m |

- **Top hızı**: havadan top yerden en fazla ortalama 26 m/sn, yerden top 22 m/sn gider. Motor duran top ortasının süresini köşe bayrağından değil kullananın durduğu yerden ölçüyor; 40 m'lik korner 0,6 sn'de (70 m/sn) uçuyordu. Kaleciden, direkten, bloktan seken top en fazla 24 m/sn, sekip yuvarlanan 18 m/sn.
- **Bekleyişler**: serbest vuruşta 9,15 m içindeki oyuncu topun tam tersine, koşarak çıkar (eskiden çemberin içinden yerine yürüyordu); kale vuruşunda rakip ceza sahasından koşarak çıkar, bekleme 4 sn; ikinci topa varış süresi oyuncunun gerçek hızıyla (durmadan kalkıp topta yavaşlayarak) hesaplanır, duran topa bir adım öteden uzanılır.
- **Yürüyüş**: topa 30 m+ uzaktaki oyuncunun yeri en fazla 1,6 m/sn kayar (15–30 m: 5,5 m/sn); geri dönmesi gerekiyorsa koşar. Kanat planında topa sahip takımın kanat oyuncuları hızını korur (genişlik onların işi).
- **Destek**: topu tutanın yanında üç (kısa pas planında dört) seçenek: içeride yan yana, arkasında, önünde koridorunda. Pas yoldayken başlarlar; stoperler yalnızca oyun kuruluşunda, kontrada yalnızca orta sahacılar gelir.
- **Kontra / alçak blok**: alçak blok topa kendi yarı sahasından önce, orta blok kadar erken çıkar (eskiden yalnızca kendi yarısında, 11 m içindekine).
- **Kanat planı**: uzak kanattaki kanat oyuncusunun ve bekin yeri çizgiye yakın, kanat oyuncusunun arkaya koşusu kendi koridorunda kalır. Son üçte birde dengeliden ~2 m geniş (önce aynıydı); orta üçte birde hâlâ dengeliden dar (45,8 m / 49,8 m), kalan iş.
- Motor tarafı (duran top ortasının köşe bayrağından ölçülmesi) 0.7.1'de yapıldı; kafa şutu sayısı da birlikte azaltıldı.
- Özet süreleri ölçüldü (1x): önemli anlar 5,9 dk, uzun özet 11,1 dk (etiketlerde ≈ 4–5 ve ≈ 7 dk yazıyordu); mod seçimindeki etiketler ve süre çubukları buna göre.

## Maç ekranı: takım bir bütün, akıcı hareket (2026-12-17)

Sorun (kullanıcı, Codex önerisiyle): takımlar bir bütün olarak hareket etmiyor, savunma dağınık, gerçek futbolda görülmeyen hareketler var (FM 2D gibi akıcı değil). Sadece görsel katman değişti; **motor (`engine/`), sonuçlar ve olasılıklar, oyuncu güçleri, kimya, taktiklerin motora etkisi, draft, online eşleme, saha ve tribün, renkler aynı** (`git diff draft-xi/engine` boş).

- **Takım şekli (`ui/mac/taktik.mjs` baştan):** savunmada tek bir hat yüksekliği — hat birlikte çıkar (≤ 3,2 m/sn) ve düşer (≤ 5,5 m/sn); orta saha ve forvet hattı ona sabit mesafede; blok topa kayar, top kanattayken daralır (uzak bek içeri kapanır, stoperler bağlı). Pres rolleri: 1. oyuncu topa kale tarafından basıp jokey yapar, 2. arkasında kademe, 3. en tehlikeli pas yolunu kapatır, diğerleri yerini korur. Ceza sahası yakınında savunmacı bölgesindeki adamı kale tarafından alır; kaleci topla kale arasındaki açıda. Diziliş pres ayarından doğar (4-3-3: yüksek preste 4-1-2-3, orta blokta 4-1-4-1, derinde 4-5-1).
- **Hücum:** faza göre şekil — kurulumda stoperler açılır, bekler genişler; orta alanda top tarafında üçgen; son üçte birde beş koridor ve arkada 2-3 kişilik denge. Zamanlanmış koşular: bindirme, içeriden koşu (underlap), son savunmacının omzunda koşu, forvetin gelip top istemesi, pas ver-koş. Orta gelirken ceza sahası kademeli dolar (ön direk, arka direk, penaltı noktası, geri pas, ceza yayı). Kontrada kanatlar ve forvet depar atar. Koşu "zarı" oyuncu + an karmasıdır: aynı maç hep aynı görünür.
- **Geçişler:** topu kaybeden birkaç saniye karşı pres yapar, topun önünde kalan geri depar atar; topu kazanan kontra planında (ya da yukarıda kazandıysa) hızla çıkar. Motor top kapmayı kazanan için yazar ama ekranda ikili mücadele daha oynanmamıştır: top kazanana gerçekten geçene kadar takımlar eski rollerini korur.
- **Hedefler sıçramaz:** şekildeki yer en çok 6,5 m/sn ile kayar (faz değişimi, kanat değiştirme, top kaybı). Tempo mesafeye göre: şekilde yürüme / jog / koşu; depar yalnızca preste, koşularda, topun önünde yakalanan oyuncunun geri dönüşünde ve kontrada. Topa uzak oyuncu daha sakin. Motorun top dışı konumları artık karıştırılmıyor (%15 karışım oyuncuları hattan çekiyordu).
- **Fizik (`ui/mac/fizik.mjs`):** tepki süresi 0,13–0,32 sn (Pozisyon Alma'dan) — yeni bir niyet hemen alınmaz, on bir kişi aynı karede kalkmaz; topu izleyerek yan adım (≤ 5 m/sn) ve geri geri koşu (≤ 3,6 m/sn), daha hızlısı için önce döner; tempo değişimi birkaç adımda. Top sürüşte ayağa yapışık değil: her dokunuşta öne itilir, oyuncu yetişip yeniden dokunur (hızlandıkça uzun, iyi dripling kısa dokunuş); ilk dokunuşta gelen topun hızının bir kısmı kalır. Pas ya da şuttan önce oyuncu vücudunu hedefe çevirir (en çok 0,4 sn).
- **Kırmızı kart:** kadro mevkileri maç sonuna göre değil olay anına göre (ilk düdükte herkes doğru mevkide, değişiklik kart anında). Eski savunma hesabı oyundan atılan oyuncuda hata verip ekranı donduruyordu (6 maçta 13 kez) — giderildi.
- **Çizim (`ui/mac/cizim.mjs`):** parlayan oyuncu diski bir kez sprite'a çizilip her karede damgalanıyor (her karede 22 kez `shadowBlur` telefonda en pahalı işti); yön göstergesi (küçük ok); hıza göre adım uzunluğu ve eğilme; depardaki oyuncunun arkasında kısa, takım renginde iz (koşular göze çarpar); golde ağ topun girdiği yerden esner. Saha, tribün ve renkler aynı.

Ölçüm (`scripts/draft_xi_gorsel_olcum.mjs 6`: 6 maç, uzun özet, açık oyun; hız ve bekleme `draft_xi_fizik_olcum.mjs`):

| | önce | sonra |
|---|---|---|
| savunan blok eni | 42,7 m | 31,5 m |
| arka hatta yan yana iki oyuncu arası (ortanca / p90) | 18,0 / 26,7 m | 11,2 / 19,3 m |
| savunan blok boyu (ortanca / p90) | 33,4 / 48,7 m | 31,5 / 49,8 m |
| savunma hattı – orta saha | 14,6 m | 14,0 m |
| hücum eni | 54,8 m | 48,8 m |
| hız (<2 / 2–4 / 4–5,5 / 5,5–7 / ≥7 m/sn) | 29,3 / 32,8 / 30,4 / 4,5 / 2,9 % | 28,7 / 36,1 / 28,3 / 3,7 / 3,1 % |
| ekranı donduran hata (6 maç) | 13 | 0 |
| zaman aşımına düşen bekleme (4 maç) | 9 | 6 |

"Topun 15 m çevresindeki takım arkadaşı" ortancası 2 → 1: eski kod her an en yakın iki oyuncuyu topa koşturuyordu (Codex önerisinde sorun olarak geçen); destek artık mevkiden geliyor. Orta alanda ortanca 2; son üçte birde 1, çünkü orta gelirken oyuncular ceza sahasına girer.

## İzleme turu: top hep oyuncuda, kanattan orta, gerçek duran toplar (2026-11-30, motor 0.5.2)

Maçlar izlenip ölçülerek (`act_audit`, geniş anomali taraması, kare kare izleme) bulunan sorunlar:

- **Motor 0.5.2, topu kazanan topun yanında:** `setPoss` topu kazananı topun olduğu yere koymuyordu, `layout()` da her adımda onu topsuz olarak kendi diziliş yerine (30 m'ye kadar) yürütüyordu. Sonraki aksiyonu, şut bile, oradan yapılıyordu: top bir yerde, oyuncu 20–30 m ötede. Paslar, ortalar ve şutlar topun olmadığı yerden çıkıyordu. Artık topu kazanan topun yerinde; diziliş yerine giderken topu yanında götürür (iki aksiyon arası en çok 40 m, `HOLDER_STEP`), top hep onda. Denge aynı: 400 örnek maçta gol 3,03 → 3,08, şut 28,4 → 28,5; havuzdaki kulüp 11lerinde 2,06 → 2,05 (30 m sınırla 1,61 oluyordu).
- **Orta kanattan:** top alıcıya "ulaşabileceği" noktada verildiği için ortacı geride kalıyor, ortaların çoğu kaleye 40–45 m'den atılıyordu. Ortacı artık motorun orta noktasına (kanat, son 35 m) koşarak sürüp oradan ortalar. Engellenen ortada da aynısı geçerli: savunmacı ona çıkar ve önünde kayar.
- **Sürüş temposu:** bekleme kapısı her top sürüşünü "jog"a çeviriyordu (şut öncesi sprint dahil). Şimdi duran top noktasına jog, şut pozisyonuna sprint, ortaya koşu.
- **Pas, alıcının ulaşabileceği yere:** ulaşma hesabı oyuncunun ilk andan son hızının %85'iyle koştuğunu varsayıyordu; fizikte hız yavaş artar. Paslar alıcının 5–12 m önüne düşüyordu. `reachIn` artık fizikle aynı adımlarla hesaplıyor (tepki, ivme, tempo artışı).
- **Üst üste binme yok:** iki oyuncu birbirinin içinden geçiyordu. Fizikte yumuşak ayırma var (`separate`): takım arkadaşları 1 m, rakipler 0,75 m arayla durur; temas anları ve gol sevinci hariç.
- **Serbest vuruş:** saha içindeki serbest vuruşlar katı diziliş sıralarıyla kullanılıyordu. Artık açık oyun şekliyle (herkes adamını alır) kullanılıyor; rakip 9,15 m uzakta durur, vuruş rakipler çekilene kadar biraz bekler (en çok 2,5 sn). Ceza sahasına ortalanan serbest vuruşu motor doğrudan kafa topu / orta olarak kaydediyordu, 2D'de hiçbir kurulum olmadan oynanıyordu. Şimdi en iyi duran top kullanıcısı motorun faul noktasına geçer, savunma ceza sahası çizgisinde hat tutar, hücum oyuncuları bir adım geride bekleyip ortaya koşar (`fk_box`).
- **Aut atışı:** rakipler ceza sahasından çıkana kadar biraz beklenir (en çok 3 sn). **Ofsayttan sonra** yuvarlanmaya devam eden top kovalanıp geri sürülmez, noktaya top konur.
- **Top hızları:** blok, kaleci çelmesi, direk, ofsayt pası ve sekme sabit süreliydi, mesafeden bağımsızdı; yerden top saniyede 50 m'ye çıkıyordu. Artık süre mesafeye göre hesaplanıyor.
- **Tempo ve yarışlar:** oyuncu hızlanınca hemen, yavaşlamadan önce 0,8 sn o tempoyu tutar. Uzağa düşen ikinci topa ve top kapmaya koşuda bekleme süresi mesafeye göre (önceden sabit 3,5 sn idi).

Ölçüm (tohum 5 / 14 / 27):

| | önce | sonra |
|---|---|---|
| geriden orta (kaleye 35 m'den uzak) | %100 / 86 / 67 | %36 / 11 / 10 |
| şut öncesi sürüş, p90 | 29 / 32 / 37 m | 21 / 38 / 38 m |
| iki oyuncunun üst üste olduğu kare | %6,6 / 7,2 / 8,2 | %0 / 0,2 / 0,1 |
| en hızlı yerden top | 21 / 51 / 15 m/sn | 25 / 19 / 22 m/sn |
| ışınlanma, donma, kalecinin ceza sahası dışında topu tutması | 0 | 0 |

Şut öncesi uzun sürüşler bazı maçlarda kalıyor; ama artık motorda da top oyuncunun ayağında (kontra koşusu), savunma ona çıkıyor. Sınır 30 m olunca p90 20 m'ye iniyordu, fakat havuzdaki kulüp 11lerinde gol 2,06'dan 1,61'e düştüğü için denge seçildi.

Ofsayt pozisyonu, top havada değilken: %0,2 / 0,3 / 1,0 (önce %0 / 0 / 0,3). Bunlar savunma geri çekilirken birkaç kare geride kalan forvetler; top havadayken (orta, ara pası) çizginin arkasına koşu sayılmaz.

## Her oyuncu kendi kararını verir · skor tabelası (2026-11-30)

**Bireysel kararlar** (`ui/mac/taktik.mjs` → `individual`): takım şekli her oyuncuya bir "çapa" verir (rolünün onu şu an koyduğu yer); aksiyonda olmayan her oyuncu her 0,2 saniyede çapasının çevresindeki 12–13 noktayı kendi işine göre puanlar ve en iyisini seçer (yeni nokta ancak bir önceki seçiminden açıkça iyiyse — kararsızca gidip gelmez). Kendi özellikleriyle:
- **Topa sahip takım:** en yakın rakipten uzaklık (alan; iyi pozisyon alan forvet daha çok arar), toptan açık pas yolu (vizyonu yüksek orta saha daha çok), kazanılan alan, ofsayta düşmemek, takım arkadaşının dibine girmemek; orta saha topa pas mesafesinde kalır, defans yerine yakın durur.
- **Savunan takım:** bölgesi; aldığı adamın kale tarafı (kendi üçte birimizde sıkı ve daha uzaktan alınır, iyi markajcı daha sıkı); toptan rakiplere giden pas yollarının üzerinde durmak (iyi top kapan daha çok); savunma hattının derinliği (disiplinli olan daha çok); takımdan kopmamak. Adamın gideceği yere (hızıyla) bakar; adam tutan oyuncu adamının hızında koşar (mesafeye göre seçilen tempo onu hafif koşarken geride bırakıyordu), salınım ve motor konum karışımı ona uygulanmaz.
- Motorun konumlarının karışımı %55 → %15 (oyuncunun kendi kararı öne çıktı; alıcılar ve aksiyondakiler zaten motorun yerinde).

Ölçüm (tohum 5 / 14, top oyundayken):

| | önce | sonra |
|---|---|---|
| son üçte birde kale tarafından 3,2 m içinde tutulan hücumcu | %16 / %6 | %24 / %21 |
| son üçte birde hücumcuya en yakın savunmacı (ortanca) | 5,3 / 8,2 m | 4,3 / 4,9 m |
| kendi yarı sahasında tutulan hücumcu | %13 / %6 | %19 / %16 |
| toptan açık pas yolu olan hücumcu | %71 / %55 | %58 / %29 |
| savunan takımın boyu | 29 / 36 m | 25 / 23 m |

Ofsayt pozisyonu %0,7, zaman aşımı 2, ani geri dönüş 0, üst üste binme %0,2 (değişmedi). CI: `test_draft_xi_mac.mjs` içinde bireysel karar testi.

**Skor tabelası** (`mac.html`, `ui/mac.css`, `ui/mac.mjs`): yayın tarzı; maç başında yukarıdan kayarak girer. Golde skor rakamı yuvarlanarak değişir ve takım renginde parlar, tabelayı takım renginde bir ışık süpürür; golü atan ve dakikası takım adının altına yazılır (penaltı "(P)"); sahadaki büyük "GOL!" kaybolunca sahanın üstünde "GOL · oyuncu dakika · skor" şeridi iner. Kartlar takım adının yanında küçük sarı/kırmızı kart olarak belirir; saatte canlı nokta ve devre (1. YARI / DEVRE / 2. YARI / MAÇ SONU); baskı çubuğu yumuşak geçişli. Hareketi azalt ayarında animasyonlar kapanır.

## Işınlanma hissi, korner kaynakları, ölü zaman (2026-11-29, motor 0.5.1)

Sorun (kullanıcı): bazen herkes neredeyse dururken bir oyuncu yarı sahadan ışınlanır gibi gelip topu alıyor; kornerleri hep savunmacı durduk yere dışarı atıyor (kaleci çelmesi, savunmacıya çarpan top yok).
Ölçüm (ekranda, normal hızda; 2 maç × 3 farklı pozisyon):

| | önce | sonra |
|---|---|---|
| "biri uçarken herkes duruyor" kareleri (en hızlı > 17 m/sn görünür, ortanca < 3) | %0–9 | %0 |
| oyun hızlandırılmış kareler | %5–47 | %0,3–4 |
| ekrandaki en hızlı oyuncu (görünür hız, %99) | 22–25 m/sn | 14–18 m/sn |
| açık oyunda bir oyuncunun topa gelmesini bekleme (maç başına, oyun sn.) | 187 / 210 | 138 / 126 |
| duran top hazırlığında bekleme | 106 / 109 (throw dahil 177) | 31 / 24 |
| zaman aşımıyla oynanan aksiyon | 13–14 | 1–2 |

Nedenler ve düzeltmeler (`ui/mac/yonetmen.mjs`, `ui/mac/taktik.mjs`, `ui/mac.mjs`):
- Bir aksiyon oyuncunun topa gelmesini beklerken oyun zamanı ×1,8 hızlanıyordu ve diğer herkesin hedefi donuyordu: koşan tek kişi ekranda ~27 m/sn görünüyordu. Hızlandırma artık yalnızca ölü topta (×1,5), beklerken saha şekli tahmini süreyle akmaya devam eder.
- Her önemli an motorun olaydan *sonraki* karesiyle başlıyordu (pasla başlayan anda top alıcıdaydı, pasör 40 m koşup topa gidiyordu); artık topla yapılan ilk aksiyonda bir önceki kareden, topu tutan adam topun başında başlar.
- Paslar, uzaklaştırmalar ve kötü paslar artık alıcının (sonraki dokunanın) koşu yoluna, topun vardığı anda yetişebileceği yere atılır; alıcı topa yetişmek için gereken temposunda koşar (her pasa depar yok); topu tutan adam varsayılan olarak hafif koşar.
- Top kapmada savunmacı uzaksa top sahibi topu ona doğru sürer (buluşurlar); zaman aşımında top hiçbir zaman uzaktaki oyuncuya ışınlanmaz, ona doğru seker. Uzakta kazanılan sahipsiz top ona doğru yuvarlanmaya devam eder.
- Duran top kullanıcısı (korner, taç, serbest vuruş) 15 m'den uzaksa yayındaki gibi kısa bir kararma (0,9 sn) olur ve herkes yerinde açılır; yakınsa koşu temposunda (depar değil) gelir. Doğrudan serbest vuruş da duvarıyla kurulur.
- Taç atışı: top yan çizgiden çıkar, atacak oyuncu çizgiye gelir, elle kısa atar; diğerleri açık oyun şeklinde kalır.
- Kornere giden uzaklaştırma ilk vuruşta olur (kafa ya da kayarak sektirme), savunmacı topu durdurup sakince dışarı atmaz; kafa mücadelesini savunmacı kazanırsa uzaklaştırma onun kafasıdır.

Motor 0.5.1 (`engine/match.mjs`): şut bloku hiç yoktu (savunmacının şut çizgisine 3 m'den yakın olması gerekiyordu, motorun dağınık konumlarında 300 şutta bir). Artık ceza sahası dışından ~%40, içinden ~%27 taban (derin savunmada ×1,25, yüksek hatta ×0,85, adam markajı – şutçunun şutu ile kayar); geçen şutların isabeti biraz kolaylaştı, gol seviyesi aynı (400 kulüp maçı: 1,94 → 1,93). Korner kaynakları:

| | önce | sonra |
|---|---|---|
| kötü ortayı savunmacı dışarı atar | %91 | %51 |
| kafa mücadelesinden uzaklaştırma | — | %25 |
| kalecinin çelmesi | %5 | %11 |
| bloke şut | — | %11 |
| engellenen orta | %3 | %3 |

(korner/maç 9,5 → 8,6; bloke şut payı %0 → %15). CI: korner kaynakları ve blok payı `test_draft_xi_mac.mjs` içinde.

## Savunma çizgisi, bireysel hareket, ikili mücadele (2026-11-29)

Sorun (kullanıcı): hücum oyuncuları hep savunmanın arkasında duruyor; pas, ikili mücadele ve sahipsiz top savaşı az görünüyor; her oyuncu kendi mantığıyla hareket etmeli.
Ölçüm (ekranda kare kare, top oyundayken; tohum 5 / 14):

| | önce | sonra |
|---|---|---|
| en az bir hücumcu ofsayt pozisyonunda | %11 / %36 | %1 / %3 |
| hücumcu son defans oyuncusunun arkasında | %8 / %25 | %0,1 / %0,8 |
| özette pas (12 maç ortalaması) | 42 | 77 |
| özette ikili mücadele / sahipsiz top | 19 / 10 | 21 / 16 |
| sahipsiz topta iki takımdan da oyuncu topun yanında | %5 / %50 | %34 / %48 |

Değişenler (`ui/mac/taktik.mjs`, `ui/mac/yonetmen.mjs`, `ui/mac/durum.mjs`):
- **Çizgi disiplini** (`discipline`): motorun konumları karıştırıldıktan sonra son hedeflere uygulanır. Hücumcu ofsayt çizgisinin (sondan ikinci rakip ya da top) gerisinde beklemez, geçtiyse geri döner; arkaya koşu pas atıldığında yönetmenin işidir. Savunma hattı en derindeki forvetin kale tarafında kalır, forvet derine inince hat onunla düşer (ofsayt tuzağı anı hariç).
- **Bireysel hareket**: her oyuncunun kendi yavaş ritmi var. Forvet ya son savunmacının omzunda (stoper–bek arasındaki kanala kayarak) ya da topa gelir; hızlı forvet ve ara pası / hızlı / kontra planında omuzda daha uzun kalır. Merkez orta saha son üçte birde ceza sahası önüne geç gelir, 10 numara çizgiler arasında kayar.
- **Adam adama + alan**: kendi yarı sahamızda her savunmacı ve ön libero alanındaki hücumcuyu kale tarafından alır (son üçte birde sıkı, dışarıda bir adım geride); orta sahacılar adamıyla top arasındaki çizgide durur (pas yolu gölgesi). Rakibe giden pasta savunma topun gideceği yeri okur: en yakın adam alıcıya basar.
- **İkili mücadele**: top kapma / pres kazanma artık temasla başlar — iki oyuncu yarım saniye omuz omuza mücadele eder (top sahibi korur), sonra kazanan topu alır. Çalımda savunmacı önce gelip temas eder, sonra geçilir.
- **Sahipsiz top yarışı**: motorun bu topu iki oyuncu arasında kararlaştırdığı yerde (sahipsiz top, ikinci top, ara pası kovalaması) diğer takımın en yakın oyuncusu da topa koşar, bir adım geç kalır (yakınsa kayar).
- **Özetler**: atak kuruluşu artık pas sayısıyla ölçülür (önemli anlarda 6 pas); kısa bir atakta topun nasıl kazanıldığı (rakibin bozulan atağı ve oradaki mücadele) da gösterilir. Önemli anlar ≈ 4–5 dk.

Hareket kalitesi değişmedi: ani geri dönüş ≈0, hız aşımı yok, üst üste binme %0,1.

## Seyir gerçekçiliği (2026-11-27)

Ölçüm (ekranda kare kare 22 oyuncu): ani geri dönüş ve hız aşımı yok, üst üste binme %0,2, top oyundayken donup kalma %0,7 — hareket fiziği sağlam. Kalıplaşma motordaki şut dağılımındaydı (300 maç, gerçek futbol ≈ değerleri):

| şut türü | önce | sonra | gerçek |
|---|---|---|---|
| ceza sahası dışı | %5 (dönüşüm %1) | %20 (dönüşüm %2–3) | %35–40 (%3–4) |
| ara pasıyla karşı karşıya | %11 | %7 | %5–7 |
| oyun içi orta → kafa | %17 | %14 | %10–12 |

Değişenler: ceza sahası önünde uzaktan şut seçeneği belirgin arttı (isabet tabanı %20 → %30, gole dönüşüm gerçekçi), ara pası ve otomatik orta azaldı, şut ağırlıkları ×0,75 (takım başı şut ~14,5 → ~13), son 30 m'de pas biraz zor; gol seviyesi korunarak dönüşüm yeniden ayarlandı (eşit kadro ≈3,1, draft ≈3,2, kornerden kafa golü ≈%5). Ekranda: şekildeki her oyuncu kendine özgü yavaş bir ritimle hafifçe kayar (savunma hattı daha az), takım tek parça bir blok gibi hareket etmez. Saha: koyu çim, neon lime çizgiler (parlama + parlak çekirdek), camgöbeği kaleler.

## Online (2026-11-27)

Draft XI online 1v1: ana menüdeki ONLINE ya da draft girişindeki ONLINE modu sosyal sistemin seçicisini açar (arkadaşlarınla parti / rastgele rakip). Mod kimliği `draftxi` (sosyal katmanın bütün listelerinde kayıtlı; klasik oyun `draft` olarak "Draft XI (Klasik)" adıyla duruyor), oda `rooms/DX-<kod>` (ortak Firebase oda köprüsü `side-games/career-twin/firebase-peer-shim-v1.js`).
- Draft: odayı kuran (host) yetkili; misafirin seçimi host'a gider, host uygular ve ikisine yayar. Seçim başına 45 sn, süre bitince host otomatik seçer. Kopan misafir yeniden "hello" atınca bütün durum yeniden gönderilir.
- Taktik: her telefon yalnızca kendi takımının taktiğini kurar.
- Maç: iki telefon aynı odaya yeniden bağlanır; misafir taktiğini gönderir, host iki taktiği ve tek bir tohum (seed) yollar; motor deterministik olduğu için iki ekranda aynı maç oynanır. Sonuç `neon-match-result` ile liderlik / ikili sonuç / rally'ye yazılır.
- Kod: `ui/online.mjs` (oda bağlantısı, sonuç bildirimi). Test: `scripts/test_draft_xi_online.cjs` (CI). Giriş ekranı artık diziliş sormaz: herkes 4-3-3 başlar, draft sırasında takım panelinden değiştirir.

## Motor 0.5 · taktik dengesi (2026-11-27)

Ölçüm: aynı kadro iki tarafta, her plan çifti iki yönde (`plan puanı` = 6 rakibe karşı ortalama puan).

| | önce | sonra |
|---|---|---|
| plan puanları (en düşük – en yüksek) | otobüs 0,67 – tiki-taka 1,88 | otobüs 1,08 – tiki-taka/pres 1,53 |
| otobüse karşı dengelinin attığı gol | 3,1 | ≈1,5 |
| kontra – tiki-taka (kontranın puanı) | 0,89 | ≈1,4 |

Değişenler (hepsi mantık kuralı, zar değil): derin hat ceza sahasını doldurur → ortanın isabeti düşer, kafa topunda savunmanın sayı üstünlüğü sayılır, ceza sahası şutu zorlaşır; kapatılan bölge pas yolunu da kapatır (merkezi kapatan ortadan oynayana, kanadı kapatan kanat oyununa karşı güçlü), açık bırakılan bölgeye pas biraz kolay; açık kanat ortacıya zaman verir ama isabeti eskisi kadar artırmaz; yüksek hatta karşı kontra bir aksiyon uzun, kontra paslarında alan avantajı; ara pasıyla sıyrılan oyuncu ceza sahasına kadar götürür; yüksek hat ofsayt tuzağı kurar (az erken koşan da yakalanır), derin hat neredeyse hiç ofsayt yapmaz; yüksek pres kısa pasla geriden çıkana karşı daha etkili, uzun topla atlatılır, 65. dakikadan sonra yorulur; yüksek hattın pas desteği −400 → −220; serbest oyunun riskli pası 250 → 380; kanat planında top sürüşü yakın kenara açılır. Tiki-taka ve pres hâlâ biraz önde (1,53), otobüs biraz geride (1,08).

Plan ekranı: bekler artık dörtlü savunma hattında çizilir (topa sahip diziliş onları orta saha hizasına koyuyordu); yalnızca Kanat oyunu planında bindirir.

## Motor 0.5 · bitirişte çeşitlilik, kornerler, top sürüşü (2026-11-23)

Sorunlar (kullanıcı): şutları hep aynı oyuncu çekiyor; top sürüşü kale ağzına kadar gidip geri dönüyor; topa kimse dokunmadan korner; kornerden kafa golü yok.
Ölçüm: 400 draft maçı (NEON XI havuzu) + eşit kadro (A–A) korner senaryoları.

| | önce (0.4.1) | sonra (0.5.0) |
|---|---|---|
| takımın en çok şut çekeninin payı | %68 | %58 |
| gollerde forvet / kanat / orta saha / stoper | %90 / %2 / %5 / %1 | %76 / %4 / %7 / %13 |
| kale çizgisine 6 m'den yakın biten top sürüşü | %6,8 | %0 |
| kötü ortadan dokunuşsuz korner | %92 | %0 (korner hep defansçıdan) |
| kornerden kafa golü (eşit kadro) | %2,4 | %4,8 (güçlü kafa+orta / zayıf hava savunması ≈%11, tersi <%1) |

Değişenler: hava topuna kimin gideceği ağırlıklı seçim (kafa², yakınlık; duran topta stoperler gelir); ara pasında koşucu ağırlıklı seçim (hız+pozisyon², kanatlar ×1,15) ve kanattan koşu içeri kıvrılır; kanat oyuncusu şuttan önce içeri kat eder; kanatta/ceza sahası önünde şut seçeneği arttı; top sürüşü ortada penaltı noktasında, kenarda çizgiye yakın durur, penaltı noktası civarında şut ağırlığı artar, ceza sahasında adamını geçen yakın mesafeden vurur; kötü orta korner olacaksa en yakın defansçı uzaklaştırır; duran top ortası daha isabetli, duran toptan kafa vuruşu daha temiz (isabet ve kaleci aşamasında bonus — hepsi yetenekle ölçeklenir); kafa vuruşu yerden şut gibi bloklanmaz; bitiricilik eğimi 85 → 72, dönüşüm tabanı yeniden ayarlandı (kafa hariç biraz düşük, kafa ×1,1); kanat taktiğinde çizgi koridorları daha çok aranır, "kanat atağı" sayımı ceza sahası içi pasları saymaz. Eşit kadro ≈3,3 gol, draft maçları ≈3,2, gerçek kulüp 11'leri ≈1,9–2,3.

İstatistik gerçekçiliği (ikinci tur): yanında rakip olan her top sürüşü artık çalım sayılmıyor (2,5 m'de rakip ya da 2,5–5 m'de %40), çalım seçenekleri yarıya indi, zaman pasa gitti; kısa pas tabanı %85 → %88, uzun top seçeneği azaldı. Takım başına (kulüp 11'leri): pas 329 → 382, isabet %75 → %80, çalım denemesi 43 → 24, şut ~10–15, isabetli ~4–6, faul ~11, korner ~4,5. Şut isabeti ve rakip yarı sahadaki pasın zorluğu artık sabit bir eşiğe değil, rakip savunmanın kalitesine (top kapma, markaj, hız) göre: eşit takımlar hangi seviyede olursa olsun benzer pozisyon bulur. Kanat planında top sürüşü yakın kenara açılır. Hava topu düellosu orta noktasında olur (atak ve savunma oyuncusu ve top oraya taşınır; ekranda kornerin kendi yarı sahaya gitmesi bundandı). Ekranda aynı kulüp kendisiyle oynarsa deplasman oyuncularına ayrı kimlik verilir (önceden bütün olaylar tek takıma yazılıyor, topla oynama %0–%100 görünüyordu).

## Motor 0.4 · gol seviyesi ve plan dengesi (2026-11-23)

Hedef (kullanıcı): eşit kadrolar, iki takım da dengeli → maç başına ~3 gol; açık oyunda 5–6, savunmacı maçta 1–2 gol olabilir; hiçbir hazır plan baskın değil.
Ölçüm: draft benzeri eşit kadrolarla 6×6 plan tablosu (her hücre iki yönde 240 maç).

| | önce (0.3.1) | sonra (0.4.0) |
|---|---|---|
| dengeli – dengeli gol | 3,52 | 3,05 (1–2 gol %38, 3–4 %39, 5+ %19) |
| otobüs – otobüs gol | 2,09 | 1,98 |
| plan puanları (en düşük – en yüksek) | 1,10 – 1,70 | 1,34 – 1,51 |

Değişenler: hat yüksekliğinin hücum karşılığı (alçak blok 10 m düşer, rakip yarı sahada destek az; yüksek hat paslarda derli toplu), alçak bloğa karşı uzaktan şut kolaylaşır; kapatılan alan +20/−10 ve +10/−20 (ortalamada eşit); sıklık çarpanları puan etkileri gibi birleşir (en fazla ×3); kısa pas daha isabetli ve son üçte birde şutu boğmuyor; kontra 2 aksiyon ×1,5, kontrayı kesen faulde sarı %30 (önce %60: kontra takımının rakibi maç başına 0,36 kırmızı görüyordu); uzun pas %40, ara pası okunmaya daha açık; serbest oyunun cezası hafifledi; temkinli müdahale −10; gole dönüşüm ×0,8.

## Oyuncu havuzu: NeonXI (2026-12-31)
Yeni birincil kaynak `data/ozellik-kaynak/neonxi27.csv`: 100'lük 28 ham ve 14+4 birleşik yetenek, mevki puanları, güncel ve eski kulüpler. `python scripts/import_draft_xi_neon27.py <CSV>` mevcut Excel'e aktarır; ardından `python scripts/draft_xi_havuz_excel_oku.py` ile oyun havuzu üretilir. Birincil kimlik CSV'deki NX_… değeridir, görünen ad aynen korunur. Önceki ID yalnızca geçmiş kayıtları okumak için alias olarak saklanır; yaş, boy, ülke, ayak korunur ve tekil ad eşleşmesi zorunludur. Online eşleşmelerde aynı havuz sürümü gerekir. Eksik/kaleci çelişkili yeteneklerde eski puan korunur, kaynak durumu açıkça işaretlenir. Ana mevki ve 85+ ikincil uygunluk yeni kaynaktan gelir; uygunluk puanı genel oyuncu gücü değildir. Motor mevcut 14+4 birleşik nitelikleri doğrudan kullanır; 28 ham nitelik, 18 hazır birleşik nitelik ve mevki puanları ayrıca saklanır; yeni değeri olmayan oyuncunun kaynak nitelikleri null, motorun kullanılan puanları açıkça eski havuzdan gelir. Güncel kulüp tek ve geçerliyse CSV önceliklidir; çoklu, bilinmeyen veya aynı isimli farklı futbolcuyla eşleşen kulüplerde eski takım kullanılır. Geçmiş kulüplerin tarihleri ayrılır, tekrarlar/yer tutucular elenir ve eksik alan eski kayıtla doldurulur; lig yeni kulübe göre mevcut veri kaynağından eşleştirilir. Eski kalibrasyon betiği bu havuzdayken çalıştırılmaz.

## Oyuncu havuzu: Excel (2026-11-23, tarihsel yöntem)

Oyunun kullandığı havuz **`data/eren-oyuncu-havuzu.xlsx`** dosyasıdır; `data/havuz-neon.mjs` ondan üretilir (Draft, Taktik, Maç ve İnceleme ekranları bunu okur).

- Düzenleme: Excel'de puan, mevki, kulüp, yaş vb. değiştir, satır ekle/sil, sonra `python3 scripts/draft_xi_havuz_excel_oku.py`. Hatalı hücre (1–99 dışı puan, bilinmeyen mevki, tekrar eden isim) varsa dosya yazılmaz, hatalar listelenir.
- Kontrol: `python3 scripts/draft_xi_havuz_excel_oku.py --check` (CI'da çalışır) + `node scripts/test_draft_xi_pool_neon.mjs`.
- Excel'i havuzdan yeniden üretmek: `python3 scripts/draft_xi_havuz_excel.py`.
- Mantık hatası düzeltmesi: `python3 scripts/draft_xi_havuz_duzelt.py --database <transfermarkt.duckdb>` (açık veri seti: dcaribou/transfermarkt-datasets). Yaş/boy/ayak, maç kadrolarından mevki (3-5'li savunmada kanat bek), 2025-26'yı bitirdiği kulüp, gollerden zayıf ayak, özellik çelişkileri (mevki grubu tutarlılık modeli + eski açık veri havuzu), kaleci derinliği ve kimliği eşleşen dışarıda kalanlar. Her değişiklik `data/ozellik-kaynak/duzeltmeler.json`'a ve Excel'in **Düzeltmeler** sayfasına yazılır; ikinci çalıştırmada yeni değişiklik çıkmaz.
- Değerlerin kaynağı: NEON XI özellik listeleri (`data/ozellik-kaynak/partiler/*.csv`), `scripts/ozellik_partileri_birlestir.py` ile birleştirilip `scripts/build_draft_xi_havuz_neon.py` ile 14+4 özelliğe çevrildi. Ölçek dönüşümü `scripts/draft_xi_olcek.py`: mevki grubuna göre eşit yüzdelik eşleme, uçlar kırpılmaz (çapraz doğrulamada eski havuza fark 5,87 → 4,94); düzeltme betiği dönüşümü düzeltilmiş mevkilerle yeniden uygular. Bu dönüştürücü havuzu sıfırdan yazar; Excel'de elle yapılan düzeltmeler üzerine yazılmasın diye yeni özellik partisi eklendiğinde yeni oyuncular Excel'e eklenir, sonra Excel okunur.

## Oyuncu havuzu (ilk geçiş, 2026-11-21)

- `data/havuz.mjs`: aktif NEON XI havuzundan (502 oyuncu) üretildi. Kaynak kopyası `data/kaynak-havuz.json`, dönüştürücü `scripts/build_draft_xi_pool.mjs` (`--extract` canlı oyundan yeniden çeker).
- Eski 7 değer (hız, pas, şut, dribling, savunma, kafa, oyun zekâsı) + orta açma → v2'nin 14 özelliği formülle; kaleciler 4 değerden. Ayak, zayıf ayak ve boy **tahmini** (mevki ve kafa değerinden).
- İlk havuzun ham arşivi (`data/kaynak-havuz-v1.json`), onu yeniden üreten eski betikler ve formül ağırlıkları 2026-12-23'te depodan kaldırıldı; oyun ve araçlar kullanmıyordu.
- Bilinen eksik: canlı oyundaki Süper Lig güncellemesi açılışta hata verdiği için havuzda yalnızca 9 Süper Lig oyuncusu vardı; düzeltildi (2026-11-21), şimdi 35.
- Test: `scripts/test_draft_xi_pool.mjs` (her oyuncu motora uygun; rastgele kadrolarla maçlar hatasız).
