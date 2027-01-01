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

### Karşı taktikleri ölçme

`node plan-report.mjs | node balance-report.mjs 7 12` altı farklı kadro çiftiyle
216 maç çalıştırır. Her eşleşme aynı kadrolar üzerinde planlar yer değiştirerek
tekrarlanır. Genel gol ve şut toplamlarına bütün maçlar girer. Galibiyet,
beraberlik, mağlubiyet ve averaj hesabında aynı taktiğin kendisiyle maçları
dışarıda kalır. `aheadOf` ve `behind` galibiyet sayısında önde ve geride olunan
rakip plan sayılarını gösterir. Bir galibiyetlik fark da sayıldığı için bu
sütunlar tek başına kalıcı üstünlük kanıtı değildir.

`node press-report.mjs 48 0 1 37 | node press-summary.mjs` 37–48 aralığında
aynı iki kadroyu iki yönde sınar. Kontra takımının kaleci dışındaki oyuncularında
hız, kısa ve uzun pas veya üçü birlikte 65 ve 90 değerlerinde karşılaştırılır.
Bu deney özelliklerin etkisini ayırır. Gerçek kadroların dağılımını temsil etmez.

### Pres sonrası çıkış

`node break-report.mjs 12` aynı kadrolarla her rakip için iki yönde 24 maç oynatır.
Kontranın kendi yarısından kullandığı açık oyun pasları ve ilk olayda hedefe
ulaşanlar sayılır. En az 8 metre ilerleyip en az üç saha oyuncusunu geride bırakan
başarılı paslar çıkış sayılır. Rakipler pas anında verenin en az bir metre önünde,
kontrolde alıcının bir metreden fazla gerisinde olmalıdır. Son çıkıştan sonraki
sekiz saniyede top rakibe geçmeden gelen ilk şut veya kafa vuruşu sayılır.
Üst üste çıkışlar aynı şutu iki kez saymaz. Bu ölçüm tek başına rakibin fiilen
baskı uyguladığını göstermez.

### Baskı altında pas kalitesi

`node pass-pressure.mjs 1 48` iki sabit kadroda her iki yönü de dener.
Yüksek prese karşı kontra oynayan tarafın kaleci dışındaki oyuncularının
kısa ve uzun pasları birlikte 65 veya 90 yapılır. Diğer değerler korunur.
Her seviye için 96 maç oynanır. Baskısı 0,25 üzerindeki açık oyun paslarında
ortalar hariç ilk olay hedefin kontrollü kabulüyse pas başarılı sayılır.
`heavy` hedef oyuncunun topu kontrol edemediği ilk temasları sayar.
`meanErrorDeg` vuruşun planlanan yönden ortalama mutlak sapmasıdır.
Şut ve goller maçın tamamına aittir. Bu deney tek başına tüm kadrolara
genellenemez.

### Kırmızı kart ve eksik mevki

`node dismissal-report.mjs 1 12` aynı orta saha serbest vuruşunu iki yönde,
dengeli 4-3-3 ile tekrarlar. İlk 12 başlangıç değerinin her birinde farklı bir kadro çifti kullanılır.
Kontrol koşulunda kart yoktur. Beş senaryoda bir, iki senaryoda iki oyuncu
başlangıçta doğrudan kırmızı görür. Deney kart çıkma sıklığını ölçmez.
Sadece dokuz kişilik senaryolar için `node dismissal-report.mjs 1 12 LB+LCB DM+ST`
çalıştırılabilir. İki kart aynı başlangıç anında uygulanır. Bu test maç içinde
farklı zamanlarda kart görmenin etkisini ölçmez.

CSV sütunları sırasıyla başlangıç değeri, incelenen taraf, eksik mevki
(full, LCB, LB, DM, ST, GK, LB+LCB veya DM+ST), atılan ve yenilen gol, çekilen ve verilen
şut (kafa dahil), takım ve rakip top kontrolü, rakibin ceza sahası ve sol
savunma kanadındaki kontrolü, ilave kırmızı kart sayısıdır. Kontrol süreleri
saniyenin onda biri cinsindendir. Duran oyun ve sahipsiz top sayılmaz.
Sol kanat takımın kendi kalesinden itibaren ilk 35 metredeki sol 20 metredir.

### Yerden pasın peşinde hızlanma

Oyuncu uzaklaşan topa koşarken buluşma noktasında topun beklenen hızının
koşu doğrultusundaki bileşenini kullanır. Oyuncunun azami hızı ve ivmesi
mevcut hız özelliğinden hesaplanır. Top oyuncuya doğru geliyorsa, durmuşsa
veya havadaysa bu ek hız uygulanmaz.

