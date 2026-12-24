# neonx-
Neon XI football games 
Eğer bir sorun ile karşılaşırsanız veya sorunuz, öneriniz olursa anlık olarak iletişime geçebilirsiniz 
instagram: @erenkaynak_

## Yan oyun oyuncu havuzu

Career Twin ve Futbol XOX aynı master oyuncu evreninden türetilir. Master kaynak,
haftalık güncellenen `dcaribou/transfermarkt-datasets` DuckDB dağıtımıdır ve
Transfermarkt `player_id` kalıcı kimlik olarak kullanılır. Master havuz güncel
ve tarihî upstream oyuncu tablosunun tamamını sınır koymadan tutar; Futbol XOX
da bu masterdan kurallara uyan alanları ayıklayıp tüm eşleşen oyuncuları korur.

- `scripts/build_transfermarkt_master_pool.py` canonical master havuzu üretir.
- `scripts/build_xox_master_pool.py` mevcut `xox-rules.json` kurallarını master
  havuza uygular.
- `scripts/build_xox_club_evidence.py` yalnızca kadro kaydı ya da transferle
  gelen XOX kulüp bağlantılarını Wikipedia bilgi kutusu, Wikidata maç sayısı ve
  Transfermarkt transfer tarihleriyle kontrol eder; A takımda hiç maça çıkmadığı
  kulüpleri `xox-club-rejections.json` dosyasına yazar. Sıra: bu betik →
  `build_xox_transfer_supplement.py` → `build_xox_master_pool.py`.
- Career Twin master JSON'u doğrudan okur ve kaynakta bulunmayan parametreleri
  tur listesinden çıkarır.
- Kilo ve kupa alanları başka bir doğrulanmış kaynak bağlanana kadar `null`
  kalır; tahmin veya eski veri kaynağıyla doldurulmaz.
