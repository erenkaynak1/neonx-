# Draft XI motoru 0.10.0: denge ve gerçekçilik

Çevrim içi maçlar, turnuvalar, klasik özet ve spiker modu `draft-xi/engine/match.mjs` ile oynanır. Bu belge 0.8.0'dan 0.10.0'a neyin neden değiştiğini, ölçüm sonuçlarını ve bilinen sınırları anlatır. 0.9.0 geri alınmıştı (#320), numarası kullanılmadı. `draft-xi/engine/live` altındaki canlı deneme motoru bu değişikliğin dışındadır; yalnız hücum dizilişlerini aynı `formations.mjs` dosyasından okuduğu için onun 4-5-1'i de değişti.

Maç süresi, maç öncesi ekranlar, izleme tasarımı, oyuncu puanları ve ayarların adları değişmedi.

## Ne değişti

| Sorun (0.8.0) | Değişiklik |
|---|---|
| Otobüs planı her rakibe karşı en az başa baştı, ortalama 1,68 puan alıyordu | Merkezi kapatmanın karşılıksız kazancı kalktı, "Disiplinli"nin savunma payı azaldı |
| "Kapatılan alan: Merkez" her rakibe karşı maç başına +0,31 averaj getiriyordu | Kapatılan yer daha zor, açık kalan yer aynı ölçüde kolay |
| "Kontra"nın bir bedeli yoktu | "Yerleşik" ilk 4 aksiyonda topu daha güvenli tutar. Kontrada kaybedilen top rakibe de boş alan bırakır |
| Savunma bloğu 54 m genişti, kenar orta sahalı dizilişlerde orta boş kalıyordu | Blok yaklaşık 40 m. Gerçek maçlarda 34–37 m (SkillCorner/opendata) |
| 4-5-1 hücumda tek kişi kalıyor, maç başına 0,88 gol kaybediyordu | Top takımdayken kenar orta sahalar bir hat öne çıkar |
| İki yüksek hat karşılaşınca takım başına 17 ofsayt görülebiliyordu | Arkaya atılan top plan çarpanıyla ikinci kez büyütülmüyor, sürekli ofsayta düşen takım onu daha az deniyor |
| Presin "geri pas" tetiği, top el değiştirince rakibin eski pasörüne bakıyordu. Tetiklerin %41–44'ü bu yüzden yanlıştı | Yalnız takım arkadaşının geri pası tetikler |
| Kırmızı kartların üçte ikisi, sarılı oyuncunun pres faulünden geliyordu | Sarılı oyuncu preste de kendini tutar |
| Seçilen hücum yönünün bedeli yoktu | Rakip bunu bekler, o koridora pas biraz zorlaşır |
| Dar blok ceza sahasını kalabalıklaştırınca ortaların yalnız %16'sı bir takım arkadaşını buluyordu | Hava topu eşiği yeni kalabalığa göre ayarlandı, kafa vuruşu biraz zorlaştı |

Dar blokta pozisyon azaldığı için şut isteği, vuruş çıtaları ve korner payı yeniden ayarlandı. Ayar ekranındaki açıklamalar yeni sayılarla güncellendi.

## Ölçümler

Hepsi bilgisayarda oynatılan maçlardır, gerçek oyuncuların maçları değildir. Kadrolar oyunun havuzundan botun seçim mantığıyla kurulur.

### Genel tablo (rastgele kadro, rastgele taktik)

| Ölçü | 0.8.0 (12.000 maç) | 0.10.0 (50.000 maç) | Gerçek |
|---|---:|---:|---:|
| Gol / maç | 3,42 | 3,36 | 2,79 |
| Beraberlik | %20,0 | %20,4 | %25,0 |
| Farkı 4 ve üstü | %13,0 | %11,4 | %6,3 |
| Şut / takım | 12,1 | 12,4 | 12,3 |
| İsabetli şut / takım | 4,9 | 4,8 | 4,4 |
| Ofsayt / takım | 3,50 | 2,23 | 1,55 |
| Kırmızı kart / maç | 0,56 | 0,41 | 0,20 |
| Korner / takım | 3,9 | 4,65 | 4,9 |
| Orta / takım | 7,5 | 9,4 | 17,7 |
| Orta isabeti | %19,2 | %22,1 | %24 |
| Golde kafa vuruşunun payı | %15,7 | %18,3 | — |
| Pas isabeti | %76,0 | %75,7 | %83,7 |

İki takım da "Dengeli" planla oynayınca gol 3,05'ten 2,58'e iner (320 maç, hata payı ±0,17).

### Hazır planlar (11.520 maç, kadrolar yer değiştirerek)

Satırdaki planın sütundakine karşı averajı. Her hücrede hata payı yaklaşık ±0,2.

| 0.10.0 | dengeli | tikitaka | kontra | kanat | pres | otobüs | Ortalama puan (0.8.0) |
|---|---:|---:|---:|---:|---:|---:|---:|
| dengeli | — | −0,71 | +0,18 | −0,15 | −0,54 | −0,03 | 1,24 (1,16) |
| tikitaka | +0,84 | — | −0,02 | +0,47 | −0,60 | −0,61 | 1,39 (1,37) |
| kontra | −0,15 | −0,16 | — | −0,47 | +0,31 | −0,08 | 1,30 (1,40) |
| kanat | +0,06 | −0,30 | +0,19 | — | −0,48 | +0,55 | 1,39 (1,25) |
| pres | +0,88 | +0,26 | −0,28 | +0,48 | — | −0,38 | 1,48 (1,47) |
| otobüs | +0,13 | +0,41 | +0,03 | −0,36 | +0,63 | — | 1,45 (1,68) |

Artık her planı yenen en az bir plan var. Planlar bilerek eşitlenmedi: "Dengeli" hâlâ en zayıfı, çünkü hiçbir üstünlük seçmez.

### Karşı taktikler (50.000 maç)

İki ayarın tek başına etkilerinin dışında kalan kazanç.

| Seçim | Rakip | Ek averaj |
|---|---|---:|
| Kanatları kapat | Kanatlardan hücum | +0,35 |
| Merkezden hücum | Kanatları kapatan takım | +0,35 |
| Kanatlardan hücum | Merkezi kapatan takım | +0,31 |
| Merkezi kapat | Merkezden hücum | +0,31 |
| Kontra | Yüksek hat | +0,20 |
| Alçak hat | Kontra | +0,15 |

Tek ayarların en güçlüsü artık +0,12 ("Kontra"), en zayıfı −0,14 ("Hücum yönü: Dengeli"). 0.8.0'da uçlar +0,31 ve −0,19'du.

### Dizilişler

17 dizilişin averaj dağılımı (standart sapma) 0,46'dan 0,25'e indi. En iyiler 3-5-2 ve 4-1-2-1-2 (+0,44), en zayıf 4-5-1 (−0,36, önce −0,88).

### Kırmızı kart (5.000 senaryo; aynı maç bir kez on bir kişi, bir kez eksik oynanır)

| Kim atıldı | Eksik takımın golü | Rakibin golü | Kazanma oranı |
|---|---:|---:|---:|
| Hepsi | ×0,69 | ×1,32 | %38,3 → %28,5 |
| Stoper | ×0,70 | ×1,29 | %38,5 → %28,0 |
| Orta saha | ×0,70 | ×1,16 | %38,5 → %30,0 |
| Forvet, kanat | ×0,76 | ×0,96 | %35,5 → %31,7 |
| Kaleci | ×0,62 | ×2,43 | %38,4 → %19,6 |
| İki oyuncu | ×0,50 | ×1,55 | %41,2 → %24,4 |

### Güç farkı (6.000 maç; bütün özelliklere puan eklenir)

| Ek puan | +0 | +2 | +4 | +6 | +8 | +10 |
|---|---:|---:|---:|---:|---:|---:|
| Kazanma | %37,3 | %45,7 | %57,0 | %71,4 | %74,7 | %84,6 |

İyi kadro belirgin biçimde daha çok kazanır, zayıf kadronun da şansı kalır.

## Bilinen sınırlar

- Rastgele taktiklerde gol gerçeğin yaklaşık %20 üstünde.
- Gollerin %57'sini santrforlar atıyor. Maçların yaklaşık %14'ünde bir oyuncu üç gol atıyor, bu gerçekte çok daha seyrek. Dört ayrı deneme bu payı düşürmedi, alınmadı.
- Kırmızı kart hâlâ gerçeğin yaklaşık iki katı. Bunun bir nedeni rastgele taktiklerin üçte birinin "Sert" müdahale seçmesi.
- Orta sayısı ve pas isabeti gerçeğin altında.
- Gollerin %18'i son 10 dakikada (uzatma dahil).

## Sürüm uyumu

İki telefon aynı maçı kendi başına hesaplar. Bu yüzden 0.8.0 kullanan bir oyuncu 0.10.0 kullananla eşleşmez: bekleme sırası sürüme göre ayrılır, arkadaş odasında "Rakibin oyunu farklı bir sürümde" uyarısı çıkar. Web birkaç dakikada güncellenir. Mağazadaki uygulama oyun dosyalarını kendi içinde taşır, yeni uygulama sürümü çıkana kadar yalnız aynı sürümdekilerle eşleşir.

## Yeniden üretme

```
node scripts/test_draft_xi_gerceklik.mjs                          # sınır testi, 4.380 maç
node scripts/draft_xi_sim/kos.mjs genel --mac 5000 --tohum 101    # 50.000 maç = tohum 101…110
node scripts/draft_xi_sim/kos.mjs plan --mac 20
node scripts/draft_xi_sim/kos.mjs kirmizi --mac 5000
node scripts/draft_xi_sim/kos.mjs guc --mac 500
node scripts/test_draft_xi_motor_altin.mjs                        # sürüm artmadan sonuç değişemez
```

`scripts/test_draft_xi_gerceklik.mjs` motor, havuz ya da planlar değişince CI'da çalışır. 0.8.0'ı ofsayt, kırmızı kart ve otobüs planı yüzünden reddeder.

## Gerçek değerlerin kaynağı

- [datasets/football-datasets](https://github.com/datasets/football-datasets) (16e062d, lig verisi PDDL): beş büyük lig, 2016-17 ile 2025-26 arası, 17.937 maç. Gol, şut, kart, korner, beraberlik, fark.
- [SkillCorner/opendata](https://github.com/SkillCorner/opendata) (4340d27, MIT): Avustralya ligi, 20 maç. Ofsayt, pas isabeti, blok genişliği.
- [ZOXEXIVO/open-football](https://github.com/ZOXEXIVO/open-football) (553796f, Apache-2.0) `calibration.md`: orta sayısı ve isabeti (1.140 Premier Lig maçı; dosya FotMob'u kaynak gösteriyor, ayrıca doğrulanmadı).

Bu depolardan kod ya da veri dosyası alınmadı, yalnız ölçümler kullanıldı.

## 0.10.1 — Kontranın son aksiyonu

Son aksiyonun sonucu hesaplandıktan sonra sayaç azalır. Top el değiştirirse yeni hücumun hakkı korunur. Duran toplarda önceki kontra sona erer. Çevrim içi sürüm kodu da 0.10.1 oldu.

Yukarıdaki geniş örneklem 0.10.0'a aittir. 0.10.1 için `node scripts/test_draft_xi_gerceklik.mjs` (tohum 7) ile 1.500 genel maçta 3,58 gol/maç ölçüldü. 2.880 plan maçında iki yöndeki kontra ve yüksek pres eşleşmeleri birleştirildiğinde kontra 73 galibiyet, 37 beraberlik ve 50 yenilgi aldı. Maç başına averajı +0,62 oldu. Bu sonuç tek bir test grubuna aittir.

## 0.10.2 — Baskı altında kısa pas

Kendi yarı sahasında kontra dışında en yakın rakip saha oyuncusu 2,5 m veya daha yakındaysa, pasörün vizyonu kısa pas tercihini etkiler. İlerideki oyuncunun rakibinden uzaklığı ve pas yolunun açıklığı değerlendirilir. Etki 15 m ilerleme ve 6,5 m boşlukta üst sınırına ulaşır. Pas isabet formülü ve taktik katsayıları değişmedi.

128 eşlenmiş maç senaryosunda (Dengeli ile yüksek pres veya tiki-taka, sekiz kadro profili, iki takımın pasları) bu koşullardaki kısa pasların 0.10.1'de 592/1427'si, 0.10.2'de 675/1481'i ileride ve en yakın rakip saha oyuncusundan en az 4 m uzaktaki hedefe yöneldi. Bunlar pas tercihleri, başarılı pas sayısı değil.