`node sprint-report.mjs` iki yönde toplam 864 koşu dener. Satır anahtarı
sırasıyla santrfor hızı, stoper hızı ve stoperin kaleye doğru başlangıç
avantajıdır (metre). Her satırda 72 koşu bulunur. Pasın çıkış noktası,
şiddeti ve stoperin pas hattına uzaklığı değişir. İlk olay santrforun kontrollü
kabulü veya ilgili stoperin müdahalesi olduğunda ayrı sayılır. Yedi saniye
boyunca olay yoksa missed, diğer ilk olaylarda other yazılır. Süre yalnızca
başarılı kabullerin ortalamasıdır. Farklı sayıda başarılı kabul içeren
satırlarda doğrudan hız kıyası için kullanılmamalıdır.

### Fiziksel yük ve toparlanma

Her saha oyuncusu ve kaleci için efor maç başında sıfırlanır. Koşu hızının
kişisel azami hıza oranı, ivmelenme, frenleme ve yön değişikliği ölçülür.
Kısa süreli yük düşük tempoda ve duran toplarda azalır. Birikmiş efor maç
sonuna kadar korunur. Duran top yerleşimi yeni efor üretmez. Hava topunda
oyuncunun havada kaldığı sürede yük sabit kalır.

Yorgunluk katsayısının %55'i kısa süreli yükten, %45'i birikmiş efordan
gelir. Katsayı 1 olduğunda azami hız %6, ivmelenme %12 azalır. Topu
kontrol ettikten sonraki karar süresine en çok 3 fizik adımı (50 ms)
eklenir. Bunlar simülasyon için seçilen üst sınırlardır. Pas, şut ve
müdahale değerleri değişmez. Alan ve topa varış hesapları oyuncunun son
görüldüğü andaki yorgunluğunu kullanır.

`node fatigue-report.mjs 1 12` iki yönde dörder senaryo, toplam 96 maç
çalıştırır. Dengeli plan, yalnızca pres ayarı yükseltilmiş plan, santrforsuz
ve santrfor ile ön liberosuz dengeli plan karşılaştırılır. Aynı sekiz saha
pozisyonu izlenir. CSV alanları başlangıç değeri, taraf, senaryo, oyuncu
başına efor (yüksek yoğunluklu koşuya eşdeğer saniye), son üçte birlik
bölümün ortalama yorgunluk katsayısı ve ek kırmızı kart sayısıdır.

### Bire birde doğrudan yön değiştirme

Savunmacı açık koridorun tersine doğru hareket ediyorsa ve gözlem 0,15
saniyeden yeniyse hücumcu omuz aldatmasını atlayabilir. Topa sahip olma
ve müdahale kuralları değişmez. İkinci savunmacının kapattığı koridor
önceki gibi elenir.

`node cut-report.mjs` aynı savunmacı hareketinde iki seçimi karşılaştırır.
Yalnızca doğrudan yön değiştirmeye uygun bulunan pozisyonlar sayılır.
Her denemede bire bir başlatılır. Sonuçlar maç genelindeki çalım oranını
göstermez. Faul gibi bire bir sonucu kaydedilmeden biten durumlar other
sütununda yer alır.

### Ortayı karşılama

Hedef oyuncu topun mevcut hızından çıkardığı doğrusal tahmini kavis ve
sürtünme hesaba katılmış buluşma noktasıyla birleştirir. Pozisyon alma
arttıkça doğrusal tahminin ağırlığı azalır. Sapma en fazla 1,5 metredir.
Sıçrama kararı da oyuncunun tahminine dayanır.

`node cross-skill-report.mjs` her özellik ve değer için aynı 180 ortayı
dener. İlk temas kafa şutu veya savunma uzaklaştırması olduğunda ayrı sayılır.
Gol sütunu kafa şutundan hemen sonraki olayın gol olduğu denemeleri gösterir.
Serbest maçlarda orta tercihinin sıklığı bu deneyin dışındadır.

### Kanat savunmasında kademe

Rakip topa kanatta sahipken bir stoper aynı kenara çıkıp baskı veya
kademe görevini üstlendiğinde boşta kalan bir stoper merkeze yaklaşır.
Stoper henüz merkezdeyse savunma sırf görev atandığı için daralmaz.
Stoper ve ön libero son 0,4 saniyede gördükleri, kaleye doğru koşan
merkez oyuncusunu daha geniş bir alanda takip edebilir. Mevcut markaj
paylaşımı aynı koşucuya iki oyuncu atanmasını engeller. Top kanattan
çıktığında veya el değiştirdiğinde normal yerleşim kuralları uygulanır.

### Şut tercihi

Merkezde, kaleye boylamasına 17–23 metre uzaklıkta, düşük baskı altında
ve açık şut koridorunda fiziksel gücü en az 65 olan oyuncu sert vurabilir.
Aşırtma ve düşen şut koşulları önce değerlendirilir. Sert şut daha hızlı
gider ve yön hatası büyür. Yakın mesafeli plasede bitiricilik arttıkça
ve baskı azaldıkça yön hatası küçülür. Kaleciyle temas, direkler ve topun
uçuşu aynı fizik kurallarıyla hesaplanır.

