# Draft XI · Açık oyun deneyi

## Draft XI ile deneme

Yerel draft sonrası maç önünde **Canlı Motor · Test** seçilir. Doğrudan takım seçimi için
`/draft-xi/mac.html?izle=canli&tohum=1` açılabilir. Deneme maçı 180 saniye ve 10.800 fizik adımı
sürer. Tabela süreyi 90 dakikaya ölçekler. Kadro, diziliş, taktik ve kimya maç ekranından gelir.
İzleme ve sonuca atlama aynı motoru kullanır. Klasik özetler, spiker modu, çevrim içi
sonuçlar ve turnuva eski motorla devam eder.

## Pres ve geçiş oyunu

Baskı yapan oyuncular topun olduğu kanada yaklaşır. Rakip yön değiştirirse boşalan
kanada dönmeleri zaman alır. Geride bekleyen bir takım topa uzak forvetlerini
ileride bırakabilir. Yoğun baskı yapan takımın ön hattı ise top geçince geri koşar.

Pasörün son gözlemi, pas kalitesi, görüşü ve ilk dokunuşu baskı altında hazırlık
süresini etkiler. Ara pasının hızı koşucunun yetişme süresine göre ayarlanır.
Yakın savunmacı varsa pas yavaşlatılmaz. Topu taşıyan oyuncu önündeki 10 metrede
rakiple varış süresini karşılaştırır. Açık ve merkezi şutlar daha sık tercih edilir.
Vuruş yüksekliğinde hata payı biraz azaltıldı. Golü topun fiziksel hareketi belirler.

## Taktik deneyi

`draft-xi/engine/live` içinde `node balance.mjs | node balance-report.mjs` çalıştırılır.
Sabit iki 4-3-3 kadrosu, 36 sıralı eşleşme ve 60 başlangıç değeri kullanılır.
Her iki kadro da her planı dener. Ev sahibi santrayı yapar. Her sürümde 2.160 maç
oynandı. Önceki sürüm `09f5c56`, yeni sürüm `24b2cae`.

| Ölçüm | Önce | Sonra |
|---|---:|---:|
| Toplam gol | 1.287 | 1.629 |
| Maç başına gol | 0,596 | 0,754 |
| Golsüz maç | 1.177 | 986 |
| Golsüz maç oranı | %54,5 | %45,6 |

Her hücrede satırdaki planın 120 maçtaki galibiyet/beraberlik/mağlubiyet sayıları
yer alır. Aynı planın kendisiyle maçları genel toplama dahildir.

| Plan | Dengeli | Tiki-taka | Kontra | Kanat | Pres | Otobüs |
|---|---:|---:|---:|---:|---:|---:|
| Dengeli | — | 27/68/25 | 33/65/22 | 27/78/15 | 25/56/39 | 30/58/32 |
| Tiki-taka | 25/68/27 | — | 33/60/27 | 25/58/37 | 22/65/33 | 23/66/31 |
| Kontra | 22/65/33 | 27/60/33 | — | 33/72/15 | 21/68/31 | 15/76/29 |
| Kanat | 15/78/27 | 37/58/25 | 15/72/33 | — | 25/57/38 | 16/72/32 |
| Pres | 39/56/25 | 33/65/22 | 31/68/21 | 38/57/25 | — | 34/53/33 |
| Otobüs | 32/58/30 | 31/66/23 | 29/76/15 | 32/72/16 | 33/53/34 | — |

İlk sürümde pres, kontraya karşı 52 maç kazandı ve 12 maç kaybetti. Yeni sürümde
31 galibiyet ve 21 mağlubiyet aldı. Altı planın her biri iki tarafta toplam 720 kez
yer aldı. Presin toplam galibiyet sayısı 211’den 209’a, beraberlik sayısı 429’dan
351’e düştü. Mağlubiyet sayısı 80’den 160’a çıktı. Bu iki kadroda pres hâlâ her
rakibe karşı daha çok kazandı. Otobüs ile arasındaki fark yalnızca bir maçtı.

## Yüksek prese karşı oyuncu özellikleri

`node press-report.mjs | node press-summary.mjs` ilk 32 başlangıç değerinde üç
deneyi de çalıştırır. Her iki tarafta da kontra takımının kaleci dışındaki oyuncularına
kimya hesaplandıktan sonra aynı puan verilir. Rakip yüksek pres oynar. Sadece pas
deneyinde 33–96 aralığı da ölçüldü. Bu tablo, her deneyde aynı takımın iki puanını
karşılaştırmak içindir. Şutlara kafa vuruşları dahildir.

| Değiştirilen özellik | Puan | Maç | G/B/M | Atılan gol | Yenilen gol | Şut |
|---|---:|---:|---:|---:|---:|---:|
| Hız | 65 | 64 | 5/32/27 | 12 | 41 | 133 |
| Hız | 90 | 64 | 12/37/15 | 26 | 32 | 158 |
| Kısa ve uzun pas | 65 | 192 | 37/97/58 | 57 | 85 | 452 |
| Kısa ve uzun pas | 90 | 192 | 44/97/51 | 71 | 86 | 480 |
| Hız ve pas | 65 | 64 | 9/22/33 | 14 | 46 | 126 |
| Hız ve pas | 90 | 64 | 16/33/15 | 29 | 27 | 180 |

