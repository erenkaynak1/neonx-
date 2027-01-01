# Oyuncu verisi doğrulama motoru

Ana havuzu (`side-games/data/master/transfermarkt-players.json`, 75.460 oyuncu) ve ondan türeyen oyun havuzlarını denetler. Denetim derleme aşamasında yapılır; telefona ek iş yüklemez. Python standart kütüphanesi yeterlidir.

| Betik (`scripts/oyuncu_verisi/`) | İşi |
|---|---|
| `denetim.py` | 34 kural, alan ve oyuncu bazında açıklanabilir güven puanı, şüpheli kayıt listesi, taban karşılaştırması |
| `kanit_topla.py` | Açık kaynaklardan bağımsız kanıt: Dünya Kupası kadroları (1930–2026) ve millî goller → `kanit-milli.json` |
| `duzelt.py` | Yalnız kanıtlı düzeltmeler: R1–R7 kuralları + elle yazılmış `veri-duzeltmeleri.json` |
| `karsilastir.py` | Yeni havuz ↔ eski havuz; sınır aşılırsa güncellemeyi durdurur, `veri-gunlugu.json`'a yazar |
| `geri_al.py` | Önceki veri sürümünü çalışma ağacına getirir ve denetler |
| `ad.py` | Ad sadeleştirme ve benzerlik (Jaro-Winkler, sıra ve yazım farkı) |

```sh
python scripts/oyuncu_verisi/denetim.py --cikti artifacts/oyuncu-verisi   # rapor
python scripts/oyuncu_verisi/duzelt.py                                    # ne değişecek
python scripts/oyuncu_verisi/duzelt.py --yaz                              # uygula, sonra oyun havuzlarını yeniden üret
python scripts/oyuncu_verisi/geri_al.py                                   # sürümler
python scripts/test_oyuncu_verisi.py                                      # 34 test
```

## İlkeler

- **Tahmin yok.** Doğrusu kanıtlanan değer düzeltilir. Yanlış olduğu kesin ama doğrusu bilinmeyen değer boşaltılır; oyunlar boş değeri sormaz. Kalan çelişki yalnız raporlanır.
- **Şüpheli eşleşme birleştirilmez.** Aynı adlı iki aday varsa kanıt hiçbirine bağlanmaz. Olası mükerrer kayıtlar K4 kuralıyla listelenir.
- **Kanıt izlenir.** Her düzeltmenin gerekçesi günlükte, her elle düzeltmenin eski değeri ve nedeni dosyada durur. Eski değer değişmişse satır uygulanmaz, uyarı verir.
- **Oyuncu puanlarına dokunulmaz.** Draft XI özellikleri bu motorun kapsamı dışındadır.

## Türler

| Tür | Anlamı |
|---|---|
| Doğrulanmış | En az iki bağımsız kaynak aynı değeri veriyor |
| Yüksek güvenli | Kaynak güçlü ve kural ihlali yok |
| Doğrulanamayan | Tek kaynak; karşılaştıracak ikinci kaynak yok |
| Şüpheli | Değer olağan dışı ama yanlış olduğu kanıtlanmadı |
| Çelişkili | İki kaynak ya da iki alan birbirini tutmuyor |
| Eksik | Değer yok |

Puan, kanıtların toplamından kural cezalarının düşülmesiyle bulunur. `oyuncu-guven.csv` her alan için puanın nedenini satır satır yazar.

## Kötü güncellemeyi durdurma

Haftalık iş akışı kayıt yapmadan önce iki kapıdan geçer:

1. `karsilastir.py --engelle`: havuzdan düşen oyuncu, tanınan oyuncularda değişen kimlik bilgisi, boşalan alan ve azalan toplam sınırları. Aynı ülkenin öbür yazımı (Turkey → Türkiye) değişiklik sayılmaz. Değişim incelenip doğru bulunursa iş akışı `degisimi_onayla` ile elle çalıştırılır.
2. `denetim.py --denetle --haftalik`: P0 kurallarından birinin sayısı `taban.json`'u aşarsa ya da bir P1 kuralı küçük payını (en az 10 kayıt, %5) geçerse durur. İyileşme `--taban-yaz` ile kilitlenir.

Dünya Kupası sınırı (%0,2) son altı veri sürümünün beş geçişinde ölçülerek seçildi: kadroların kaybolduğu üç geçişte tanınan 21, 30 ve 33 oyuncunun sayısı düşmüştü (%0,42–0,66), sağlam iki geçişte hiç düşmedi. Kapı bu üç geçişi durdurur.

Aynı denetim, veriye dokunan her PR'da `oyuncu-verisi.yml` ile çalışır. Orada pay yoktur: sınır, son yayımlanan verinin sayılarıdır (`taban.json` içinde `son`, haftalık iş yazar). Asıl taban değişmediği için haftalık artışlar birikmez.