`node finishing-report.mjs` üç bitiricilik ve üç refleks değeriyle aynı
144 pozisyonu tekrarlar. İlk şutun hemen sonraki olayı sayılır. Direkten
dönen veya seken topun devamı sonuçlara dahil edilmez.

### Kalecinin açı kapatması ve çeldiği toplar

Kaleci karşı karşıya kaldığında son gördüğü hücumcunun yatay hareketini
en fazla 0,25 saniye ileri taşır. Tahminin süresi bire bir becerisine ve
gözlemin yaşına bağlıdır. Şuttan sonraki reaksiyon süresini refleks ve
görüşün kapanması belirler.

Temasta topun kaleciye göre hızı ve uzanma mesafesi tutuşu belirler.
Topu tutamayan kaleci dengedeyse pozisyon alma becerisiyle topu dışa
yönlendirebilir. Tam uzandığında temas tarafı belirleyicidir. Çelen
kalecinin ardından top serbest kalır ve oyuncular ikinci topa koşar.

### Tek oyuncuyla yapılan baskıdan çıkış

Pasör, yakın baskı altında bir rakibi geride bırakacak ileri koşuyu
değerlendirirken pasın gideceği noktadan itibaren sekiz metrelik alanı
kontrol eder. Görülen bir savunmacı bu koridorun üç metre yakınına
girerse koşunun ek değeri kaybolur. Koşucunun sahadaki ileri hızı,
pasörün görüşü, pas becerisi ve pas yolunun güvenliği kararı etkiler.
Bu değerlendirme tüm taktiklerde çalışır. Pasın isabetini değiştirmez.

`node press-report.mjs 6 | node press-summary.mjs` ile aynı altı başlangıçta
iki tarafı da deneyerek kontraya çıkan takımın hızını ve pas becerilerini
ayrı ayrı ve birlikte 65 ve 90 seviyelerinde karşılaştırabilirsiniz.

### Son bölgede şut ve pas kararı

Kaleye 23 metreden yakın oyuncu kendi şut açısını ve gördüğü savunmacıları
hesaba katar. Daha dar açıya gidecek yerden pasın önceliği düşer.
Merkeze giden kısa ileri paslarda pasörün becerisi ve alıcının hareketi
ile ilk kontrolü, topun ne kadar hızlandırılabileceğini belirler.
Ara pasları ve ortalar kendi hesaplarını kullanır.

`node tempo-report.mjs` altı planın her birini dengeli rakibe karşı
iki yönde oynatır. Kaleye 20 metreden yakın topa sahip olan oyuncu
başına bir kayıt açılır. Aynı oyuncu topu sürdüğü sürece tekrar sayılmaz.
Aynı hücumdaki farklı alıcılar ayrı sayılır. Şut veya pas dışında biten
kayıtlar (maç sonu dahil) interrupted alanına girer. Toplam gol tüm
maçı kapsar. 216 maçlık kıyas için başlangıç değerleri 7–12 kullanılır.

### Şut mesafesi ve kalecinin uzanma sınırı

Kalecinin ilk itişini refleksi ve ters yöne hareketi etkiler. Yüksek
toplarda yana erişim azalır. Kaleci yana atılıp başlangıç noktasından
uzaklaştıkça ulaşabileceği yükseklik de düşer. Serbest bir merkez
koridorunda kaleye boylamasına 17–26 metre mesafedeki oyuncu sert
vurabilir. Gücü ve şut becerisi vuruş yüksekliğini belirler.

`node shot-audit.mjs 7 > matches.csv 2> shots.csv` tek başlangıç için
36 maçı çalıştırır. Komut başarıyla tamamlanınca
`node shot-summary.mjs < shots.csv` ile şutları mesafeye göre özetleyin.
Farklı başlangıçların şut dosyaları birleştirilebilir. Mesafe, vuruş
anında topla kale merkezi arasındaki yatay düzlem uzaklığıdır.
Her aralık alt sınırı içerir. Kafa vuruşları hariçtir ve yalnızca şuttan
sonraki ilk olay sayılır. Direkten dönüp gol olan top bu raporda direk
olarak görünür. Kalecinin dokunduğu toplar arasında dışarı gidecek
şutlar da olabilir. Maç skoru karşılaştırması için matches.csv dosyasını
`node balance-report.mjs 7 7` komutunun standart girdisine verin.

### Ceza sahasına yaklaşırken ara pası

İlk hedef riskliyse pasör, son 0,4 saniyede gördüğü koşucu için normal,
yarım ve beşte bir ek koşu mesafesini sırayla dener. Pasın yolunu,
alıcının kontrol süresini ve kaleci dahil görülen rakiplerin varışını
yeniden hesaplar. Daha kısa hedef yalnızca risk azalıyorsa ve hem pas
yolu hem kontrol için zaman varsa kullanılır. Ofsayt vuruş anında
ayrıca değerlendirilir.

