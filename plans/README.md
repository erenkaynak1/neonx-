# Animasyon planları

`improve-animations` taramasından (commit eafdaa7). Her plan kendi başına uygulanabilir.

| # | Plan | Önem | Durum |
|---|---|---|---|
| 001 | [Draft XI: filtre değişince liste animasyonsuz](001-draft-filtre-listesi-animasyonsuz.md) | HIGH | DONE |
| 002 | [Draft XI: takılı hover kalksın, basınca tepki](002-draft-dokunus-hissi.md) | HIGH | DONE |
| 003 | [Yan oyun menüsü: takılı vurgu kalksın](003-yan-oyun-menusu-hover.md) | MEDIUM | DONE |
| 004 | [Higher or Lower: kart geçişi](004-higher-lower-kart-gecisi.md) | MEDIUM | DONE |

**Önerilen sıra:** 001 → 002 → 003 → 004.

**Bağımlılıklar:** 001 ve 002 aynı dosyaları (`draft-xi/ui/draft.css`, `draft-xi/draft.html`) değiştirir; ikisi birlikte uygulanırsa `draft.css` önbellek sürümü bir kez artırılır. 003 ve 004 bağımsız.

**Sonradan düzeltilen küçük bulgular (2. tur):** turnuva ve izleme seçimi düğmelerinde hover yalnızca fareli cihazlarda; oyuncu kartı 200 ms'de kayarak kapanıyor (yeniden açılırsa kapanma iptal); reduced-motion'da hareket kapanıp renk/opaklık geçişleri kalıyor (draft, taktik, maç, turnuva); çift `.slot.yeni` tanımı silindi; maçtaki kart simgesi `scale(0)` yerine `scale(.5)` + opaklıkla beliriyor. Listedeki parlama bulgusu yanlıştı: `.oy .g.t1` sınıfı kodda hiç verilmiyor, ölü kural olarak silindi. OTOMATİK SEÇ parlaması tek öğe ve sıra rakipteyken zaten duruyor; bırakıldı.
