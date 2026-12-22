# Animasyon planları

`improve-animations` taramasından (commit eafdaa7). Her plan kendi başına uygulanabilir.

| # | Plan | Önem | Durum |
|---|---|---|---|
| 001 | [Draft XI: filtre değişince liste animasyonsuz](001-draft-filtre-listesi-animasyonsuz.md) | HIGH | TODO |
| 002 | [Draft XI: takılı hover kalksın, basınca tepki](002-draft-dokunus-hissi.md) | HIGH | TODO |
| 003 | [Yan oyun menüsü: takılı vurgu kalksın](003-yan-oyun-menusu-hover.md) | MEDIUM | TODO |
| 004 | [Higher or Lower: kart geçişi](004-higher-lower-kart-gecisi.md) | MEDIUM | TODO |

**Önerilen sıra:** 001 → 002 → 003 → 004.

**Bağımlılıklar:** 001 ve 002 aynı dosyaları (`draft-xi/ui/draft.css`, `draft-xi/draft.html`) değiştirir; ikisi birlikte uygulanırsa `draft.css` önbellek sürümü bir kez artırılır. 003 ve 004 bağımsız.

**Kapsam dışı bırakılan bulgular:** turnuva/izleme seçimi düğmelerinde takılı hover (`turnuva.css:32,146`, `mac-mo.css:48`), listede sürekli parlama (`draft.css:132,240`), reduced-motion'da tüm geri bildirimin kapanması (`draft.css:198`, `taktik.css:101`), çift `.slot.yeni` tanımı (`draft.css:73,140`), oyuncu kartının ani kapanması (`draft.mjs:308`).