`node box-report.mjs 7 > matches.csv 2> box.csv` altı taktiğin 36
eşleşmesini çalıştırır. İkinci dosyada başlangıç değeri ve iki taktikten
sonra sırasıyla ceza sahasında kontrollü hücum sayısı, kaleciyle karşı
karşıya kalınan hücum sayısı, ara pası sayısı ve hemen sonraki olayda
hedef oyuncunun aldığı ara paslarının sayısı yer alır. Ara pasları
sahanın tamamında sayılır. Ceza sahası içinde art arda paslar tek
hücum sayılır. Karşı karşıya kalma ölçütü, kalecinin önde olduğu,
merkeze 12 metreden yakın bir hücumcunun 5 metrelik sağ ve sol
koridorunda önünde veya en fazla 1 metre gerisinde başka savunmacı
bulunmadığı durumları sayan bir yaklaşımdır.

### Kaleciyle karşı karşıya kararları

Hücumcu, kalecinin son gördüğü yanal hareketine göre ters köşeyi
değerlendirir. Baskı ve şut becerisi bu tercihi etkiler. Aşırtma için
kalecinin şut yolunda, önde ve hızla geriye koşmuyor olması gerekir.
Hızla öne çıkan kaleciye karşı top süren oyuncu, yanında boşluk
bulduğunda çalımı deneyebilir. Sonucu normal ikili mücadele belirler.
Kaleci top sahibine yaklaşınca ters tarafta boşta kalan takım arkadaşına
kısa pas da değerlendirilir. Bu pas maç olaylarında square olarak
kaydedilir. Kaleci ve savunmacılar pası kesebilir.

### İlk santra ve oyun süresi

Draft XI maçında top ilk karede merkezde, oyuncular santra yerlerinde
başlar. Vuruş için normal 1,25 saniyelik hazırlık korunur. Gol sonrası
santrada oyuncular sahadaki konumlarından yürüyerek veya koşarak döner.

`node clock-report.mjs 7 > matches.csv 2> clock.jsonl` bir başlangıç
değerinde tüm taktik eşleşmelerini oynatır. Başarılı çalıştırmaların
zaman kayıtlarını birleştirip `node clock-summary.mjs < clock.jsonl`
ile okuyabilirsiniz. Sütunlar sırasıyla durum, maç başına saniye,
toplam yeniden başlama sayısı ve en uzun bekleyişin saniye değeridir.
Maç sonunda yarım kalan bekleyişin yalnızca oynanan kısmı sayılır.
İlk santra dahil yeniden başlama süreleri duran süreye girer.
Kalecinin topu tuttuğu (held), topun oyuncuda olduğu (controlled)
ve havada veya serbest olduğu (free) süreler oyunda geçen süredir.

### Hedefini geçen yerden paslar

Açık oyunda pasın üzerinden en az 0,6 saniye geçtiyse ve top hedef
oyuncudan iki metreden fazla uzaklaşıyorsa takım arkadaşları yeniden
değerlendirilir. Topun tahmini yolunda en az çeyrek saniye daha erken
yetişebilen, ofsaytta olmayan bir saha oyuncusu takibi devralabilir.
Pasın ilk hedefi kayıt için korunur. Topa sahip olmak için fiziksel
temas ve kontrol gerekir.

`node flight-report.mjs 7 > matches.csv 2> flight.jsonl` bir başlangıç
değerinde 36 maç çalıştırır. Başarılı çalıştırmaların zaman kayıtlarını
birleştirip `node flight-summary.mjs < flight.jsonl` ile okuyabilirsiniz.
Paslar önce duran top, sonra orta, sonra ara pası, son olarak diğer paslar
şeklinde ayrılır. Şutlar kafa vuruşlarını da kapsar. Kalan süre loose
satırında gösterilir. received aynı takımdan herhangi bir oyuncunun
kontrol ettiği topları, afterTwoSeconds ise her olayın ilk iki saniyesini
aşan bölümünün maç başına toplamını gösterir.

### Uzun pas kararları

Pasör 22 metreden uzun bir pasın kazandıracağı ek mesafeyi, pas yolu
kapanıyorsa veya alıcı geç kalıyorsa daha düşük değerlendirir. Güvenli
pasın ilerleme değeri korunur. En az 25 metre uzaktaki koşucu ilk
hedefe geç kalacaksa daha yakın buluşma noktaları da denenir.

`node long-report.mjs 7 > matches.csv 2> passes.jsonl` komutuyla 36 maç
çalıştırın. Başarılı çalışmaların kayıtlarını birleştirip
`node long-summary.mjs < passes.jsonl` ile özetleyin. Uzunluk, vuruşta
top ile hedef oyuncu arasındaki mesafedir. 25 metre ve üstü uzun sayılır.
Yalnızca açık oyunda değerlendirilen yerden paslar dahildir. İlk sonraki
olayda aynı takımın kontrolü received, dışarı çıkış out olarak sayılır.
late, karar anında alıcının tahmini varışının topunkinden 0,18 saniyeden
fazla geç olmasıdır. Gerçekleşen pas hatasıyla aynı ölçüm değildir.