Süre üç dakika, kadro sayısı ikidir. Aynı başlangıçlar farklı koşullarda tekrar
kullanıldığı için sonuçlar bütün kadrolara ve maç sürelerine genellenemez.

## Laboratuvar

Depo kökünde `python3 -m http.server 4173 --bind 127.0.0.1` çalıştırılıp sunucunun gösterdiği adreste
`/draft-xi/engine/live/lab.html?seed=1` açılır. İki alan aynı kadrolar ve
başlangıçlarla ilerler. Seçimler iki sahayı da baştan başlatır. Mavi takım dengeli
oynar. Ana deney üç dakika sürer. Skor ve süre her sahanın üstünde görünür.
Tek pozisyona odaklanan eski testler ilk gol, dışarı çıkış, ofsayt ya da
30. saniyede biter.

## Ölçme

- `node --test draft-xi/engine/live/*.test.mjs` fizik, tekrar ve karar kontrollerini çalıştırır.
- `node draft-xi/engine/live/baseline.mjs` eski motoru altı planla 192 tam maçta çalıştırır.

Eski 0.8.0 sürümünde 1–32 tohumları için sabit dengeli rakibe karşı
maç başına ev sahibi ortalamaları aşağıdadır.

|Plan|Pas|Pres kazanımı|Orta|Şut|
|---|---:|---:|---:|---:|
|Dengeli|447.56|19.91|4.59|5.56|
|Yüksek pres|421.69|48.31|5.69|11.63|
|Kanat|354.06|23.41|10.44|6.22|
|Tiki-taka|422.75|45.78|4.88|11.97|
|Kontra|420.06|1.69|3.44|8.81|
|Otobüs|494.41|19.59|2.75|5.63|

Eski motorda pass() isabet çekilişinden sonra bazı topları hedefe en yakın
rakibe aktarır. Yeni motorda şut veya pas bir hız vektörü üretir. Temas ve
sınır geçişi aynı zaman aralığında karşılaştırılır. Hareket ve top fiziği 60 Hz,
takım hedefleri 6 Hz. Kararlar vuruş hazırlığı sırasında kilitlenir, rakip topu
alırsa iptal edilir. Olay kaydı oyuncu, hedef, tahmini zaman farkı, baskı ve
vuruş sapmasını taşır. Arayüzün sonuç üzerinde etkisi yoktur.

Yeni kesitlerde 32 eşleşmiş deneme için 4-3-3'te bek ve kanat rollerine
yöneltilen ev sahibi pasları dengeli 73/162, kanat 123/159. Payda tüm denemelerin
toplam paslarıdır. Aynı ilk pasta yalnızca pas özellikleri 60'tan 95'e
değiştiğinde ortalama mutlak yön hatası 1.49° ve 0.29° olmuştur.
Bunlar parametre duyarlılığı kontrolleridir. Tek kadro, tek başlangıç ve
kısa kesitten genel futbol gerçekçiliği çıkarılamaz. Eski tam maç ortalamalarıyla
doğrudan karşılaştırılmamalıdır.

## Görüş ve ilk dokunuş

`lab.html?test=touch&seed=1` iki dengeli takımla aynı pası yarı hızda gösterir.
Yalnızca ev sahibinin sol iç oyuncusunun ilk kontrol puanı 40 ve 92 olarak
değiştirilir. Kaynak veri korunur. İlk temas 86. adımda, sonraki paslar
215. ve 126. adımda gerçekleşir. 60 Hz'de fark yaklaşık 1,48 saniyedir.

Her oyuncu saniyede 12 kez gözlem yapar. Görüş dışındaki oyuncunun son hızı
en fazla 0,55 saniye ileri taşınır. Görüş puanı tarama sıklığını, görüş
alanını ve bilginin ne zaman silineceğini etkiler. Pas, ilk temas, çalım yönü
ve bireysel markaj bu bilgilere dayanır. Ortak savunma hattı ve pres görevi
seçimi henüz gerçek saha durumunu kullanır. Ofsayt denetimi vuruş anındaki
gerçek konumları alır.

Top sürerken dokunuşlar arasında top sürtünmeyle yavaşlar. Kontrol kaybolunca
hazırlanan vuruş iptal edilir. 22 hız ve 9 açıda ilk kontrol 40, 65 ve 92
için topu açma sayıları sırasıyla 119, 88 ve 54 oldu. Bunlar yapay stres
denemeleridir. Gerçek maçlardaki hata oranlarını temsil etmez.

## Topsuz hareket ve kademe

`lab.html?test=overlap&seed=1` aynı sağ kanat pozisyonunda iki planı yarı hızda
gösterir. Sarı halka sağ beki, beyaz halka ön liberoyu takip eder. Başlangıç
konumları sabit, pas tercihleri ve hareketlerin sonuçları serbesttir.
Koşu hedefleri hareket önceliğine göre ayrılır. Destek açıları, bek bindirmesi,
ters bek ve ön libero dengesi, derinlik koşusu ve markajdan uzaklaşan ikinci
koşu birlikte değerlendirilir. Savunmada her gözlenen koşucu için en fazla
bir bireysel markaj atanır. Baskıya çıkan oyuncudan farklı bir oyuncu kaleye
giden koridoru kapatır. Bunlar hedeflerdir, görevin tamamlanacağı garanti edilmez.

