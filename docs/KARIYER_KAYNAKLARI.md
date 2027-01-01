# NEON XI oyuncu verisi denetimi

Bu araç iki CSV dosyasını yerel olarak okur. Ağ bağlantısı, ek paket ve servis hesabı gerekmez. Python 3.10 veya üzeri yeterlidir. Oyunun ana veri dosyasına yazmaz. Aynı girdiyle yeniden çalıştırıldığında aynı sonuçları üretir. Her denetim için ayrı bir çıktı dizini kullanın.

## Çalıştırma

Depo kökünde aşağıdaki komutu çalıştırın. İki CSV yolunu kendi dizininize göre düzenleyin.

```sh
python scripts/reconcile_career.py \
  --pool mega_futbolcu_havuzu_kariyer.csv \
  --evidence kaynak_sonuclari_A_B_C_D.csv \
  --game side-games/career-twin/data/players.slim.json \
  --verified side-games/data/master/verified-players.json \
  --out artifacts/kariyer-denetimi
python scripts/test_reconcile_career.py
```

Bağımsız pakette scripts dizini yerine betiklerin bulunduğu dizini kullanın. Oyun dosyaları yoksa son iki veri seçeneğini atlayabilirsiniz. Bu durumda oyun kimliği, oyun doğum tarihi ve doğrulanmış millî takım kayıtlarıyla karşılaştırma yapılmaz.

## Girdi kuralları

UTF-8 ve virgül ayırıcı kullanılır. Ana tabloda Kaynak_ID (TM_ önekli olabilir), Oyuncu_Adi, Guncelleme_Tarihi, Kaynak, Dogum_Tarihi, Lig_veya_Donem ve Eski_A_Takimlar bulunur. Lig_veya_Donem değeri Kariyer Toplamı olmalıdır. Ham tabloda Oyuncu_ID, Oyuncu_Adi, Kaynak_Kodu, Guven_Sirasi, Kapsam_Notu ve Kaynak_Tarihi bulunur. Her iki tabloda Mac, Gol, Asist, Sari_Kart, Kirmizi_Kart, Sezon_Sayisi, Milli_Mac, Milli_Gol, Boy_cm ve Kilo_kg alanları gereklidir. Bilinmeyen değer boş kalır. Sıfır gerçek bir ölçümdür.

Oyuncu başına tek ana kayıt ve her kaynak için en fazla bir gözlem kabul edilir. Aynı ada sahip oyuncular kimlik numarasıyla ayrılır. Ham dosyadaki kaynak tanımlarının değişmesi durumunda SCOPE ve ALLOWED eşlemelerini inceleyin. Tanımı değişen kaynağı eski kapsamla işlememek için araç hatayla durur. Tarihler YYYY-MM-DD veya YYYYMMDDhhmmss biçiminde okunur.

## Karar ve kapsam

1. A bütün kulüp turnuvalarını kapsar. B eski sezonları eksik içerebilir. C yalnız maç ve gol için arşiv kaydıdır. Her alanda eksik olmayan ilk A, B veya C değeri önerilir. Kayıtlar toplanmaz veya ortalanmaz.
2. D yerel kupaları dışarıda bırakır. Lig ve uluslararası kulüp maçları için yedek ölçüm olarak D sütununda kalır. Tek başına toplam kariyer alanını dolduramaz.
3. Uyuşmazlık halinde tercih edilen sayı inceleme içindir. Aynı değeri bildiren kaynaklar ayrıca gösterilir. A ve C eşitse bile farklı B kaydı saklanır. Tarihi havuzdan eski bir öneri incelemeye ayrılır.
4. Soru adayı için A ve en az bir diğer ölçüm eşit olmalı, karşılaştırılan hiçbir değer farklı olmamalıdır. Kulüp istatistiğinde ayrıca aynı gün desteği aranır. Boy ve kiloda da boş değerler doldurulmaz. Millî takımın yaş kategorisi kanıtlanmadığı için bu iki alan aday listesinden çıkarılır.
5. Oyundaki doğum tarihi farklıysa veya gerekli kimlik bilgisi yoksa oyuncu incelemeye ayrılır. Kulüp geçmişi ve millî takım uyarıları yalnız ilgili alanları ilgilendirir. Eski doğrulanmış kayıtlardan farklı bir değer hatayı tek başına kanıtlamaz.

## Çıktılar

- envanter.csv tüm oyuncuların önceki on ölçümünü, veri kapsamını ve inceleme durumunu listeler. Bu dosya kaynak havuzun yerini almaz.
- kararlar.csv her karşılaştırmada önceki sayıyı, A/B/C/D değerlerini, öneriyi, eşleşen diğer kaynakları ve tarihleri gösterir.
- adaylar.csv ham verisi olan oyuncuların inceleme tablosudur. Çelişkili ve tek kaynaklı öneriler içerir.
- kontrol.csv kimlik, doğum tarihi, belirli hatalı kulüp bağlantıları ve millî takım kayıtlarını incelemek için kullanılır.
- soru_adaylari.json yalnız uyumlu alanları içerir. Kaynakların bağımsızlığı veya dış dünyadaki doğruluğu kanıtlanmış sayılmaz. Alan yoksa soru üretirken atlayın. Tüm kulüp turnuvaları ile sadece lig kapsamını birbirine karıştırmayın.
- ozet.json kayıt ve karar sayılarını verir.

Yeni oyuncu eklemek için havuzdaki kimlikle aynı kimliği taşıyan ham kayıtları ekleyip aracı yeniden çalıştırın. Bir kaynağın yeni tarihli kaydını eklerken eski satırını arşivleyin. Ham dosyaları ve raporları depoya yüklemeyin.

## Ortak yan oyun kariyer katmanı (31 Aralık 2026)
CSV kaynakları depoya konmaz. `python scripts/build_shared_career.py --pool <ana.csv> --evidence <ham.csv>` komutu yalnız kimlik, doğum tarihi, tam kulüp turnuvası sayıları ve mevcut fiziksel ölçümleri `side-games/data/master/career-v1/` altında üretir. A (canlı) birincil ölçümdür; A+B ortalaması olan satırlarda ham A kullanılır. B eksik sezon içerebilir, C eski arşivdir, D kupaları kapsamaz; bunlar ortalamaya katılmaz. Son sütun her alan için kaynak karşılaştırmasını gösterir: s = tek ölçüm, a = B/C ile eşleşme, d = B/C farkı (kapsam/tarih ayrımı gerekir), n = eksik. A'nın doğruluğu bağımsız olarak kanıtlanmış sayılmaz. Sıfır maçlı kariyerlerde sayılar kullanılmaz; kimlik uyuşmazlıkları incelemeye ayrılır. Millî takım ve kulüp geçmişi alanları mevcut doğrulama kanallarında kalır.

Higher or Lower, EN 11 ve Kariyer İkizi çalışma anında ortak katmanı kimlik ve doğum tarihiyle birleştirir; lig/2012+ sayıları tam kariyer sorularına karışmaz. XOX ve bu havuzu kullanan oyunların kulüp/ülke koşulları değişmez, çünkü CSV takım geçmişi bir A takımda oynandığının kanıtı değildir. Transfermarkt haftalık yenilemesi ortak dosyayı silmez; yeni veri geldiğinde yukarıdaki komutla yeniden üretilebilir. Mobil pakete de bu küçük ortak veriler dahil edilir. Web/mobil karışık sürüm çevrimiçi maçları yayımdan önce test edilmelidir.