Haftalık iş yaklaşık 40 dakika sürer. Bitince `main` ilerlemişse veri yeni değişikliklerin üstüne taşınır; aynı veri dosyasına dokunulmuşsa iş durur.

### Yayımlamadan denemek

```bash
gh workflow run update-transfermarkt-master-pool.yml --ref <dal> -f deneme=true
```

Bütün adımlar gerçek kaynaklarla çalışır, hiçbir şey kaydedilmez. Karşılaştırma adımı, tanınan oyunculardaki değişiklikleri tek tek günlüğe yazar (`--ayrinti`). Deneme, `main`'deki gerçek koşuyu durdurmaz.

### Kaynaklar anlaşmazsa

Doğum tarihi ve uyruk, kaydın doğru kişiye ait olduğunu gösteren alanlardır. Kaynaklar farklı yazdığında seçim sırası (`scripts/merge_wikidata_master.py`):

- **Doğum tarihi:** Transfermarkt'ın tarihi kalır. Reep, Transfermarkt bağlarını Wikidata'dan aldığı için "Wikidata ve Reep aynı" iki kaynak sayılmaz. Bağımsız hakem olan Dünya Kupası kadroları, kariyer katmanındaki anlaşmazlıklarda 28 kez Transfermarkt'ı, 4 kez Wikidata'yı doğruluyor. Yalnız Wikidata'da bulunan oyuncunun iki tarihi varsa sıra: kariyer sayılarının bağlı olduğu tarih, kadro kaydının doğruladığı, yayımlanmış olan, en erken olan.
- **Uyruk:** Transfermarkt'ta boşsa oynadığı Dünya Kupası kadrosunun ülkesi. İki ülkede oynamış oyuncuda yayımlanmış değer kalır. Wikidata'nın maç sayısı en son gelir: Izet Hajrović'te İsviçre için 1 maç yazıyor, Bosna için sayı yok.
- **Transfermarkt ülkesi ile Wikidata'nın millî takımı farklıysa:** Wikipedia bilgi kutusundaki en çok maç. Wikidata eski kalabiliyor: Valon Berisha'da Norveç 20, Kosova'da daha az maç yazıyor, bilgi kutusunda Kosova 52. Eşitlikte (Mahmoud Dahoud: Almanya 2, Suriye 2) Transfermarkt ülkesi kalır.
- **Millî takımı bilinmeyen oyuncu:** spor ülkesi, yoksa vatandaşlık. Birden çoksa yayımlanmış olan kalır; dağılmış bir devlet, yanında bugünkü bir ülke varsa sayılmaz. Wikidata satırları sabit bir sırayla gelmediği için "ilk sıradaki" alınmaz.
- **Mevki (yalnız Wikidata'da bulunan oyuncu):** Wikidata hâlâ sayıyorsa yayımlanmış mevki kalır. Yoksa en çok adın toplandığı bölge, eşitlikte orta saha.
- **1 Ocak doğumlular:** çoğu kez "yalnız yılı biliniyor" demektir; aynı yılın tam tarihi biliniyorsa tamamlanır.

1 Ocak 2027'deki deneme koşusunu denetim bu yüzden durdurdu: 439 oyuncunun tarihi Wikidata'ya dönmüş, kariyer sayılarıyla bağı kopmuştu (Gvardiol 23 Ocak yerine 23 Haziran 2002). Hiçbir şey yayımlanmadı. Denetim artık kötüleşen kuralın altına oyuncuları adıyla yazar.

## 31 Aralık 2026 ilk denetimi

| Sorun | Önce | Sonra | Neden |
|---|---:|---:|---|
| Dünya Kupası sayısı eksik ya da boş | 689 | 1 | Wikidata servisi istek sınırında geçerli JSON biçiminde hata döndürüyor, kod bunu "kayıt yok" sayıyordu: 170 partinin yaklaşık 145'i kayboldu, 2022 kadroları gitti (Neymar 3, Di María 1, Vinícius 1 görünüyordu) |
| Dünya Kupası sayısı fazla | 8 | 0 | Teknik direktörlük ya da kadroda olunmayan kupa sayılmış (Deschamps, Scaloni, Zagallo) |
| Uyruk boş | 885 | 831 | Transfermarkt boş bırakıyor, birleştirme Wikidata'dakini kullanmıyordu: Futbol XOX "Burak Yılmaz – Türkiye" cevabını reddediyordu |
| Uyruk A millî takımla çelişiyor | 158 | 55 | Efsanelerde ilk yazılan vatandaşlık alınmış (Hernán Crespo İtalyan görünüyordu) |
| Kulüp listesinde yedek/üniversite takımı | 1.810 | 0 | Numaralı ve özel adlı ikinci takımlar tanınmıyordu (Zenit-2, Sevilla Atlético, Valencia Mestalla); 1.564 oyuncunun kulüp sayısı fazlaydı |
| Bozulmuş ad | 3 | 0 | Wikidata'da değiştirilmiş etiketler ("Neymar Mbappé" = Djalma Santos) |
| Hiç oynamadığı kulüp (Futbol XOX) | 10 bağ | 0 | Kaynak, maçı rakip kulübe yazmış (Greenwood – Arsenal, Gravenberch – PSV) |
| Millî gol yanlışlıkla 0 | 60 | 0 (boş) | Bilinmeyen gol sayısı 0 diye toplanıyordu (Chilavert) |
| Saha Fethi'nde eskimiş sayısal cevap | 1.045 / 5.978 | 0 / 6.085 | Soru bankası havuz yenilenince yeniden üretilmiyordu |
| "Hangi takımda oynamadı?" sorusunda iki doğru şık | 15 | 0 | Resmî maçı olmayan kulüp "oynadı" sayılıyordu |
| "Bütün turnuvalar" toplamı lig toplamından az (Higher or Lower kartı) | 205 | 0 (sorulmaz) | Ortak kariyer katmanında bazı oyuncuların maçları eksik (Samatta 131 gol; yalnız ligde 157) |

"Sonra" sütunu depodaki veriye uygulanan düzeltmelerdir. Boru hattındaki kök nedenler de giderildi (`build_world_cups.py`, `merge_wikidata_master.py`, `build_transfermarkt_master_pool.py`); kalan 831 boş uyruğun çoğunun bir sonraki haftalık yenilemede Wikidata'dan dolması beklenir. Bu beklenti yerelde ölçülemedi, çünkü ham kaynaklar yalnız iş akışında indiriliyor.

### Bir sonraki haftalık yenilemede düzelecekler

Bu üç neden boru hattında giderildi ama sonuç ancak ağ erişimi olan iş akışında görülür; yerelde yalnız birim testleri çalıştı.

- **Havuzda olmayan 32 efsane** (Figo, Seedorf, Matthäus, Nihat Kahveci, Solskjær, George Best…). Beklenen neden: Wikidata, bütün dillerde aynı yazılan adları "mul" etiketine taşıyıp İngilizce etiketi siliyor; sorgu yalnız İngilizceye bakıyor, adsız kaydı sessizce atlıyordu.
- **Wikidata bağı atılan yaklaşık 1.000 oyuncu** (Kaká, Pepe, Ibrahim Sangaré, Beiranvand). İki doğum tarihi yazılı olanlarda yalnız ilki okunuyordu; tek rakamlık fark bağın tamamını iptal ediyordu. Artık bütün tarihler okunur, fark yazım hatasına benziyorsa ve ad tutuyorsa bağ kalır.
- **Bölge takımı maçları** (Katalonya, Bask Bölgesi) A millî sayısına ekleniyordu: Xavi 145 görünüyor, doğrusu 133.

### Bilinen sınırlar

- Kulüp sayısı ile kulüp listesi 8.488 oyuncuda tutmuyor (tanınan ilk 5.000'de 1.646). Çoğunda Wikipedia sayısı doğru, Wikidata listesi eksik ya da altyapı kulübü içeriyor. Tek tek kanıt olmadan değiştirilmedi. Haaland (7) ve Sergio Ramos (5) gibi Wikipedia sayısına yedek takım karışmış oyuncular bir sonraki haftalık yenilemede yeni kuralla düzelir.
- 289 oyuncunun doğum günü Dünya Kupası kadro kaydından farklı. İki kaynağın da yanlış olduğu örnekler var; değiştirilmedi.
- İki olası mükerrer kayıt var (Kwang-hoon Shin, Sang-min Sim); birleştirme kararı elle verilmeli.

## Kaynaklar ve lisans

| Kaynak | Lisans | Kullanım |
|---|---|---|
| [martj42/international_results](https://github.com/martj42/international_results) | CC0 1.0 | Millî maç golleri |
| [openfootball/worldcup](https://github.com/openfootball/worldcup) | CC0 1.0 | Dünya Kupası kadroları 1930–2026 |
| [The Fjelstul World Cup Database](https://github.com/jfjelstul/worldcup), Joshua C. Fjelstul, Ph.D. | CC BY-SA 4.0 | Dünya Kupası kadroları 1930–2022 (projede zaten kullanılıyordu) |

`kanit-milli.json` bu kaynaklardan türetilmiştir ve CC BY-SA 4.0 ile paylaşılır; kaynak sürümleri dosyanın başındadır. Oyunlar bu dosyayı okumaz.