`node draft-xi/engine/live/movement-report.mjs` dört planda 1–16 tohumlarını
çalıştırır. Ev sahibi topa sahipken ve top 45 metreyi geçtiğinde her 10 adımda
bir örnek alır. Kanat planında önceki sürüm (87af4d3) ve güncel sonuçlar aşağıda.

| Ölçüm | Önce | Sonra |
|---|---:|---:|
| İki topsuz saha oyuncusunun hedefi 5 m'den yakın |105/507|0/617|
| Pres sırasında kademe oyuncusu topun kale tarafında ve 11 m içinde |38/471|231/561|
| İki ayrı açıda yakın pas desteği |313/507|303/617|

Yakın destek iki oyuncunun topa 4–19 m mesafede olması ve iki yönün arasındaki
açının mutlak sinüsünün 0,6'yı aşmasıdır. Açık pas yolunu garanti etmez.
Bu ölçüm geriledi. Bindirme sırasında iç bağlantı üzerinde çalışılmalı.
Örnekler ardışık ve bağımlıdır. Sayılar gerçek maç veya gol oranı değildir.

`replay-check.mjs` içindeki `replayCheck()` iki ortamda karşılaştırılabilen
olay dizileri ve 10 adım aralıklı santimetre cinsinden konumlar üretir.
Node ve Chromium karşılaştırmasında altı plan ve sekiz tohumla 48 kesit,
6.806 örnek eşleşti. Farklı mobil cihazlar ve bit düzeyinde eşitlik kapsam dışıdır.

## Pas tercihi ve koşu alanı

`lab.html?test=space&seed=1` aynı kadro ve dengeli planla iki hücum açar.
Sarı halkalı stoperin başlangıç yeri değişir. Başlangıçta iki pas seçeneği
eşit uzaklıktadır. Lewis merkez açıkken Šulc'a, kapalıyken Baku'ya oynar.
Seçim ve gerçek top teması ayrı ayrı test edilir. Koşu yönü testi ayrıca
markajı sağdan sola taşıyarak santrforun seçtiği boşluğu kontrol eder.

`space.mjs` içindeki opportunity, topun ve oyuncuların varış sürelerini,
ilk dokunuş süresini, pas yolundaki müdahale riskini, kale açısını ve üç
muhtemel şut yolunu birleştirir. Oyuncular yalnızca algıladıkları rakipleri
kullanır. Tahminler vuruş kararı anında olayın space alanına yazılır.
Değerler gol olasılığı değildir. Havadan ortalar için uçuş süresi yerden
pas yaklaşımıyla kestirilir. İnce hesap yalnızca koşu ve pas adayları için yapılır. Savunma emniyeti ve aldatıcı koşular farklı
görevler olarak korunur.

## Saha kontrolü ve yön değiştirme

`lab.html?test=switch&seed=1` sağ tarafta baskı altındaki Lewis'in seçeneklerini
gösterir. İki pozisyon arasında sadece bir savunmacının başlangıcı değişir.
İlkinde Diomandé 40,3 m, ikincisinde Llorente 12,4 m mesafedeki pası kontrol eder.
Kısa pas sonrası top kaybı da maçın fiziksel akışından doğar.

`control-map.mjs` her karar anında pasörün gözlemleriyle 9 × 15 hücrede iki
takımın en erken erişim sürelerini karşılaştırır. Gözlemin yaşı belirsizliği
artırır. Görülen rakip yoksa alan avantajı nötrdür. Alıcının önünde ilerleme
alanı özellikle orta bölgede değer kazanır. Ters kanat seçeneğinde yakın baskı,
alıcı çevresindeki alan, topun yolda kesilme riski, oyuncunun görüş ve uzun
pas becerisi ile taktik dikkate alınır. Uzun pasın şiddeti yalnızca yavaş pasın
yolu ve alıcının kontrol süresi uygunsa azaltılır. Uzak kanat oyuncusu kendi
gözlemleriyle yakın hücreleri tarar. Pasörün bilgisine erişmez.

Yerel Node ölçümünde önceki sürümle (6069030) aynı 12 tohum, 1.500 adım veya
ilk duruş, bir ısınma turu ve sırayla altı ölçüm kullanıldı. Adım başına
medyan işlemci süresi 40,6 µs'den 44,2 µs'ye çıktı. Koşular değişkendir ve
pozisyonlar farklı gelişir. Telefon performansı doğrulanmadı.

## Kapsam

Sıradaki çalışmalar hava topu, kaleci uzanışı, sekme yönü, direk çarpışmaları,
ayrıntılı ofsayt, fauller ve yeniden başlamalar. Katsayılar, özellikle kanat
oyunundaki belirgin tercih farkı, kalibrasyon bekliyor. 90 dakika, mobil
yük, cihazlar arası eşitlik ve ağ uyumluluğu henüz doğrulanmadı.
Yayına alınmamalı.

Kaynak incelemesi için kullanılan depo sürümleri references.json içinde.
footballsim karar ve eylem ayrımı, footballSimulationEngine temas sırası,
FootballEngine erişim süresi testleri, open-football veri ayrımı ve openengine
olay tanımları incelendi. Haricî kod, paket veya çalışma zamanı bağımlılığı yok.

