# Draft XI simülasyonları

Oyunun üretim motorunu (`draft-xi/engine/match.mjs`) gerçek oyuncu havuzundan kurulan kadrolarla binlerce kez oynatır. Aynı tohum aynı sonucu verir.

| Komut | Ne ölçer |
|---|---|
| `node scripts/draft_xi_sim/kos.mjs genel --mac 5000 --tohum 1 --json 1.json` | rastgele kadro ve taktiklerle kalibrasyon, her ayarın etkisi, karşı taktikler, dizilişler |
| `… plan --mac 20` | altı hazır planın birbirine karşı sonucu, sekiz kadro profilinde, kadrolar yer değiştirerek |
| `… kirmizi --mac 1000` | aynı maç bir kez on bir kişi, bir kez kırmızı kartla |
| `… guc --mac 500` | özellikler 2–10 puan artınca sonuç nasıl değişiyor |
| `… birlestir 1.json 2.json --json hepsi.json` | parçaları toplar |

- Her maçta olay kaydı ile istatistikler karşılaştırılır (gol, şut, kart, atılan oyuncunun oynamaması, maç süresi). Tutarsızlık varsa komut hatayla biter.
- 50.000 maç, iki çekirdekte yaklaşık 20 dakika sürer. Uzun koşuları ayrı tohumlu parçalara bölün.
- `DXI_HAVUZ=/tam/yol/havuz-neon.mjs` ile başka bir havuz denenir.
- `DXI_MOTOR=/tam/yol/match.mjs` ile başka bir motor kopyası denenir.
- Futbola benzerlik ve plan dengesi sınırlarını `scripts/test_draft_xi_gerceklik.mjs` denetler; 0.10.0 sonuçları `docs/engine/draft-xi-0.10.md` içinde.
- Sonucu değiştirmeyen motor değişikliklerini `scripts/test_draft_xi_motor_altin.mjs` denetler. Sonuç bilerek değişiyorsa `ENGINE_VERSION` artar ve altın dosya `--yaz` ile yenilenir.