### Kanattan iki direğe koşu

Top son 20 metrede kanattaki oyuncunun kontrolündeyken ve ofsayt
çizgisi yeterince gerideyken merkezdeki hücumcu ön direğe, ters taraftan
gelen ikinci oyuncu arka direğe koşar. İki uygun oyuncu yoksa mevcut
koşular sürer. Verkaç, üçüncü adam ve savunma dengesi görevleri korunur.

Koşucu son 0,45 saniyede gördüğü savunmacıların hareketine göre direk
çevresinde üç hedefi karşılaştırır. Pozisyon alma becerisi, boşluğa
verdiği ağırlığı belirler. Ön direk kapatıldığında daha dışa açılan koşu
markajcıyı merkezden uzaklaştırabilir. Savunmacının takip kararı ve
orta sahadan geriye çıkarılan pasa gelen oyuncunun hedefi ayrı hesaplanır.

### Hava topunda markaj ve vuruş yönü

Stoperin markajı hem ortayı okuma süresini hem de hücumcu topa
dokunduğunda uyguladığı baskıyı etkiler. Sıçramada aşağıda kalan stoper
yakından baskı yapabilir, ancak aynı yüksekliğe ulaşan rakip kadar
vuruşu bozamaz. Kafa vuruşu becerisi yüksek oyuncu yeterince serbestse
son 0,4 saniyede gördüğü kalecinin hareketine göre açık köşeyi seçebilir.
Vuruşun dikey hızı hesaplanırken havadaki yatay yavaşlama hesaba katılır.

`node header-report.mjs` aynı orta için altı stoper konumunu ve 24
başlangıç değerini dört farklı kafa vuruşu ve markaj eşleşmesinde
tekrarlar. Her satırda 144 orta vardır. Yalnızca 9 numaralı oyuncu
kimliğine sahip hücumcunun ilk temasla yaptığı kafa vuruşu ve hemen
sonraki sonuç sayılır. saves hem tutulan hem çelinen topları içerir.
Bu deney, maç başına orta veya gol sıklığını ölçmez.

### Korner eşleşmeleri ve uzaklaştırılan top

Yakındaki üç oyuncu ceza sahasında ayrı hedeflere gider. Dördüncü
oyuncu kaleden 19 metre uzaklıkta ikinci topu bekler. Savunma önce
içerideki tehditlere markaj, kafa becerisi ve mesafeye göre eşleşir.
Orta kullanılırken hedef, oyuncuların o andaki boşluğuna, pozisyon
alma ve kafa becerilerine göre seçilir. Kafayla uzaklaştırma sonrası
iki takım topun düşeceği noktayı yeniden hesaplar.

`node corner-report.mjs` aynı yerleşimi iki kanatta 48 başlangıç
değeriyle tekrarlar. Savunmadaki saha oyuncularının markajı 60 ve 90
olarak ayrı ayrı sınanır. İlk temastan sonra en fazla altı saniye
içinde ilk top kontrolüne veya oyunun durmasına kadar izlenir.
recovered hücumun, defended savunmanın uzaklaştırma sonrası ilk
kontrolüdür. Top dışarı giderse veya süre dolarsa ikisi de sayılmaz.

### Doğrudan serbest vuruş ve penaltı

Baraj vuruştan sonra 0,6 saniye yerini korur. Temas yüksekliği
sıçrama boyunca değişir. Çarpan top geliş açısına göre seker ve iki
takım da ikinci topu takip eder. Uzaktan şut becerisi, barajın üzerinden
aşıp kaleye doğru alçalacak vuruşta hız ve yükseklik seçimini etkiler.

Penaltıda kaleci vuruş yönünden bağımsız bir rastgele sayı dizisiyle
köşe seçer. Refleks değeri itiş zamanını etkiler. Direk temasından sonra
ilk tahmin bırakılır. Kaleci için ayrı dizi kullanmak vuruşun kendi
rastgele değerlerini ve hakem kararlarını değiştirmez.

`node set-piece-report.mjs` iki yönde 48 başlangıçla her beceri
düzeyinde 96 serbest vuruş ve 96 penaltı dener. Seçilen oyuncunun sadece
ilgili vuruş becerisi 60 veya 90 yapılır. İlk olay sayılır. Sonraki
sekmeler, ikinci şutlar ve devam golleri hesaba katılmaz. Bu kontrollü
deney maç içi dönüşüm oranını tek başına göstermez.

### Duran toplarda dinlenme ve pres yükü

Duran top yerleşimi birikmiş eforu artırmaz. Oyuncu sabitken kısa
süreli yük saniyede 0,65 birim azalır. Hareket ettikçe bu toparlanma
doğrusal olarak yavaşlar ve kişisel azami hızın %75'ine ulaşıldığında
durur. Ayrı bir kondisyon puanı veya taktiğe bağlı güç çarpanı yoktur.

