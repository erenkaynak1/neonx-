# 002 — Draft XI: dokunmatikte takılı kalan hover kalksın, basınca tepki versin

- **Status**: TODO
- **Commit**: eafdaa7
- **Severity**: HIGH (takılı hover) + MEDIUM (basma geri bildirimi yok)
- **Category**: Accessibility (hover gating) + Physicality (press feedback)
- **Estimated scope**: 1 dosya (`draft-xi/ui/draft.css`), ~10 satır

## Problem

1. **Takılı kalan hover.** Telefonda bir öğeye dokununca `:hover` o öğede kalır. OTOMATİK SEÇ düğmesine dokunduktan sonra düğme lime dolgulu kalıyor (seçili/aktif gibi görünüyor); dokunulan oyuncu satırı vurgulu kalıyor.

```css
/* draft-xi/ui/draft.css:41 — current */
.kucuk:hover:not(:disabled){background:var(--a);color:#0b1005}
/* draft-xi/ui/draft.css:89 — current */
.oy:hover{border-color:var(--line2);background:var(--s2)}
```

2. **Basma tepkisi yok.** Draft'ta en sık basılan düğmeler dokunuşa görsel tepki vermiyor:

```css
/* draft-xi/ui/draft.css:21 — current */
.dx-seg button{min-height:42px;border:0;border-radius:9px;background:transparent;color:var(--mut);font:800 14px/1 var(--disp);letter-spacing:.1em;cursor:pointer;transition:background .15s,color .15s}
/* draft-xi/ui/draft.css:40 — current */
.kucuk{...;cursor:pointer;transition:background .15s,color .15s}
/* draft-xi/ui/draft.css:84 — current */
.cipler button{...;cursor:pointer;transition:all .15s}
/* draft-xi/ui/draft.css:87-88 — current */
.oy{...;border:1px solid var(--line);background:rgba(255,255,255,.02);transition:border-color .15s,background .15s}
/* draft-xi/ui/draft.css:109 — current (inside @media (max-width:899px)) */
  .sekmeler button{...;cursor:pointer;transition:background .15s,color .15s}
```

`.cipler button` içindeki `transition:all` istenmeyen özellikleri de animasyonlar.

## Target

- `:hover` stilleri yalnızca fareli cihazlarda: `@media (hover:hover) and (pointer:fine)`.
- Basınca `transform: scale(0.97)`, geçiş `transform 160ms cubic-bezier(.2,.8,.2,1)`.
- `transition:all` yerine açık özellik listesi.

```css
/* target — replaces draft.css:41 */
@media (hover:hover) and (pointer:fine){.kucuk:hover:not(:disabled){background:var(--a);color:#0b1005}}
/* target — replaces draft.css:89 */
@media (hover:hover) and (pointer:fine){.oy:hover{border-color:var(--line2);background:var(--s2)}}

/* target — transitions (only the transition value changes on each line) */
.dx-seg button{...;transition:background .15s,color .15s,transform 160ms cubic-bezier(.2,.8,.2,1)}
.kucuk{...;transition:background .15s,color .15s,transform 160ms cubic-bezier(.2,.8,.2,1)}
.cipler button{...;transition:background-color .15s,border-color .15s,color .15s,box-shadow .15s,transform 160ms cubic-bezier(.2,.8,.2,1)}
.oy{...;transition:border-color .15s,background .15s,transform 160ms cubic-bezier(.2,.8,.2,1)}
  .sekmeler button{...;transition:background .15s,color .15s,transform 160ms cubic-bezier(.2,.8,.2,1)}

/* target — new rule, add right after the .oy.uymaz rule (draft.css:91) */
:is(.dx-seg button,.kucuk,.cipler button,.sekmeler button):active:not(:disabled),.oy:not(.uymaz):active{transform:scale(.97)}
```

## Repo conventions to follow

- Hover gating örneği: `side-games/neon-home-v2.css` ve `side-games/neon-arcade-ui-v1.css` zaten `@media (hover:hover)` kullanıyor.
- Basma örneği: `draft-xi/ui/draft.css:189` `.kart-al:active:not(:disabled){transform:scale(.98)}`.
- Eğri `cubic-bezier(.2,.8,.2,1)` (`--nxu-ease`, `side-games/neon-arcade-ui-v1.css:51`).
- `draft.css:198` reduced-motion bloğu tüm transition/animation'ı kapatır; basma küçülmesi de orada kapanır, dokunulmaz.

## Steps

1. `draft.css:41` satırını target'taki `@media (hover:hover) and (pointer:fine){…}` sarmalıyla değiştir.
2. `draft.css:89` satırını aynı şekilde sar.
3. `draft.css:21`, `:40`, `:84`, `:87-88` (`.oy`), `:109` satırlarında yalnızca `transition:` değerini target'taki gibi değiştir; diğer özelliklere dokunma.
4. `.oy.uymaz` kuralının (`draft.css:91`) hemen altına target'taki `:active` kuralını ekle.
5. `draft-xi/draft.html`: `./ui/draft.css?v=19` → `?v=20` (001 planı önce uygulandıysa `?v=21`).

## Boundaries

- `.oy[draggable="true"]:active{cursor:grabbing}` (`draft.css:343`) kalacak; sürükleme davranışını değiştirme.
- `.slot` (saha üzerindeki yerler) sürükle-bırak için `transform` kullanıyor (`draft.css:352`); `.slot`'a basma küçülmesi EKLEME.
- Renkler, boyutlar, düzen değişmez.

## Verification

- **Mechanical**: `node scripts/test_draft_readability.cjs` ve `node scripts/test_draft_xi_akici.mjs` geçmeli.
- **Feel check** (Chrome DevTools telefon emülasyonu, ya da gerçek Android):
  - OTOMATİK SEÇ'e dokun, parmağını kaldır: düğme eski (şeffaf, lime yazılı) haline döner; lime dolgulu kalmaz.
  - Bir oyuncu satırına dokun, kartı kapat: satır vurgulu kalmaz (seçili satırın kendi `.secili` stili hariç).
  - Çip, sekme, zorluk düğmesi ve satırlara basılı tut: hafifçe (%97) küçülür, bırakınca 160 ms'de geri gelir.
  - Masaüstünde fareyle üzerine gelince hover stilleri hâlâ çalışır.
  - Rendering panelinde `prefers-reduced-motion: reduce` açıkken küçülme yok.
- **Done when**: dokunmatik emülasyonda hiçbir draft öğesi dokunduktan sonra hover stilinde kalmıyor ve listelenen düğmeler basınca küçülüyor.
