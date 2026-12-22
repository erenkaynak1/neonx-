# 003 — Yan oyun menüsü (.sgm): dokunmatikte takılı kalan vurgu kalksın

- **Status**: TODO
- **Commit**: eafdaa7
- **Severity**: MEDIUM
- **Category**: Accessibility (hover gating)
- **Estimated scope**: 1 dosya (`side-games/sidegame-skin-v2.css`), ~4 satır; tüm yan oyun menüleri etkilenir

## Problem

Ortak yan oyun menüsünde (`.sgm`, Açık Artırma, EN 11, XOX, Saha Fethi, RE:VERSE, Imposter, Draft XI menüsü) bir mod kartına dokunup GERİ ile dönünce, `:hover` telefonda takılı kaldığı için o kart lime kenarlı, parlak ve oku dolu kalıyor. Seçili/önerilen mod gibi görünüyor.

```css
/* side-games/sidegame-skin-v2.css:235 — current */
body.sg-skin .sgm-mode:is(:hover,:focus-visible,.active):not(:disabled){border-color:rgba(186,255,24,.55)!important;background:linear-gradient(180deg,rgba(30,38,46,.92),rgba(16,21,26,.94))!important;box-shadow:0 0 22px rgba(186,255,24,.12),0 12px 26px rgba(0,0,0,.42)!important;outline:none}
/* :237 */
body.sg-skin .sgm-mode:is(:hover,:focus-visible,.active):not(:disabled)::before{opacity:1}
/* :238 */
body.sg-skin .sgm-mode:is(:hover,:focus-visible,.active):not(:disabled) .sgm-mode-arrow{border-color:var(--sg-lime);background:var(--sg-lime);color:#061206}
/* :258-259 */
body.sg-skin .sgm-btn:hover:not(:disabled){border-color:rgba(186,255,24,.55)}
body.sg-skin .sgm-btn.primary:hover:not(:disabled){background:var(--sg-lime-2)}
```

## Target

`:focus-visible` ve `.active` her cihazda vurgulamaya devam eder; yalnızca `:hover` fareli cihazlara taşınır. Basma küçülmesi (`:239`, `scale(.985)`) zaten var, kalır.

```css
/* target — replaces :235, :237, :238 */
body.sg-skin .sgm-mode:is(:focus-visible,.active):not(:disabled){border-color:rgba(186,255,24,.55)!important;background:linear-gradient(180deg,rgba(30,38,46,.92),rgba(16,21,26,.94))!important;box-shadow:0 0 22px rgba(186,255,24,.12),0 12px 26px rgba(0,0,0,.42)!important;outline:none}
body.sg-skin .sgm-mode:is(:focus-visible,.active):not(:disabled)::before{opacity:1}
body.sg-skin .sgm-mode:is(:focus-visible,.active):not(:disabled) .sgm-mode-arrow{border-color:var(--sg-lime);background:var(--sg-lime);color:#061206}
@media (hover:hover) and (pointer:fine){
  body.sg-skin .sgm-mode:hover:not(:disabled){border-color:rgba(186,255,24,.55)!important;background:linear-gradient(180deg,rgba(30,38,46,.92),rgba(16,21,26,.94))!important;box-shadow:0 0 22px rgba(186,255,24,.12),0 12px 26px rgba(0,0,0,.42)!important;outline:none}
  body.sg-skin .sgm-mode:hover:not(:disabled)::before{opacity:1}
  body.sg-skin .sgm-mode:hover:not(:disabled) .sgm-mode-arrow{border-color:var(--sg-lime);background:var(--sg-lime);color:#061206}
}
/* target — replaces :258-259 */
@media (hover:hover) and (pointer:fine){
  body.sg-skin .sgm-btn:hover:not(:disabled){border-color:rgba(186,255,24,.55)}
  body.sg-skin .sgm-btn.primary:hover:not(:disabled){background:var(--sg-lime-2)}
}
```

`:236` (`.sgm-mode:focus-visible{outline:…}`) aradaki konumunda kalır; yeni hover bloğunu `:238`'in hemen altına koy.

## Repo conventions to follow

- Hover gating örneği: `side-games/neon-arcade-ui-v1.css` (`@media (hover:hover)`).
- Bu dosyanın önbellek sürümü sayfalarda `sidegame-skin-v2.css?v=…` olarak geçiyor; `grep -rn "sidegame-skin-v2.css?v=" --include=*.html .` ile bul, hepsini aynı yeni değere (`?v=20261222-hover`) güncelle (`android-app/www` hariç, o klasör üretiliyor).

## Steps

1. `sidegame-skin-v2.css:235`, `:237`, `:238`: `:is(:hover,:focus-visible,.active)` → `:is(:focus-visible,.active)`.
2. `:238`'in hemen altına target'taki ilk `@media (hover:hover) and (pointer:fine){…}` bloğunu ekle.
3. `:258-259` iki satırı target'taki ikinci `@media` bloğuyla değiştir.
4. Önbellek sürümlerini güncelle (yukarıdaki grep).

## Boundaries

- Aynı dosyadaki oyuna özel `:hover` kuralları (`body.sg-en11 …:70, :94, :95, :344`, `body.sg-reverse …:136`, `body.sg-wordle .key:hover :171`) bu planın dışında; dokunma.
- Renk, boyut, düzen değişmez. `:239` basma kuralı aynen kalır.

## Verification

- **Mechanical**: `node scripts/test_arcade_navigation.cjs`, `node scripts/test_home_v2.cjs`, `python3 scripts/test_runtime_hygiene.py` geçmeli.
- **Feel check** (telefon emülasyonu ya da gerçek cihaz): `side-games/en11/index.html` → TEK TELEFON'a dokun → GERİ: TEK TELEFON kartı normal görünür (lime kenar/dolu ok yok). Aynısını `draft-xi/draft.html` → BOTA KARŞI → GERİ ile dene. Klavyeyle Tab'la gezince odaklanan kart hâlâ vurgulanır. Masaüstünde fareyle üzerine gelince vurgu çalışır.
- **Done when**: dokunmatik emülasyonda GERİ'den sonra hiçbir mod kartı vurgulu kalmıyor.