## Verkaç ve üçüncü adam

`lab.html?test=combo&seed=1` iki Tiki-taka hücumunda tek savunmacının yerini değiştirir.
Sarı halka ilk pası vereni gösterir. Sol sahada dönüş pasını 6, sağda ikinci pası
8 numaralı oyuncu (motor kimliği) kontrol eder. İlk konumlar sabit, kararlar serbesttir.

4–22 m arası uygun paslarda ilk oyuncu ileri boşluğu arar. Başka bir oyuncu
en erken 0,2 saniye sonra ayrı bir koridora koşabilir. İlk kontrol, gözlem yaşı,
koşunun ilerlemesi, pas yolu ve alıcının kontrol süresi ikinci kararı etkiler.
Pas olayı kararın türünü saklar. Başarı için hemen sonraki olayda hedefin
topu kontrol etmesi gerekir. Pres altında güvenli görünen geri pas da kesilebilir.

`node draft-xi/engine/live/combination-report.mjs` standart başlangıçta her plan
için 1–24 tohumlarıyla dengeli rakibe karşı ev sahibi deneme ve kontrol sayılarını verir.

|Plan|Pas|Verkaç deneme / kontrol|Üçüncü adam|Baskıda geri pas|
|---|---:|---:|---:|---:|
|Dengeli|116|8 / 4|0 / 0|12 / 6|
|Tiki-taka|127|2 / 2|2 / 1|5 / 5|
|Kanat|134|0 / 0|0 / 0|16 / 7|
|Kontra|108|0 / 0|1 / 1|9 / 2|

Özel sahne standart ölçüme dahil değildir. Özellikle kısa pas planında verkaç
sıklığı ve kanat planında baskıdan çıkış güvenilirliği hâlâ araştırılmalı.

## Baskıda kısa destek ve ceza sahası koşuları

Kısa pas planında yakın kanat, baskıdaki orta sahaya yaklaşabilir. Rakipler
önünü kapatıyorsa veya taşıyıcıyı iki kişi sıkıştırıyorsa bu tercih güçlenir.
Aynı hücum boyunca sabit kalan eşik, vuruş hatasından bağımsız bir rastgele
sayı dizisinden gelir. Pasör gördüğü yeni koşuyu görüş puanına bağlı aralıklarla
tekrar değerlendirir. Uygun pas çıkmazsa normal karar zamanı korunur.

Kanat hücumunda biri derine koştuğunda orta saha arkadan boş bir noktaya
girebilir. Savunmada kademeye giren oyuncu yakın zamanda gördüğü iç koşuya
markaj puanına göre kayar. Kaleye olan derinliğini korur.

`node draft-xi/engine/live/combination-report.mjs --extended` 25–96 tohumlarını
Tiki-taka ile çalıştırır. b2c079a sürümüne göre tamamlanan verkaç 2'den 4'e,
pas 390'dan 394'e, doğrudan kesilen pas 23'ten 28'e çıktı. Şut 26'dan 24'e
indi. Toplam adım 95.677 ve 91.551. Kesitler ilk duruşta bittiği ve aynı
kadrolar kullanıldığı için sayılar farklı maçlara genellenemez.

## Bire bir mücadele

`lab.html?test=duel&seed=1` aynı sağ kanat hücumunu üçte bir hızda oynatır.
Yalnızca top sürme puanı değişir. Sarı halka hücumcuyu, beyaz halka ilk
savunmacıyı gösterir. Vücut çalımı yön ve hız değişimiyle temsil edilir.
Ayrı bir omuz animasyonu yoktur.

Oyuncu yakın zamanda gördüğü rakibin iki yanındaki boşluğu değerlendirir.
Geri çekilen uzaktaki savunmacıya gereksiz çalım yapmaz. Savunmacı gözlediği
harekete, markaj yeteneğine ve müdahale talimatına göre yaklaşır. Başarısız
hamlede toparlanırken yavaşlar. Top kontrol altında kalırsa 84 adım sonunda
rakibin en az 1 m ilerisinde ve 1,5 m'den uzakta olma koşulları sınanır.
Aradaki top kaybı girişimi sonlandırır. Topu tutmak tek başına başarı sayılmaz.

`node draft-xi/engine/live/duel-report.mjs` her hücrede üç yatay konum, dört
mesafe ve 12 tohumla 144 başlangıç dener. Sayılar başarılı geçiş adedidir.
Faul nedeniyle kesilen girişimler başarılı geçiş sayılmaz.

|Top sürme|Müdahale 50|Müdahale 75|Müdahale 95|
|---|---:|---:|---:|
|55|96|85|84|
|72|115|97|88|
|95|128|123|85|

Güçlü savunmacıya karşı son iki satır birbirine yakın. Tek bir sağ kanat
pozisyonunun sonuçları maç geneli başarı oranı olarak kullanılamaz.

## Şut ve kaleci

`lab.html?test=keeper&seed=1` ile iki sahada aynı vuruşu beşte bir hızda
izleyebilirsin. Bitiricilik 85, kaleci refleksi solda 45 ve sağda 95.
İlk vuruş 29. adımda yapılır. Kaleciler sırasıyla 44. ve 38. adımda
yöne tepki verir. Sağda çelinen top canlı kalır.

