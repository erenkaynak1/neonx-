# Draft XI · Açık oyun deneyi

Bu dal maç ekranıyla aynı çizim kodunu ve veri havuzunu kullanır. Maç sonucunu,
turnuva kaydını, çevrim içi sürümü ve mevcut oyun akışını değiştirmez.

Depo kökünde `python3 -m http.server 4173 --bind 127.0.0.1` çalıştırılıp sunucunun gösterdiği adreste
`/draft-xi/engine/live/lab.html?seed=1` açılır. İki alan aynı kadrolar ve
başlangıçlarla ilerler. Seçimler iki sahayı da baştan başlatır. Mavi takım dengeli
oynar. Sahalar ilk gol, dışarı çıkış, tespit edilen ofsayt veya 30. saniyede durur.
Bu bir hücum kesiti. Saatler ilk duruşa kadar eşzamanlıdır.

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
yöneltilen ev sahibi pasları dengeli 38/156, kanat 134/199. Payda tüm denemelerin
toplam paslarıdır. Aynı ilk pasta yalnızca pas özellikleri 60'tan 95'e
değiştiğinde ortalama mutlak yön hatası 1.49° ve 0.29° olmuştur.
Bunlar parametre duyarlılığı kontrolleridir. Tek kadro, tek başlangıç ve
kısa kesitten genel futbol gerçekçiliği çıkarılamaz. Eski tam maç ortalamalarıyla
doğrudan karşılaştırılmamalıdır.

## Görüş ve ilk dokunuş

`lab.html?test=touch&seed=1` iki dengeli takımla aynı pası yarı hızda gösterir.
Yalnızca ev sahibinin sol iç oyuncusunun ilk kontrol puanı 40 ve 92 olarak
değiştirilir. Kaynak veri korunur. İlk temas 86. adımda, sonraki paslar
207. ve 126. adımda gerçekleşir. 60 Hz'de fark 1,35 saniyedir.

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
