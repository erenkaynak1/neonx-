---
name: web-game-ui
description: NEON XI web oyun arayüzü kuralları (HTML/CSS + Canvas). Bir ekranı tasarlarken, yeniden tasarlarken ya da arayüzde bir şey değiştirirken kullan: menüler, HUD, maç ekranı, kartlar, paneller, mobil düzen. Proje renkleri, yazı tipleri, oyun alanını koruma, ölçekleme ve değişiklikten sonra çalıştırılacak Playwright UX kontrolü burada.
---

# NEON XI web oyun arayüzü

Bu dosya projenin kendi kurallarıdır. Başka bir skill (frontend-design, game-ui-frontend, ui-ux-pro-max, emil…) ya da bir arama sonucu bunlarla çelişirse **bu dosya ve CLAUDE.md kazanır**.

Öncelik sırası: **1. mobil** (375 px genişlik ana hedef), 2. masaüstü, 3. geniş ekran.

## 0. Önce bak

- **Ortak menü:** CLAUDE.md'deki kural geçerlidir. Her yan oyunun giriş ekranı `side-games/sidegame-skin-v2.css` içindeki `.sgm` menüsüdür (logo, başlık, amblem, "OYUN MODUNU SEÇ", "NASIL OYNANIR?"). Bir oyuna özel menü tasarlanmaz. Menü değişecekse `.sgm`'nin kendisi değişir ve bütün oyunlar birlikte değişir.
- **Draft XI'da dokunulmayacaklar** (kullanıcının listesi): maç sonuçları ve olasılık hesapları, oyuncu güçleri, kimya, taktiklerin motora etkisi, draft sistemi, online senkronizasyon, **saha ve tribün tasarımı** (`draft-xi/ui/mac/cizim.mjs` içindeki saha çizimi).
- Değiştireceğin ekranın şu anki halinin ekran görüntüsünü al (bölüm 4'teki betik). Ölçmeden tasarlama.

## 1. Oyun alanı ve katmanlar

Oyun dünyası canvas'ta (şu an yalnızca Draft XI maçı: `draft-xi/ui/mac/cizim.mjs`), yazı ağırlıklı her şey DOM'da durur.

- Canvas'ın **üstüne binen** DOM katmanlarında kapsayıcı `pointer-events: none` alır. Yalnızca gerçekten tıklanan öğeler `pointer-events: auto` alır. Gol şeridi, anlık yazı ve kutlama böyledir (`mac.css`: `.gol-serit`, `.anlik`, `.kutlama`).
- **HUD bütçesi** bir hedeftir, sabit bir yasak değildir. Oynanış sırasında canvas'ın üstünü kalıcı olarak kaplayan katmanlar, canvas alanının telefonda yaklaşık **%15'ini**, daha geniş ekranlarda yaklaşık **%20'sini** geçmemeli.
  - Hesaba **girmeyenler:** canvas'ın dışında, akışın içinde duran çubuklar (skor tabelası, alttaki kontrol çubuğu, anlatım paneli). Bunlar sahayı kaplamaz, onu küçültür. Onlar için ayrı soru sorulur: telefonda saha hâlâ ekranın ana öğesi mi?
  - Kısa süreli anlar (gol, kart, devre arası) ve menü, duraklatma, sonuç ekranları bütçe dışıdır.
- Oynanış sırasında sahanın ortası ve alt-orta kısmı boş kalır. Uzun metinler (taktik açıklaması, istatistik, kurallar) çekmece, sekme ya da duraklatma ekranına gider.

## 2. Mobil ve geniş ekran ölçekleme

- Tam ekran düzenler `height: 100dvh` kullanır. Eski tarayıcılar için önce `100vh` yazılır. `100vh` tek başına kullanılmaz, telefonda adres çubuğu yüzünden taşar.
- Ekran kenarına değen her şey `env(safe-area-inset-*)` ile içeri alınır, özellikle alt çubuklar: `padding-bottom: calc(10px + env(safe-area-inset-bottom))`. Sayfada `viewport-fit=cover` vardır.
- **Dokunma hedefi en az 44×44 px.** Görünen düğme küçükse alan `min-height`, padding ya da `::before` genişletmesiyle büyütülür. Yan yana iki hedef arasında en az 8 px boşluk olur.
- **Canvas:** çizim tamponu `devicePixelRatio` ile ölçeklenir ve pil ile performans için **2 ile sınırlanır**. `cizim.mjs` bunu `Math.min(2, devicePixelRatio)` ve `ResizeObserver` ile yapıyor; yeni bir canvas da aynısını yapar.
- **Geniş ekran (2560 px gibi):** metin, liste ve menü gibi içerikler `max-width` (yaklaşık 1440 px; okuma alanları için daha dar) ile ortalanır. **Oyun alanı ve tam ekran arka planlar bu sınıra girmez:** saha ve canvas ekranı doldurur, yalnızca etrafındaki paneller sınırlanır.
- Yatay kaydırma hiçbir boyutta olmaz.

## 3. Tema tutarlılığı (SaaS görünümü yok)

Renk ve yazı tipi her zaman projenin değişkenlerinden gelir. Bileşen içine yeni hex renk yazılmaz. Yeni bir renk gerekiyorsa önce değişken olarak eklenir.

| Rol | Değişken (`sidegame-skin-v2.css` / `neon-arcade-ui-v1.css`) | Değer |
|---|---|---|
| Ana vurgu, eylem | `--sg-lime` / `--neon-primary` / `--nxu-action` | `#baff18` |
| Vurgu açık | `--sg-lime-2` / `--neon-lime` | `#dcff72` |
| Lime üstünde yazı | `--nxu-on-lime` | `#0b1005` |
| Rakip takım (Draft XI) | `--b` (`draft.css`) / `--neon-cyan` | `#00eaff` |
| Zemin | `--sg-bg` / `--nxu-black` | `#050708` |
| Yüzey 1, 2, 3 | `--sg-surface`, `--sg-tile`, `--sg-tile-2` / `--nxu-surface-1..3` | `#10151a`, `#171d23`, `#212931` |
| Yazı | `--sg-ink` / `--nxu-text` | `#f3f6f8` |
| İkincil yazı | `--sg-muted` / `--nxu-text-2` | `#aab6c0` |
| Silik yazı | `--sg-faint` / `--nxu-text-3` | `#75828d` / `#7f8c97` |
| Çizgi | `--sg-line`, `--sg-line-2` / `--nxu-line`, `--nxu-line-strong` | `rgba(255,255,255,.08–.16)` |
| Olumlu, bilgi, tehlike | `--nxu-success`, `--nxu-info`, `--nxu-danger` | `#31ff76`, `#9adfff`, `#ff7a8a` |
| Başlık yazı tipi | `--sg-display` / `--nxu-display` | Barlow Condensed |
| Gövde yazı tipi | `--sg-body` / `--nxu-body` | Barlow |
| Hareket eğrisi | `--nxu-ease`, `--nxu-fast` | `cubic-bezier(.2,.8,.2,1)`, 120 ms |

- `draft.css` kendi kısa adlarını kullanır (`--a`, `--b`, `--s1`, `--fg`). Değerleri yukarıdakilerle aynıdır; yeni kodda ortak değişkenler tercih edilir.
- `ui-ux-pro-max` aramasının önerdiği palet ve yazı tipleri (ör. mor ve pembe, Russo One) **kullanılmaz**. O araç yalnızca UX, erişilebilirlik ve etkileşim kuralları için sorgulanır (`--domain ux`).
- **Yasak:** beyaz ya da açık gri SaaS kartları, kenar menüsü (sidebar) ile yönetim paneli düzeni, her şeyin aynı köşe yuvarlaklığında ve aynı gölgede kart olması, süs olsun diye gradyan. Ekranlar maç yayını ve oyun hissi verir, yönetim paneli değil.
- Sade ve göz yormayan tasarım: lime vurgu az kullanılır (ana eylem, seçili durum, sıra sende). Büyük alanlar koyu yüzeydir. Parlama (glow) yalnızca tek bir odak noktasında olur.
- Kontrast: yazı en az 4.5:1. `--sg-faint` yalnızca büyük ya da önemsiz yazıda kullanılır. Gövde yazısı telefonda en az 14 px, hiçbir yazı 11 px'in altında değildir.
- **Animasyon:** yalnızca `transform` ve `opacity` canlandırılır (width, height, top, left, box-shadow canlandırılmaz). Kalıcı süs animasyonu yoktur; hareket bir olaya (seçim, gol, sıra değişimi) ya da kullanıcı dokunuşuna cevap verir. `@media (prefers-reduced-motion: reduce)` ile süs hareketleri kapanır.

## 4. Otomatik UX kontrolü (her arayüz değişikliğinden sonra)

Depoyu sun ve betiği değişen her ekran için çalıştır:

```bash
python3 -m http.server 4173
```

```bash
node .claude/skills/web-game-ui/scripts/ux-gate.mjs http://127.0.0.1:4173/draft-xi/draft.html --out <çıktı-klasörü>
```

Sonraki bir ekrana geçmek için `--click` sırayla basılır (ör. draft ekranı için `--click '[data-mod="bot"]' --click '#basla'`, maç için `mac.html?tohum=7 --click '#basla'`).

- Betik üç boyutta ekran görüntüsü alır: **375×812** (telefon), **1440×900** (masaüstü), **2560×1080** (geniş ekran). Dış adresleri (Firebase, reklam, font) engeller.
- **FAIL** (düzeltilmeden bitmiş sayılmaz): yatay taşma (`scrollWidth > clientWidth`), iki kontrolün üst üste binmesi, kaydırmanın sonunda bile sabit bir çubuğun altında kalan kontrol, sayfa hatası.
- **WARN** (gözden geçir, gerekçeliyse kalabilir): telefonda 44×44'ten küçük dokunma hedefi, canvas'ı HUD bütçesinden fazla kaplayan katman.
- Ekran görüntülerine **bak** (en az telefon olanına). Betik düzeni ölçer, güzelliği ölçmez.
- Ardından ilgili testleri çalıştır (`scripts/test_runtime_hygiene.py`; Draft XI için `scripts/test_draft_xi_mac.mjs`, `test_draft_xi_akici.mjs`; ana menü için `scripts/test_home_v2.cjs`).

Betik `playwright` ister. Bu ortamda önceden kuruludur. Proje kökünde `node_modules` yoksa, Playwright'ın kurulu olduğu bir klasörün `node_modules`'una geçici bir bağlantı verilir ve iş bitince silinir.

## Hangi skill ne zaman

- **frontend-design:** yeni ekranın yönü (tipografi ölçeği, düzen, tek akılda kalan öğe). Bu dosyadaki renk ve yazı tipi kararları sabittir; yaratıcılık düzende ve hiyerarşide kullanılır.
- **game-ui-frontend:** oyun alanını koruma, HUD katmanları, menüyü oyunun dünyasına bağlama.
- **emil** (animate, mobile-native, gestures…): dokunma hissi, geçişler, sheet ve kaydırma davranışı.
- **ui-ux-pro-max:** belirli bir UX ya da erişilebilirlik sorusu için (`python3 -I .claude/skills/ui-ux-pro-max/scripts/search.py "<konu>" --domain ux`). Palet ve stil önerileri alınmaz.
- **design-critique / accessibility-review:** tasarım bittikten sonra eleştiri ve denetim.