`node press-load-report.mjs 1 36 | node press-load-summary.mjs`
aynı iki kadroyla 144 maç oynatır. Kontra atak planına karşı dengeli
planın yalnızca pres ayarı değiştirilir. İki taraf da her ayarı dener.
İlk ve son 90 saniye ayrı ölçülür. speed ve accel, sahadaki kaleci dışı
oyuncuların saniyelik örneklerinden hesaplanan ortalama azami hız
ve ivmelenme kaybı yüzdeleridir. shots rakibin şut ve kafa vuruşu
toplamıdır. counters, topun el değiştirmesinden sonraki beş saniyede
çekilen rakip şutlarını sayar. Bu yaklaşık ölçü doğrudan serbest
vuruş ve penaltıları dışarıda bırakır. Her hızlı şutun organize bir
kontra atak olduğunu göstermez.

### Presi paylaşma ve geri koşu

Yorgunluk katsayısı 0,55'i aşan oyuncunun yerine en az 0,25 daha dinç
bir takım arkadaşı baskıya çıkabilir. Kabul edilen gecikme, yorgunluk
farkının dörtte biri kadar saniyedir. İç koridoru kapatan oyuncu
değişecekse devir yapılmaz. Stoperler bu amaçla öne çekilmez.
Yakın müdahaleler, devam eden çalımlar, kaleye son 22 metre ve
sahipsiz top yarışları bu kuralın dışındadır.

Rakip topu kontrol ettiğinde geride kalan oyuncunun dönüş temposu
markaj becerisine bağlı bir tepki süresinden sonra artar. Topa göre
konumu, savunma hedefi ve kalan enerjisi hızlanmayı sınırlar.
Taktik adından kaynaklanan ek bir hız değişikliği uygulanmaz.

### Kimya ve mevki uyumu (canlı test motoru)

Kadroda zaten bulunan ülke, kulüp, lig ve eski kulüp bağları her oyuncu
çifti için 0–1 arası bir tanışıklık oluşturur (sırasıyla 3, 3, 2, 2
puan). Eksik bilgi eşleşme sayılmaz. Kadro puanları aynen korunur;
kimya artık hız, güç, bitiricilik veya kaleci refleksini topluca artırmaz.

- Baskı altında, kısa süre önce görülmüş hareketli bir takım arkadaşına
  yerden pas hazırlama süresi en fazla 4 fizik adımı (67 ms) kısalır.
  Pasın yönü, kalitesi, rakibin erişimi ve ofsayt hesabı değişmez.
- Üçüncü adam koşusu tanışık bağlantıda en fazla 7 adım erken başlayabilir.
  Koşu hâlâ boşluk değerlendirmesine, savunma dengesine ve ofsayt çizgisine bağlıdır.
- İç koridoru kapatma ve pas desteği seçiminde yakın alternatifler arasında
  tanışıklık dikkate alınır; uzak oyuncu bir anda pozisyon kazanmaz.
- Veri setinde belirtilen tüm mevkiler doğal kabul edilir. Draft'ın zaten izin
  verdiği ek mevkilerde uyum 0,85, listelenmeyen mevkide 0,45'tir.
  Uyum pas hazırlığını, koşu zamanını ve rakip koşusunu takip etme
  kararlılığını etkiler; fiziksel/teknik puanları değiştirmez.

`node chemistry-report.mjs 1 12` iki sabit kadroyla, iki tarafta 12 başlangıç
değerinde dengeli taktiği prese karşı dener. Yalnızca incelenen kadronun
kimya bağları değiştirilir; gerçek oyuncu havuzuna yazılmaz. Doğal mevki,
taktik, özellikler ve başlangıç değeri aynı kalır.

| İncelenen takım | Maç | Gol | Yenen | Şut | Pas isabeti | Baskılı yerden pas isabeti |
|---|---:|---:|---:|---:|---:|---:|
| Bağ yok | 24 | 7 | 17 | 69 | %79,2 | %71,9 |
| Tam bağ | 24 | 11 | 16 | 70 | %77,4 | %69,4 |

Baskılı pas isabeti, pas sonrası ilk ilgili olayın hedefte gerçekleşen
kontrollü karşılama olmasıdır. Bu küçük örnekte gol sayısı artmış olsa da
pas oranı düşmüştür; kimyanın genel üstünlük garantisi veya daha iyi
pas isabeti sağladığı sonucuna varılamaz. Daha geniş kadro ve taktik
örnekleri gereklidir. Klasik motorun (çevrim içi, turnuva ve özet)
kimya çarpanı bu aşamada değişmedi; mevcut yüzdelik güç önizlemesi
klasik motora aittir.

### Bireysel temas ve vücut açısı