Hücumcu gözlemlediği savunmacılar ve kaleciye göre beş hedefi karşılaştırır.
Öne çıkan kaleciye karşı aşırtma seçebilir. Vuruş açısındaki hata, baskı,
koşu ve vücut yönüne bağlıdır. Mesafe ve hedef yüksekliği dikey çıkış hızını
belirler. Serbest topun kale çerçevesine, oyunculara ve çizgiye ulaşma
zamanları karşılaştırılır. Direk dönüşünde temas adımının kalan süresi
atılır. Kalecinin uzanışı, yatay yönde genişleyen bir temas alanıyla
temsil edilir. Görüşü kapanan kaleci beş adım geç tepki verir.

`node draft-xi/engine/live/finishing-report.mjs` üç yatay konum, üç derinlik
ve 16 tohumla her hücrede 144 karşı karşıya pozisyonu çalıştırır. Tablo
doğrudan gol sayısını gösterir. İlk temas direkse, devamında gol olsa bile
raporda direk olarak sayılır. Çelinen topların devamı da tabloya girmez.

|Bitiricilik|Refleks 45|Refleks 75|Refleks 95|
|---|---:|---:|---:|
|55|68|41|34|
|75|87|67|57|
|95|105|84|72|

Bu kontrollü pozisyonlar aynı kadroyla başlar. Gerçek maçların gol oranını
tahmin etmez. Tepki süreleri ve vuruş hata katsayıları deneysel değerlerdir.

## İkinci top

`lab.html?test=rebound&seed=1` aynı şutu iki sahada yarı hızda gösterir.
Sarı halka kanat oyuncusunu, beyaz halka stoperi izler. Sağ sahada stoper
3 metre daha geniş başlar. İlk denemede kaleci iki sahada da 52. adımda
topu çeler. Solda kanat oyuncusu 134. adımda topu alır ve hücum ikinci
şutla devam eder. Sağda stoper 97. adımda araya girer.

Kaleci topu çeldiğinde veya top direkten döndüğünde her takım bir koşucu
seçer. Motor topun hareketini aynı fizik hesabıyla en fazla üç saniye
ileriye taşır. Tahmin saha sınırında veya yeni bir direk temasında biter.
Oyuncunun hızı, yönü, ivmesi ve yeniden müdahale edebileceği an hesaba
katılır. Top 1,02 metreden yüksekteyken ayakla kontrol hedefi seçilmez.
Tahmin yalnızca koşu hedefini belirler. Topu kimin kazandığı fiziksel
temas sırasında belli olur.

## Ortalar ve kafa vuruşları

`lab.html?test=aerial&seed=19` iki sahada aynı ortayı yarı hızda gösterir.
İlk orta deney için önceden seçilir. Stoperin başlangıç konumu 5 metre
değişir. Sarı halka forveti, beyaz halka stoperi izler. Bu örnekte solda
forvet gol atar, sağda stoper uzaklaştırır. `seed=4` ile soldaki vuruşu
kaleci tutar.

Her takım düşen top için bir saha oyuncusu seçer. Ofsayt konumundakiler
aday listesinden çıkarılır. Kaleci müdahalesi ve çizgi geçişi de fiziksel
temas sırasına göre değerlendirilir. Oyuncu havadayken kalkış hızını
korur. Güç, omuz omuza temasta kimin ne kadar yer kaybettiğini etkiler.
Boy verisi olmadığı için oyuncuların ayakta kafa yüksekliği sabit
varsayılır. Sıçrama yüksekliği güç ve kafa becerisine bağlıdır.
Bu sürüm yalnızca orta olarak seçilen paslarda hava mücadelesi başlatır.

`node draft-xi/engine/live/aerial-report.mjs` iki kontrollü deneyi tekrarlar.

- Kanat oyuncusu ilk kararı kendisi verir. 96 farklı başlangıçta altı
  saniyelik kesitlerde 63 orta, 30 kafa şutu ve 11 kafayla uzaklaştırma görüldü.
- Daha gerideki aynı kanat başlangıcında 96 farklı tohumla ilk pası
  karşılayan oyuncu 50 kez kontrol etti, 46 kez topu ayağından açtı.
  Önceki sürümde 96 denemede de top açılmıştı. Yerden gelen uzun paslarda
  oyuncunun hazırlanabildiği süre, yüzünün topa dönük olması, ilk kontrol
  özelliği ve rakip baskısı sert pası yumuşatma kapasitesini belirler.

Bu sayılar tam maç istatistiği veya gerçek futbol için bir başarı hedefi değildir.

## Faul, kart ve duran top

`lab.html?test=foul&seed=5` aynı müdahaleyi dört metre arayla gösterir.
İlk sahada hakem serbest vuruş verir, ikinci sahada penaltı verir.
Faul anında oyun durur. Bekleyen pas, şut ve bire bir hareketleri iptal edilir.
Avantaj uygulanmaz. Top ve oyuncular yerlerini aldıktan sonra oyun devam eder.

