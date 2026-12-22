# 001 — Draft XI: filtre değişince havuz listesi animasyonsuz güncellensin

- **Status**: TODO
- **Commit**: eafdaa7
- **Severity**: HIGH
- **Category**: Purpose & frequency (+ Performance)
- **Estimated scope**: 2 dosya, ~6 satır

## Problem

Draft ekranında mevki filtresi çiplerine (Tümü, KL, DF, OS, FV, "Boş yerime uyan") her dokunuşta havuz listesinin tamamı yeniden "kayarak giriş" animasyonu oynatıyor. Liste en fazla 150 satır (`draft-xi/ui/draft.mjs:272`, `.slice(0, 150)`); 10. satırdan sonrakilerin hepsi aynı anda, ekran dışındakiler dahil, 225 ms gecikme + 320 ms animasyonla oynuyor. Filtre draft boyunca onlarca kez kullanılıyor; her dokunuşta liste ~0,55 sn "yerine oturuyor" ve telefonda 140+ eşzamanlı animasyon kare düşürüyor.

```js
/* draft-xi/ui/draft.mjs:462 — current */
$('cipler').addEventListener('click', (e) => { const b = e.target.closest('[data-filtre]'); if (!b) return; S.filter = b.dataset.filtre; S.listeAnim = true; render(); });
```

```js
/* draft-xi/ui/draft.mjs:336-337 — current (render) */
  $('liste').innerHTML = poolList();
  $('liste').classList.toggle('gir', !!S.listeAnim); S.listeAnim = false;
```

```css
/* draft-xi/ui/draft.css:125-130 — current */
.liste.gir .oy{animation:dxGir .32s cubic-bezier(.2,.8,.2,1) both}
.liste.gir .oy:nth-child(1){animation-delay:0ms}.liste.gir .oy:nth-child(2){animation-delay:25ms}.liste.gir .oy:nth-child(3){animation-delay:50ms}
.liste.gir .oy:nth-child(4){animation-delay:75ms}.liste.gir .oy:nth-child(5){animation-delay:100ms}.liste.gir .oy:nth-child(6){animation-delay:125ms}
.liste.gir .oy:nth-child(7){animation-delay:150ms}.liste.gir .oy:nth-child(8){animation-delay:175ms}.liste.gir .oy:nth-child(9){animation-delay:200ms}
.liste.gir .oy:nth-child(n+10){animation-delay:225ms}
@keyframes dxGir{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
```

`S.listeAnim = true` ayrıca draft başlarken iki yerde atanıyor (`draft.mjs:78` ve `:91`); bu tek seferlik giriş doğru ve kalacak.

## Target

- Filtre çipine dokunmak listeyi **anında** günceller, hiç animasyon yok.
- Draft başındaki tek seferlik giriş kalır, ama yalnızca ilk 12 satır animasyon oynatır (ekranda görünenler); 13. satır ve sonrası doğrudan görünür.

```css
/* target — draft-xi/ui/draft.css:125-130 */
.liste.gir .oy:nth-child(-n+12){animation:dxGir .32s cubic-bezier(.2,.8,.2,1) both}
.liste.gir .oy:nth-child(1){animation-delay:0ms}.liste.gir .oy:nth-child(2){animation-delay:25ms}.liste.gir .oy:nth-child(3){animation-delay:50ms}
.liste.gir .oy:nth-child(4){animation-delay:75ms}.liste.gir .oy:nth-child(5){animation-delay:100ms}.liste.gir .oy:nth-child(6){animation-delay:125ms}
.liste.gir .oy:nth-child(7){animation-delay:150ms}.liste.gir .oy:nth-child(8){animation-delay:175ms}.liste.gir .oy:nth-child(9){animation-delay:200ms}
.liste.gir .oy:nth-child(10){animation-delay:225ms}.liste.gir .oy:nth-child(11){animation-delay:250ms}.liste.gir .oy:nth-child(12){animation-delay:275ms}
@keyframes dxGir{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
```

```js
/* target — draft-xi/ui/draft.mjs:462 */
$('cipler').addEventListener('click', (e) => { const b = e.target.closest('[data-filtre]'); if (!b) return; S.filter = b.dataset.filtre; render(); });
```

## Repo conventions to follow

- Eğri `cubic-bezier(.2,.8,.2,1)` repo genelinde ease-out eğrisi olarak kullanılıyor (`side-games/neon-arcade-ui-v1.css:51`, `--nxu-ease`). Yeni eğri eklenmez.
- Tüm Draft XI animasyonları `draft.css:198` içindeki `prefers-reduced-motion` bloğuyla kapanıyor; dokunulmaz.

## Steps

1. `draft-xi/ui/draft.mjs:462`: ` S.listeAnim = true;` parçasını sil (yukarıdaki target satırı).
2. `draft-xi/ui/draft.css:125`: seçiciyi `.liste.gir .oy` → `.liste.gir .oy:nth-child(-n+12)` yap.
3. `draft-xi/ui/draft.css:129`: `.liste.gir .oy:nth-child(n+10){animation-delay:225ms}` satırını target'taki 10, 11, 12. satır gecikmeleriyle (225, 250, 275 ms) değiştir.
4. `draft-xi/draft.html`: `./ui/draft.css?v=19` → `./ui/draft.css?v=20`; `./ui/draft.mjs?v=20261222-akici` → `./ui/draft.mjs?v=20261222-animasyon` (önbellek).

## Boundaries

- `draft.mjs:78` ve `:91` içindeki `S.listeAnim = true;` satırlarına dokunma.
- Arama kutusu (`draft.mjs:463`) zaten animasyonsuz; değiştirme.
- Başka animasyon, renk ya da düzen değişikliği yapma.
- Kod commit'teki halinden farklıysa dur ve bildir.

## Verification

- **Mechanical**: `node scripts/test_draft_xi_akici.mjs` ve `node scripts/test_draft_readability.cjs` geçmeli.
- **Feel check**: `draft-xi/draft.html?mod=bot` → DRAFT'A BAŞLA.
  - Draft açılırken ilk ~12 satır sırayla kayarak gelir; aşağı kaydırınca satırlar zaten yerinde.
  - KL → DF → Tümü çiplerine hızlı hızlı dokun: liste her seferinde anında değişir, hiç kayma/solma yok.
  - DevTools Animations panelinde çipe dokununca hiçbir animasyon kaydı oluşmamalı.
- **Done when**: çip tıklamasında `#liste` üzerinde `gir` sınıfı yok ve `.oy` öğelerinde çalışan animasyon yok.
