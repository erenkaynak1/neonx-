# 004 — Higher or Lower: kart çıkışı hızlı başlasın, tur geçişi kısalsın

- **Status**: TODO
- **Commit**: eafdaa7
- **Severity**: MEDIUM
- **Category**: Easing & duration
- **Estimated scope**: 2 dosya, ~5 satır

## Problem

Her doğru cevaptan sonra kaybeden kart `ease-in` ile çıkıyor: yavaş başlıyor, yani oyuncunun baktığı anda gecikiyor. Ardından yeni kart 450 ms ile giriyor. Bir oyunda onlarca tur oynanıyor; her tur ~0,7 sn bekletiyor.

```css
/* side-games/higher-lower/higher-lower.css:67-70 — current */
.hl-card.enter{animation:hlEnter .45s var(--hl-ease) both}
@keyframes hlEnter{from{opacity:0;transform:translateX(60px) scale(.96)}to{opacity:1;transform:none}}
.hl-card.leave{animation:hlLeave .28s ease-in both}
@keyframes hlLeave{to{opacity:0;transform:translateX(-70px) scale(.95)}}
```

JS çıkış animasyonunu süreyle eşliyor:

```js
/* side-games/higher-lower/hl-game-v1.js:217-218 — current */
      if (out) out.classList.add('leave');
      setTimeout(() => renderGame(true), 260);
/* side-games/higher-lower/hl-game-v1.js:225-228 — current */
    app.querySelectorAll('.hl-card').forEach(c => c.classList.add('leave'));
    ...
    setTimeout(() => renderGame(true, true), 300);
```

## Target

- Çıkış: 200 ms, repo'nun ease-out eğrisi `var(--hl-ease)` (= `cubic-bezier(.2,.8,.2,1)`).
- Giriş: 300 ms, aynı eğri.
- JS bekleme süreleri çıkışla eşleşir: tek kart 200 ms, iki kart 220 ms.

```css
/* target */
.hl-card.enter{animation:hlEnter .3s var(--hl-ease) both}
@keyframes hlEnter{from{opacity:0;transform:translateX(60px) scale(.96)}to{opacity:1;transform:none}}
.hl-card.leave{animation:hlLeave .2s var(--hl-ease) both}
@keyframes hlLeave{to{opacity:0;transform:translateX(-70px) scale(.95)}}
```

```js
/* target */
      setTimeout(() => renderGame(true), 200);
    ...
    setTimeout(() => renderGame(true, true), 220);
```

## Repo conventions to follow

- `--hl-ease` `higher-lower.css:5`'te tanımlı; yeni eğri ekleme.
- Önbellek: `side-games/higher-lower/index.html` içindeki `higher-lower.css?v=…` ve `hl-game-v1.js?v=…` değerlerini `20261222-gecis` yap.

## Steps

1. `higher-lower.css:67`: `.45s` → `.3s`.
2. `higher-lower.css:69`: `.28s ease-in` → `.2s var(--hl-ease)`.
3. `hl-game-v1.js:218`: `260` → `200`.
4. `hl-game-v1.js:228`: `300` → `220`.
5. `side-games/higher-lower/index.html` önbellek sürümleri.

## Boundaries

- `hlEnter`/`hlLeave` keyframe içerikleri, "YENİ İKİLİ" etiketi (`.hl-swap`, 1100 ms), sonuç/puan animasyonları değişmez.
- Oyun mantığı değişmez; yalnızca iki sayı.

## Verification

- **Mechanical**: `node --check side-games/higher-lower/hl-game-v1.js`; `python3 scripts/validate_side_game_pools.py` geçmeli.
- **Feel check**: `side-games/higher-lower/index.html` → OYNA, art arda 5 doğru cevap ver.
  - Kaybeden kart dokunur dokunmaz hareket etmeye başlar (yavaş başlamaz) ve sola kayarak kaybolur.
  - Yeni kart, eski kart tamamen gittikten hemen sonra gelir; boşluk ya da üst üste binme yok.
  - "YENİ İKİLİ" durumunda iki kart birlikte çıkar, yeni ikili kesintisiz gelir.
  - DevTools Animations %10 hızda: çıkış ilk karelerde belirgin hareket ediyor.
- **Done when**: bir tur geçişi (çıkış + giriş) ~0,5 sn ve kart çıkışı `ease-in` değil.