Hakem kararı yaklaşma hızı, müdahale yönü, topa mesafe, müdahale becerisi
ve taktik talimatıyla değişir. Sertlik eşikleri deneyseldir. İkinci sarı
veya doğrudan kırmızı alan oyuncu saha, temas ve karar hesaplarından çıkar.
Kaleci ihraç edilirse en yakın saha oyuncusu kaleye geçer.

Yakın ve uygun açılı serbest vuruşlarda üç kişilik baraj kurulur. Diğer
serbest vuruşlar pasla başlar. Penaltıda bitiriciliği en yüksek saha
oyuncusu vuruşu yapar. Sonucu normal top ve kaleci fiziği belirler.
Hakem karşılaştırması tek pozisyonla sınırlıdır.

`node draft-xi/engine/live/referee-report.mjs` aynı riskli müdahaleyi
her talimat için 96 tohumda tekrarlar. Dikkatli oyunda 23, normalde 29,
sert oyunda 34 faul gözlendi. Bu ölçüm maç başına faul tahmini değildir.

## Kesintisiz oyun

`lab.html?test=restart&seed=5` aynı topun aynı çizgiden çıkışını gösterir.
Solda top savunmaya dokunduğu için korner, sağda hücumdan çıktığı için
aut verilir. Sağ sahada atak ilerledikten sonra taç da izlenebilir.
`start({home, away, continuous: true})` ile motor bu akışı kullanır.

- Taç, korner ve aut kararında son fiziksel temas esas alınır. Kalecinin
  çelmesi ve savunmadan seken toplar bu kaydı değiştirir. Direk değiştirmez.
- Kornerde dört oyuncu ceza sahasına koşar. Savunma eşleşir, kaleci
  konum alır ve orta hava topu hesabına girer.
- Taç için yakın pas seçenekleri oluşur. Autta rakipler ceza sahasından çıkar.
  Bu üç başlangıçta ilk pasın alıcısına doğrudan ofsayt verilmez.
- Ofsayt ve yeniden başlatan oyuncunun araya başka oyuncu girmeden ikinci
  dokunuşu endirekt vuruşla sonuçlanır. Gol sonrası golü yiyen takım başlar.

`node draft-xi/engine/live/continuous-report.mjs` kanat oyunuyla dengeli
rakibi 36 ayrı üç dakikalık kesitte karşılaştırır. Bu sürümde 31 gol,
31 santra, 121 taç, 38 aut, 7 korner ve 7 serbest vuruş gözlendi.
En uzun hazırlık yaklaşık 9 saniye sürdü. Deneyler aynı başlangıç hücumuyla
başladığından bu toplamlar tam maç sıklıklarını temsil etmez.

## Taktik ve oyuncu özellikleri

`lab.html?test=crossing&seed=122` aynı kanat hücumunda sadece orta puanını
değiştirir. Solda savunmacı topu uzaklaştırır. Sağda forvetin kafa vuruşunu
kaleci tutar. İki kanat oyuncusu da aynı anda aynı takım arkadaşına orta açar.

Taktik, pas ve koşu tercihlerini yönlendirir. Taktik adına göre kadro bonusu
verilmez. Mevcut havuzdan gelen özellikler şu hesaplara girer.

- Orta ve vizyon, görülen savunmacıdan uzağa bırakılacak topun hedefini
  etkiler. Orta puanı ayrıca falsoyu, vuruş hızını ve yükseklik hatasını
  değiştirir. Topla ilk temas veya sekme falsonun etkisini bitirir.
- Ara pası talimatında koşucunun hızı, pasörün görüşü ve son gözlemin yaşı
  pasın ne kadar öne atılacağını belirler.
- Markaj, rakibin yanal hareketine uyumu ve hava topuna tepki süresini
  etkiler. Güç, yakın temasta yer kaybını ve topu koruma becerisini değiştirir.
- İlk kontrol, yakın baskıda topun rakipten uzağa hangi açıyla ve hızla
  alınacağını etkiler.

`node draft-xi/engine/live/technique-benchmark.mjs` eşleştirilmiş denemeleri
çalıştırır. Tek bir grubu çalıştırmak için komutun sonuna örneğin
`kanat`, `tikitaka`, `cross`, `a_str` veya `d_mar` eklenebilir.

| Ölçüm | 60 | 75 | 90 |
|---|---:|---:|---:|
| Kanat oyununda ilk tercih orta olduğunda kafa şutu | 39/86 | 44/86 | 50/86 |
| Tiki-taka ile iki pasın peş peşe tamamlanması | 66/144 | 83/144 | 101/144 |
| Hedefi sabit ortada kafa şutu | 97/720 | 153/720 | 244/720 |
| Hücumcunun fizik gücüne göre topu kaptırması | 163/946 | 135/946 | 96/946 |
| Savunmacının markajına göre çalımla geçilmesi | 775/946 | 732/946 | 552/946 |

Kanat deneyinde 144 pozisyonda sadece orta puanı değişir. İlk aksiyonu
motor seçer ve altı saniye içinde ortanın ardından gelen ilk olay sayılır.
Tiki-taka deneyinde hücum takımının kısa pas ve ilk kontrol puanları birlikte
değişir. İlk dört olayın 4,5 saniyede pas, kontrol, pas ve kontrol olması aranır.
Sabit hedef deneyi ayrı bir ölçümdür. Beş stoper konumu, üç orta noktası ve
48 tohumla vuruş önceden seçilir. Bire bir deneyinde 960 başlangıçtan ilk
20 adımda çalım seçilenler değerlendirilir. Bu sayılar kontrollü pozisyonları
anlatır. Maç kazanma olasılığı veya oyunculara verilen sabit bonuslar değildir.

