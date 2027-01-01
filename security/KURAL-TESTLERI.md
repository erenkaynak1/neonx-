# Veri tabanı kurallarının testleri

`security/database.rules.json` oyunun sunucu tarafındaki tek kapısıdır: kim neyi okuyabilir, yazabilir, silebilir. Kurallarda yanlışlıkla açılan bir satırı oyun ekranı göstermez; bu testler gösterir.

| Komut | Ne denetler | Nerede çalışır |
|---|---|---|
| `node --import ./scripts/kurallar/emulatorsuz.mjs scripts/test_kural_korumalari.mjs` | 890 iddia: yetkisiz yazma ve okuma, eksik ve bozuk alanlar, askıdaki oyuncu, bakım modu, geçmişi değiştirme | her PR, 0,2 sn |
| `node --import ./scripts/kurallar/emulatorsuz.mjs scripts/test_moderation_rules.mjs` | yönetim senaryosu, emülatör testinin aynısı | her PR, 0,1 sn |
| `node scripts/test_kural_kapsami.mjs` | her kural satırını sırayla açar ve kapatır; iddiaların fark etmediği satırı adıyla söyler | her PR, 4 sn |
| `node scripts/test_kural_kapsami.mjs --ince` | satırların içindeki koşulları da teker teker siler; kalanların çoğu sonucu değiştirmeyen koşullardır | elle, 20 sn |
| `npx firebase emulators:exec --only database --project demo-neonxi-korumalar 'node scripts/test_kural_korumalari.mjs'` | aynı 890 iddia gerçek Firebase emülatöründe | kurallar ya da test değişince |
| `node scripts/test_cevrimici_mac.mjs` | oyunun gerçek sayfaları bu kurallarla oynar; kuralın reddettiği her okuma ve yazma senaryoyu düşürür | çevrimiçi kod, oyunlar ya da kurallar değişince |

Hiçbiri canlı veri tabanına bağlanmaz. Canlıdaki kuralların bu dosyayla aynı olup olmadığını yalnız **Firebase rules** işi (`check`) söyler.

## Kural değiştirirken

1. `security/database.rules.json` dosyasını değiştir.
2. `scripts/kurallar/korumalar.mjs` içinde karşılığını ekle ya da değiştir. `kayit({...})` bir kayıt türünü tek satırda anlatır: kim yazar, kimler yazamaz, hangi alan zorunlu, hangi değer geçmez, kim okur.
3. `test_kural_kapsami.mjs` "Fark edilmeyen" derse o satırı koruyan bir iddia eksiktir. Aynı kararı başka bir satır da veriyorsa `ORTULU` listesine yaz.
4. Çevrimiçi senaryolar düşerse yeni kural oyunun yaptığı bir işi engelliyordur.

## Emülatörsüz motor

`scripts/kurallar/motor.mjs` kural dilini ayrıştırır, tiplerini denetler ve karar verir; `.read` / `.write` yukarıdan aşağı, `.validate` yazılan her düzeyde çalışır. Davranışı canlı Firebase'den kaydedilmiş 186 örnekle karşılaştırıldı ve hepsinde aynı sonucu verdi (`goldibex/targaryen`, `fixtures.json`, ISC; dosya depoya alınmadı). Öncelikler (`getPriority`) ve kimlik jetonunun içeriği dışında kuralların kullandığı her şeyi kapsar. Kuşkulu bir durumda doğru olan emülatördür.