Baskılı ilk dokunuşta oyuncu, kendisine yakın ve son 0,35 saniyede
gördüğü rakiplerin hareketini 0,22 saniye ileri tahmin eder.
Normal kontrol noktası 1,35 metre içinde tehdit altındaysa, ilk
dokunuş becerisine bağlı açılarda alternatif dokunuş yönleri denenir.
Bir yön ancak topu sınırlar içinde tutup rakiple aradaki mesafeyi
artırıyorsa seçilir. Topun ağırlığı, geliş hızı ve yumuşatma kapasitesi
ayrı kalır. Kontrol sonucu veya top sahipliği önceden atanmaz.

Top kaparken savunmacının vücut yönü ile top arasındaki açı da
önemlidir. Top ayak dibindeyken ceza yoktur; uzanarak, ters dönmüş
halde yapılan müdahalenin avantajı azalır. Teknik top kapma puanı
bu kaybı sınırlar. Başarısız normal müdahaleden sonra yeniden
müdahale edebilme süresi top kapma ve markaj becerisine göre
26–48 fizik adımı aralığındadır; çalım animasyonundaki önceki
toparlanma hesabı değişmez.

`node body-contact-report.mjs` her hücrede aynı 240 başlangıç
değerini ve aynı yakın temas geometrisini kullanır. Topu alan
savunmacı sayıları:

| Top kapma | Topa dönük | Ters dönük | Eski motor (her iki açı) | Başarısız müdahale sonrası toparlanma |
|---:|---:|---:|---:|---:|
| 60 | 47 | 31 | 47 | 39 adım |
| 75 | 116 | 95 | 116 | 36 adım |
| 90 | 186 | 180 | 186 | 33 adım |

`node contact-report.mjs` iki yönde 96 eşleşmiş baskılı yerden
pas denemesi oynatır. Her puanda 192 top karşılama denemesi vardır.
İlk temasta kontrol ve sonraki 22 adıma (0,37 sn) kadar hâlâ
alıcıda bulunan top ayrı sayılır.

| İlk dokunuş | Kontrol | Ağır dokunuş | Hâlâ alıcıda |
|---:|---:|---:|---:|
| 55 | 84 | 108 | 70 |
| 75 | 138 | 54 | 118 |
| 95 | 192 | 0 | 151 |

Bu yaklaşma geometrisinde ilk dokunuş sayıları önceki motorla aynıdır;
yön seçiminin genel pas başarısını artırdığı kanıtlanmadı.
Ayrı açılı testler, teknik oyuncunun gözlemlediği açık yöne dokunmasını,
eski gözlemin bu tercihi değiştirmemesini ve saha sınırına uyumu doğrular.

`node technique-benchmark.mjs a_pac a_dri a_str d_mar d_tac`
her puanda 960 farklı başlangıç geometrisi kullanır. Aşağıdaki
farklar, ilk 20 adımda kendi seçtiği çalıma girişen oyuncuların
sonuçlarıdır. Yeni temas modelinde bu geometri sonuçları değişmedi;
normal, topa dönük mücadeleler gereksiz yere değiştirilmedi.

| Değişen tek özellik (60 → 90) | Başarılı çalım / girişim (60) | Başarılı çalım / girişim (90) |
|---|---:|---:|
| Hücumcu hız | 598/953 | 778/943 |
| Hücumcu çalım | 707/952 | 813/944 |
| Hücumcu güç | 703/946 | 760/946 |
| Savunmacı markaj | 775/946 | 552/946 |
| Savunmacı top kapma | 762/946 | 676/946 |

Bunlar maç galibiyet oranları değildir; yalnızca kontrol edilen
temas koşullarındaki farklılıkları ölçer. Yeni oyuncu alanı,
taktik güç çarpanı veya otomatik mücadele sonucu yoktur.

### 17 dizilişin yapısal davranışları

Saha koordinatları: takım kendi kalesinden rakip kaleye doğru olan derinliği
takıma göre saklar; yatay koordinatlar ise dünya koordinatlarıdır.
Deplasmanın hem hücum hem savunma başlangıç noktaları artık bir kez
aynalanır. Önceki sürümde sadece ilk yerleşim ve santra aynalanıyordu,
oyun devam ederken sağ ve sol koridorların değişmesine neden olabiliyordu.

- Çift ön liberolu sistemlerde bir oyuncu topun arkasında ve merkezde
  kalır; diğeri mevcut pas desteğini arayabilir.
- Üç stoper, geriden oyun kurarken merkezde derin bir oyuncu ve iki
  yan pas istasyonu oluşturur. Topun bulunduğu taraftaki dış stoper,
  kanat beki ileri yakalanırsa boşalan koridora yaklaşır. Merkez stoper
  koridoru tamamen terk etmez.
- Beş nominal savunmacılı sistem, uzak kanat bekini topun arkasında
  tutar. Yüksek preste bile kanat bekleri bütün baskı adımını ileri
  çıkmaz. Topa çok yakın pres ve kademe görevleri değişmez.