## Çizgiden geriye pas

Oyuncu son dokuz metrede dar açıdaysa, gerideki takım arkadaşının tahmini
buluşma noktasını kendi şut açısıyla karşılaştırır. Yerden pas için topun
geçeceği koridor ve alıcının ilk kontrolü için yeterli zaman gerekir.
Son görüş 0,6 saniyeden eskiyse bu seçeneğe ek değer verilmez. Oyuncunun
görüşü ve kısa pas becerisi tercihi etkiler. Pas yine fizik motorunda oynanır.
Kanat planında yerden pas yolu kapanırsa havadan orta seçeneği korunur.

`node --test space.test.mjs` iki kanadı, iki hücum yönünü ve aynı 11'e 11
pozisyonda tek bir savunmacının yer değiştirmesini sınar.
`node decision-report.mjs 6` altı başlangıç değeriyle 216 maç oynatır.
Duran top dışındaki paslarda ilk sonraki olay hedef oyuncunun kontrolüyse
`directReceives`, ardından aynı oyuncu üç saniye içinde araya başka olay
girmeden şut çekerse `directShots` sayılır. Hedef oyuncunun doğrudan kafa
vuruşu ayrı sayılır. Seken toplar veya ikinci aksiyonlar bu sayılara girmez.

405d486 tabanındaki aynı iki kadro ve aynı 2.160 eşleşmede toplam gol
1.629'dan 1.631'e, golsüz maç sayısı 986'dan 983'e, kafa vuruşları hariç
şut sayısı 9.577'den 9.557'ye geldi. İlk altı başlangıç değerinde 9 geriye
çıkarma, 4 doğrudan kontrol ve bunlardan 3 şut görüldü. Bu küçük örneklem
gol veriminde genel bir artış göstermez.

## Pres sonrası ikinci koşu

Topun gerisinde yakın zamanda görülmüş bir rakip ve ileride boşluk varsa
ikinci hücumcu ayrı bir koridor arar. Rakipten önce yetişemiyorsa o koşuyu
başlatmaz. Kaleci çizgiye yakınken merkezdeki hücumcu, dört metre ilerideki
noktaya güvenle ulaşabiliyorsa şuttan önce topu sürmeyi de değerlendirir.

669d272 ile karşılaştırmada ilk 16 tohum ve 36 sıralı eşleşmede (576 maç)
gol sayısı 421'den 431'e, kafa hariç şutlar 2.482'den 2.576'ya çıktı.
Golsüz maçlar 265'ten 262'ye düştü. Kanat planı farklı planlara karşı
33 galibiyet ve 36 yenilgiden 27 galibiyet ve 41 yenilgiye geriledi.
Bu iki sabit kadroyla genel taktik dengesi hakkında kesin sonuç çıkarılamaz.

## Kanat koşuları ve merkez güvenliği

Kanat planında ikinci koşucu iç koridora ulaşamıyorsa kendi tarafında
çizgiye yakın iki seçenek arar. İki koşucu ve kaleci dışında topun en az
üç metre gerisinde merkezde üç oyuncu yoksa bu ek koşuyu başlatmaz.

`node width-report.mjs` ilk 16 başlangıç değerinde en az bir kanat takımı
olan 176 maçı oynatır. Her kanat takımı için bir satır üretir. Sütunlar
sırasıyla başlangıç değeri, iki plan, takım tarafı, iki skor, örnek sayısı,
genişte topsuz kanat bulunan örnekler, içe koşu hedefli örnekler, açık oyun
ortaları ve kafa dahil şutlardır. Örnekleme saniyede beş kez, takım topa
sahipken hücum derinliği 34–76 metre arasındayken yapılır.

dd17a2b ile aynı kadro ve başlangıç değerlerinde, kanadın farklı planlara
karşı oynadığı 160 maçta atılan goller 40'tan 48'e, yenilen goller 59'dan
66'ya çıktı. 27 galibiyet, 92 beraberlik, 41 yenilgi yerine 30 galibiyet,
88 beraberlik ve 42 yenilgi görüldü. Aynı örneklem geliştirme sırasında
kullanıldığı için bu sonuçlar bağımsız bir denge testi sayılmaz.

## Savunma arkasına pas ve kademe

Topa giden oyuncunun arkasındaki savunmacı, yerden gelen hızlı pas kendi
hizasına ulaşacaksa son 0,45 saniyede gördüğü koşuyu değerlendirir. Markajı
45 ve 95 olan oyuncuların tepki eşikleri sırasıyla 20 ve 9 fizik adımıdır.
Takımın hareket kararı 10 adımda bir güncellenir. Müdahale ve ilk kontrol
topla fiziksel temasa bağlıdır. Pasın hedef oyuncusu savunmacıya bildirilmez.

