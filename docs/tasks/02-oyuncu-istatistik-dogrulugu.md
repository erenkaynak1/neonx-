# Görev 2: Oyuncu havuzunda istatistiklerin doğruluğu

> Bu dosya bir uygulama görevidir. Kodu bu dosyadaki plana göre bu dalda (`data/oyuncu-istatistik-dogrulama`) yaz.
>
> **Önemli:** Oyuncu puanlarına/reytinglerine (Draft XI'deki `havuz-fm.mjs` overall değerleri dahil) dokunma. Eren 16 Aralık 2026'da puanların olduğu gibi kalmasına karar verdi. Bu görev yalnızca gol, asist, maç, kart gibi olgusal istatistiklerle ilgili.

## Sorun (Eren'in sözleriyle)

"Asist sayısı en yüksek kadroyu kurmaya çalışırken David Beckham'a 2 dedi... Ronaldo'nun gol sayısına 600 küsür dedi... gol sayısı 992."

## Kök neden (main, 9fc88e9'da doğrulandı)

Sayılar "yanlış yazılmış" değil; her istatistik farklı bir tanımla ve farklı kaynaktan geliyor, oyuncu bunu bilmiyor.

| Oyuncu | Alan | Havuzdaki değer | Neden |
|---|---|---|---|
| Cristiano Ronaldo | `career_goals` | 611 | `career_stats_source: wikipedia_infobox`: yalnızca **lig golleri**. 992 ise tüm resmî maçlar + millî takım. |
| David Beckham | `career_assists` | 2 | Asist, kart ve (çoğu oyuncuda) maç/gol Transfermarkt `appearances` tablosundan geliyor ve bu tablo **2012/13'ten başlıyor**. Beckham'ın 2013'teki PSG dönemi sayılmış, gerisi yok. |

Ek olarak:
- `scripts/build_transfermarkt_master_pool.py` `career_goals/career_assists/career_appearances/career_yellow_cards/career_red_cards` alanlarını `appearances` tablosundan topluyor (2012 sonrası, tüm resmî kulüp maçları).
- `scripts/merge_wikidata_master.py` bazı oyuncularda `career_goals/career_appearances`'ı tüm kariyer **lig** toplamıyla (Wikidata P1350/P1351 veya Wikipedia infobox) değiştiriyor. Master havuzda dağılım: `wikipedia_infobox` 15.589, `transfermarkt_2012` 14.426, `wikidata_league` 6.898, kaynaksız 38.502.
- Sonuç: aynı "Kariyer golü" sorusunda bir oyuncunun tüm kariyer lig golü, bir başkasının 2012 sonrası tüm maç golü toplanıyor. EN 11 (`side-games/en11/index.html`, `METRICS`) etiketi "Kulüp kariyeri boyunca lig golleri" diyor ama `build_en11_pool.mjs` kaynağı ayırmadan `career_goals`'u alıyor. Higher or Lower (`build_higher_lower_pool.py`) ve Saha Fethi (`build_fethet_questions.py`) ise yalnızca tüm kariyer kaynaklarını kabul ediyor; EN 11 etmiyor.
- Elle düzeltme mekanizması zaten var: `side-games/en11/data/corrections.json` + `corrections-runtime.js` (kaynak URL ve tarih zorunlu). XOX için `side-games/data/master/xox-player-corrections.json`.

## Kabul edilen yaklaşım (Eren onayladı)

1. **Her istatistiğe tek ve açık bir tanım.**
2. **Sayılar elle değil, tek güvenilir kaynaktan, betikle.**
3. **Önce en önemli 100 oyuncu elle kontrol edilir.**

## Asist ve kartlar için ikinci kaynak (20 Aralık 2026 kararı)

Eren, asist ve kartlar için "2012'den beri" etiketi yerine tüm kariyeri kapsayan ikinci bir kaynak istedi. Bulunanlar:

### Kaynak karşılaştırması

| Kaynak | Kapsam | Lisans / kullanım | Karar |
|---|---|---|---|
| dcaribou/transfermarkt-datasets (şu anki) | 2012/13'ten bu yana, tüm resmî kulüp maçları, maç maç | CC0, toplu kullanım serbest | 2012 sonrası oyuncular için kalır |
| FBref (fbref.com) | Büyük liglerde 1990'lardan bu yana **lig** asisti ve kartları, oyuncu başına kariyer toplamı | Kullanım koşulları kazıyıcı/bot ile toplu veri çekip bundan araç ya da site yapmayı **yasaklıyor**; tek tek olguların elle kullanılması serbest ("facts cannot be copyrighted") | **Elle doğrulama kaynağı**: yalnızca kısa listedeki oyuncular için, oyuncu başına elle bakılıp kaynak URL'siyle `corrections` dosyasına yazılır. Betikle çekilmez. |
| Transfermarkt oyuncu sayfaları | Tüm resmî maçlar, eski sezonlar büyük liglerde var | Toplu kazıma koşullara aykırı | Yalnızca ikinci kontrol (FBref ile uyuşmazlıkta bakılacak yer) |
| TheSportsDB | Sezon başına "gol + asist" toplamı, asist ayrı değil | — | Uygun değil |
| StatMuse | Lig asistleri, 2014-15 öncesi kapsam eksik (ör. Messi La Liga asisti 106 gösteriyor) | — | Uygun değil |
| Ücretli API'ler (API-Football ücretli planı, Sportmonks, Opta) | Lisanslı, otomatik; eski sezonların ne kadar geriye gittiği doğrulanmadı | Ücretli | Otomatik ve geniş kapsam istenirse Eren karar verir; bu PR'da satın alma yok |

Sonuç: Ücretsiz ve toplu kullanıma izin veren, 2012 öncesi asist/kart veren bir kaynak bulunamadı. Bu yüzden yöntem şu:

1. **2012/13 ve sonrasında kariyerinin tamamını oynamış oyuncu**: mevcut dcaribou verisi. Ama kapsam "tüm resmî maçlar", tanım "lig". Builder bu oyuncular için asist/kartı **yalnızca lig maçlarından** toplamalı (`appearances.competition_id` lig olanlar). Hangi `competition_id`'nin lig olduğu `competitions` tablosunda (`type`/`sub_type` alanı) var; kontrol et.
2. **Kariyeri 2012/13 öncesine uzanan oyuncu**: değer ancak elle doğrulanmışsa kullanılır. Doğrulanmamışsa asist ve kart alanları `null`, oyuncu o soruda seçilemez (Beckham'ın 2 görünmesi biter).
3. **Elle doğrulama listesi**: `recognition_score`'a göre ilk 100 oyuncudan kariyeri 2012 öncesine uzananlar önce, sonra liste 300'e kadar genişletilebilir. Her satır için FBref oyuncu sayfasındaki "Standard Stats" tablosunun kariyer toplam satırı (lig maçları) okunur: maç, gol, asist, sarı, kırmızı.
4. Doğrulanan değerler `side-games/en11/data/corrections.json` biçiminde (ve master için ayrı bir `side-games/data/master/career-stat-corrections.json`) saklanır: `player_id`, `values`, `source_url` (FBref oyuncu sayfası), `verified_at`, `scope: "league_whole_career"`. `corrections-runtime.js` ve `CORRECTABLE_FIELDS` listesine `careerAssists` zaten var; `yellowCards`, `redCards` eklenmeli.
5. Haftalık güncelleme (`update-transfermarkt-master-pool.yml`) bu düzeltmeleri her çalışmada yeniden uygular; düzeltme dosyası builder'dan sonra okunur.

### Kaynaklar uyuşmazsa
- Asıl değer FBref lig toplamıdır (tanımla aynı kapsam).
- Transfermarkt ile fark **3 veya daha az ya da %5'ten küçükse** FBref değeri kullanılır, not gerekmez.
- Fark daha büyükse değer **yazılmaz** (`null` kalır), satır `needs_review: true` ile listede kalır; Eren ya da bir sonraki kontrol karar verir. İki değerin ortalaması asla alınmaz.
- Goller için: Wikipedia infobox / Wikidata lig toplamı (mevcut) ile FBref lig toplamı arasındaki fark aynı kurala göre işlenir.

### Elle kontrol edilmiş örnekler (20 Aralık 2026, FBref oyuncu sayfaları)

| Oyuncu | Alan | Havuzdaki değer | FBref lig kariyeri | Not |
|---|---|---|---|---|
| David Beckham | asist | 2 | **152** (PL 80, MLS 31, La Liga 33, Serie A 6, Ligue 1 2) | 2012 sınırı yüzünden |
| David Beckham | gol | 97 (infobox) | 95 | fark 2, kural içinde |
| David Beckham | sarı / kırmızı | — | 113 / 6 | |
| Cristiano Ronaldo | gol | 611 (infobox) | 613 | fark 2, kural içinde; tanım tutarlı |
| Cristiano Ronaldo | maç | 772 | 773 | |
| Cristiano Ronaldo | asist | 114 | **157** | 2012 sınırı yüzünden |
| Cristiano Ronaldo | sarı / kırmızı | — | 97 / 8 | |

FBref'in bazı ligleri (ör. Portekiz 2000'lerin başı, Suudi Arabistan) eksik kapsıyor olabilir; satırda FBref'in "N Leagues" sayısı oyuncunun gerçek lig sayısından azsa satırı `needs_review` yap.

### Doğrulanamayanlar
- API-Football ücretli planlarının eski sezonlarda oyuncu asistini ne kadar geriye kapsadığı.
- FBref'in tüm liglerde (Türkiye Süper Ligi dahil) 2000'ler öncesi asist kapsamı; yalnızca büyük liglerde görüldü.

## Yapılacaklar

### A. Tanımları yaz ve sabitle
`docs/istatistik-tanimlari.md` oluştur. Her alan için: tanım, kapsam (hangi maçlar, hangi yıllar), kaynak, kaynağın bilinen boşlukları. Öneri:
- `career_goals` / `career_appearances`: **tüm kariyer, kulüp lig maçları** (Wikipedia infobox ile aynı). Kupa, Avrupa ve millî maçlar hariç. Oyunda etiket: "Kariyer lig golü".
- `international_goals` / `international_caps`: A millî takım, resmî + özel maçlar.
- `career_assists`, `career_yellow_cards`, `career_red_cards`: **tüm kariyer, kulüp lig maçları** (gol ile aynı kapsam). Eren 20 Aralık 2026'da "2012'den beri" etiketi yerine ikinci kaynak aranmasını seçti; ayrıntı yukarıdaki "Asist ve kartlar için ikinci kaynak" bölümünde. Oyunda etiketler: "Kariyer lig asisti", "Kariyer lig sarı kartı", "Kariyer lig kırmızı kartı".
- Toplam "resmî gol" (Ronaldo 992 gibi) istenirse ayrı bir alan olsun (`official_goals_all`), mevcut alanların anlamı değiştirilmesin.

### B. Kaynağı karıştırmayı durdur
- Master havuzda her istatistiğin yanında kaynağı ve kapsamı dursun (ör. `career_goals_source`, `career_goals_scope: "league_whole_career" | "all_official_since_2012"`). `career_stats_source` zaten var; asist ve kart için de ekle.
- `scripts/build_en11_pool.mjs`: bir metriğe yalnızca o metriğin tanımına uyan kaynaktan gelen değeri koy, uymayanı `null` bırak (oyuncu o soruda seçilemez). Higher or Lower ve Saha Fethi'deki `WHOLE_CAREER` kontrolünü örnek al.
- Aynı kontrolü havuzu kullanan diğer oyunlara da uygula: `build_career_twin_pool.py`, `build_xox_master_pool.py` (istatistik kullanıyorsa), `draft-xi` (yalnızca olgusal istatistikler, puanlar değil).
- `scripts/validate_side_game_pools.py`'a kural ekle: tanımı belirsiz kaynaklı değer bir oyun havuzuna girmesin.

### C. En önemli 100 oyuncu
- "En önemli" ölçütü: master havuzdaki `recognition_score` (EN 11 bunu kullanıyor) en yüksek 100 oyuncu. Listeyi betikle üret: `scripts/top100_dogrulama_listesi.py` → `side-games/data/master/top100-dogrulama.csv` (id, ad, her alan için havuzdaki değer, kaynak, kapsam, boş "doğru değer" ve "kaynak URL" sütunları).
- Bu CSV Eren'in elle (veya bir web kaynağıyla) doldurması için. Doldurulan satırları `corrections.json` biçimine çeviren bir betik yaz: `scripts/top100_duzeltmeleri_uygula.py`. Her düzeltme kaynak URL ve tarih taşımalı; yalnızca tanımla aynı kapsamdaki değer kabul edilsin.
- Kontrol örnekleri (testte sabitle, değerler aşağıdaki tabloda): Ronaldo lig golü 611–613 aralığında; Beckham lig asisti 152, 2 değil. Beckham için doğrulanmış değer yoksa asist sorusunda hiç görünmemeli.

### D. Oyunda etiketler
- `side-games/en11/index.html` `METRICS` `label`/`detail` alanlarını A'daki tanımlarla birebir eşle. `side-games/how-to-play.html` "SORULAR" bölümünü güncelle.
- Bir oyuncunun değeri yoksa seçim listesinde gri ve "bu soru için veri yok" yazsın (şu anki davranışa bak: `valueFor` `null` dönüyor).

### E. Haftalık güncelleme
- `.github/workflows/update-transfermarkt-master-pool.yml` her pazartesi havuzu yeniden üretiyor. Düzeltmeler (`corrections.json`, top100 düzeltmeleri) bu yeniden üretimde kaybolmamalı; iş akışına bir test adımı ekle.

## Kabul ölçütleri
- `docs/istatistik-tanimlari.md` var ve oyundaki her soru etiketi oradaki tanımla aynı.
- Aynı soruda farklı kapsamdan (lig/tüm maçlar, tüm kariyer/2012 sonrası) değer toplanmıyor; test bunu kontrol ediyor.
- Beckham "asist" sorusunda 2 ile görünmüyor (ya gizli ya da doğru tanım ve doğru değerle).
- Top 100 CSV üretiliyor; doldurulmuş satırları düzeltmeye çeviren betik çalışıyor ve testi var.
- Puanlar/reytingler (`draft-xi/data/havuz-fm.mjs` overall, `superlig-player-data-fm26-*`) bayt bayt aynı.
- Mevcut testler (`scripts/test_side_game_pool_builders.py`, `validate_side_game_pools.py`, `test_draft_xi_pool*.mjs`) geçiyor.

## Kapsam dışı
- Oyuncu puanları, FM kaynaklı overall değerleri.
- Yeni ücretli veri kaynağı satın almak (gerekirse PR'da öner, Eren karar verir).
- FBref veya Transfermarkt'tan betikle toplu veri çekmek (kullanım koşullarına aykırı).