- Doğal kanat oyuncusu bulunmayan dar dizilişler, uygun mesafede ve
  boş bir koridorda bekini ileri destek için kullanır; diğer bek ve
  orta saha dengesi geride kalır. Uzak/kapalı kanada zorunlu koşu yoktur.
- İki santrforlu dizilişlerde, bir oyuncu savunma arkasına koşarken
  diğerinin geçerli bir geriye çekilme alanı varsa bağlantı istasyonu
  oluşturulur. Çift koşu, mevcut pas kombinasyonu ve ofsayt sınırı
  korunur. Top çizgiyi yakalamışsa zorla ikinci bir istasyon kurulmaz.
- Eksik takımlarda önceki boş mevki/kademe kuralları korunur. Bu ek
  organizasyonların tam kadro kuralı, eksik oyuncu için yapay telafi
  sağlamaz.

Hareket hedefleri, mevcut fizik, gözlem, pas risk değerlendirmesi,
oyuncu becerisi ve takım taktiklerinden geçer. Diziliş adı gol,
fiziksel güç veya galibiyet olasılığına çarpan eklemez.

`node formation-report.mjs 1 2` bütün dizilişleri eşit 75 puanlı yapay
test oyuncularıyla (canlı oyuncu verisi değiştirilmez) dengeli 4-3-3
rakibine karşı her iki uçta, iki başlangıç değeriyle oynatır.
Topun 40–85 m derinlik arasında olduğu hücumlarda, açık oyunun saniyelik
örneklerinden geniş hücum oyuncusu (merkezden 20 m uzakta ve topun
en fazla 8 m gerisinde), topun en az 8 m arkasında kalan oyuncu,
topun önündeki bekler ve rakip topa sahipken savunma beklerinin
ortalama kendi kale çizgisinden uzaklığı hesaplanır.

| Diziliş | Gol: atılan/yenen | Geniş hücumcu | Topun gerisinde | Topun önündeki bek | Savunmada bek derinliği (m) |
|---|---:|---:|---:|---:|---:|
| 4-4-2 | 1/2 | 2.45 | 3.95 | 0.30 | 27.59 |
| 4-3-3 | 3/3 | 2.45 | 4.04 | 0.26 | 25.72 |
| 4-2-3-1 | 6/1 | 1.69 | 5.14 | 0.14 | 28.61 |
| 4-1-4-1 | 3/0 | 0.87 | 5.07 | 0.01 | 23.38 |
| 4-4-1-1 | 1/4 | 1.53 | 4.81 | 0.16 | 28.66 |
| 4-3-2-1 | 3/2 | 0.51 | 6.17 | 0.20 | 25.08 |
| 4-1-2-1-2 | 2/0 | 0.87 | 4.83 | 0.16 | 26.71 |
| 4-2-2-2 | 3/1 | 1.03 | 4.91 | 0.27 | 31.87 |
| 4-3-1-2 | 4/2 | 0.92 | 5.39 | 0.20 | 28.02 |
| 4-5-1 | 0/1 | 1.43 | 6.04 | 0.02 | 25.00 |
| 3-5-2 | 1/2 | 0.93 | 5.43 | 0.49 | 25.36 |
| 3-4-3 | 1/1 | 2.27 | 4.76 | 0.39 | 28.21 |
| 3-4-2-1 | 2/1 | 0.82 | 5.65 | 0.46 | 30.04 |
| 3-4-1-2 | 3/2 | 0.73 | 5.65 | 0.43 | 25.40 |
| 5-3-2 | 0/1 | 0.69 | 5.79 | 0.08 | 26.25 |
| 5-4-1 | 1/2 | 0.88 | 5.80 | 0.01 | 22.26 |
| 5-2-3 | 1/3 | 1.43 | 5.52 | 0.10 | 26.56 |

68 maçta toplam 63 gol (0.93/maç). Her diziliş yalnızca dört maç
yaptı. Bu tablo yapı farklılıklarını gözlemlemek içindir; galibiyet
üstünlüğü veya tüm taktik eşleşmelerinin dengesi kanıtlanmış değildir.

### Geçişte çapraz çıkış

Arkadan takip edilen top taşıyıcının önü kapalıysa motor iki çapraz
rotayı değerlendirir. Hız ve top sürme becerileri ile rakiplerin yolun
ortasına ve sonuna varış süreleri kararı etkiler.

İki sabit 4-3-3 kadrosu, altı taktik ve 1–3 tohumlarıyla aynı 108 maçta
toplam gol 89'dan 85'e, kafa vuruşları hariç şut 474'ten 469'a indi.
Golsüz maç sayısı 44'ten 45'e çıktı. Kontra yüksek prese karşı iki
sürümde de 4 galibiyet, 1 beraberlik ve 1 yenilgi aldı. Her farklı
taktik çifti için altı maç genel üstünlük çıkarmaya yetmez.