`node cover-report.mjs` ilk altı başlangıç değeri ve 36 taktik eşleşmesi
için başlangıç değeri, iki taktik, iki skor, açık oyundaki ara pasları,
hemen sonraki olayda kontrol edilerek kesilenler ve hedefe ulaşanları yazar.
8d91272 ile aynı 216 maçta ara pası 1.137'den 1.123'e, doğrudan kesilen
paslar 145'ten 148'e, hedefte kontrol 611'den 577'ye geldi. Goller 145'ten
140'a geriledi. Aynı pozisyonu tekrarlayan hız testi
`movement.test.mjs` dosyasındadır. Bu karşılaştırma iki sabit kadroyla sınırlıdır.

## İkili mücadelede seken top

Topa müdahale başarılı olduğunda savunmacının ilk kontrolü, müdahale becerisi,
topa uzanma mesafesi ve göreli hız topu tutup tutamayacağını belirler. Sekme
durumunda top temastan sonra serbestçe yuvarlanır. İki oyuncunun toparlanma
süreleri ayrı hesaplanır. Top kazanma istatistiği ilk temasta artırılmaz.

`node challenge-report.mjs` aynı temas konumunda dört top hızı ve 100 tohum
kullanır. Her karşılaştırmada tek bir özellik 55 veya 90 yapılır. İlk kontrol
deneyinde her iki grupta 196 başarılı temas görülür. Topun doğrudan kontrol
edildiği durumların sayısı 98'den 147'ye çıkar. Bu oranlar yalnızca bu deneyin
başlangıç koşulları için geçerlidir.

`node cover-report.mjs` son iki sütunda doğrudan kazanılan ve seken müdahaleleri
verir. 216 maçta 862 doğrudan kazanım ve 159 sekme görüldü. 8b461e2 ile aynı
maçlarda toplam gol 140'tan 153'e çıktı. Golsüz maç sayısı 106'da kaldı.

## Mesafeye göre teknik ve şut seçimi

15–21 metrede bitiricilikten uzak şuta, 19–27 metrede kısa pastan uzun pasa
kademeli geçilir. Ortalar kendi becerisini kullanır. Uzaktan şut çeken oyuncu
kaleciyi önde görmüşse baskı, görüşün güncelliği ve vuruş becerisine göre
topu yükseltip hızını azaltabilir. Golü topun uçuşu, kale ve kaleci belirler.

`node skill-report.mjs` yedi beceriyi 55 ve 90 puanda, her biri için 96 eş
koşulda karşılaştırır. Görüş deneyinde oyuncunun bakış açısı değişir.
Diğer deneylerde vuruş önceden seçilir ve uygulama ölçülür. Serbest pas
deneyinde her iki seviyede de 96 pas hedefine ulaştı. Ortalama mutlak açı
hatası 1,67 dereceden 0,46 dereceye düştü. Kafa vuruşu
sayacı ortanın hemen ardından hedef oyuncunun yaptığı kafa vuruşlarını sayar.

6c1758a ile aynı iki kadro, 36 taktik eşleşmesi ve altı başlangıç değerinde
toplam gol 153'ten 163'e çıktı. Golsüz maç sayısı 106'dan 98'e indi. Bu
örneklem tüm kadrolardaki gol dağılımını temsil etmez.

## Baskıyı geçen pas ve savunma arkasına koşu

Pasör yakındaki bir oyuncunun baskısını ve pasın en az iki rakibi geride
bırakacağını gördüğünde alıcının kontrol süresine ve pas yoluna bakar.
Merkezde üç rakip toplanmışsa boş kanada açılmak da seçenekler arasındadır.
Öne çıkan savunmanın arkasına koşan oyuncu ofsayt çizgisine yaklaşırken
görüş, pas ve ilk kontrol becerileri hazırlık süresini kısaltabilir.
Ofsayt kararı yine vuruş anındaki konumlara göre verilir.

- `node cover-report.mjs` ilk kadro çiftiyle 216 maç oynatır.
- `node plan-report.mjs` 7–12 numaralı başlangıç değerlerinin her biri için
  farklı bir kadro çifti kurar. Her çift 36 sıralı taktik eşleşmesini oynar.
  Her satırda başlangıç değeri, iki plan, iki skor, kafa hariç şutlar ve
  simülasyon adımlarının sayısı bulunur.
- `node press-report.mjs 18 | node press-summary.mjs` kontra oynayan
  takımın kaleci dışındaki oyuncularının hızını, kısa ve uzun pasını veya
  ikisini birden 65 ve 90 yapar. Her ayar için 18 başlangıç değeri ve iki
  tarafla 36 maç oynanır. Bu deney normal kadro sonuçlarından ayrı tutulur.

43f4a35 ile aynı 432 eşleşmede yüksek pres farklı planlara karşı 40
galibiyet ve 21 yenilgiden 35 galibiyet ve 23 yenilgiye, kontra ise 21
galibiyet ve 36 yenilgiden 29 galibiyet ve 31 yenilgiye geçti. Doğrudan
eşleşmede kontra 24 maçın dördünü kazandı, sekizini kaybetti. Toplam gol
294'ten 285'e indi ve golsüz maçlar 214'ten 225'e çıktı. Bu denemelerde
takım ve başlangıç değerleri tekrar kullanıldı. Sonuçlar genel üstünlük
kanıtı sayılmaz. Gol üretimi ve yüksek pres dengesi hâlâ açık konulardır.
