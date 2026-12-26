# Görev 1: Android akıcılığı, kalan işler

> Bu dosya bir uygulama görevidir. Kodu bu dosyadaki plana göre bu dalda (`perf/android-gecis-ve-temizlik`) yaz. Tasarım ve oyun kuralları aynı kalmalı; amaç hız.
>
> **24 Aralık 2026 güncellemesi:** İlk plandaki işlerin çoğu `main`'e girdi. Bu dosya yalnızca kalanları anlatıyor. Aşağıdaki "Zaten yapıldı" bölümündekileri yeniden yapma.

## Sorun (Eren'in sözleriyle)

"Sahne geçişleri, sayfa geçişlerinde akıcılık sorununu hissediyoruz. Özellikle Android mobilde."

## Zaten yapıldı (main, e2c6e76'ya kadar)

- **#283** Ana sayfadaki eski fix scriptleri temizlendi.
- **#284** Klasik Draft ve `neon-xi-core.html` kaldırıldı. Ana sayfa artık 87 KB'lık `neon-shell.html`'i olduğu gibi yüklüyor; klasik oyunun ~25 kök dosyası ve testleri silindi. Ölçüm (commit mesajında): indirilen 5091 → 3234 KB, dosya 68 → 37, DOM 9307 → 421, menü hazır 973 → 529 ms.
- **#278** Ana sayfa 6,5 MB → 2,7 MB (WebP, menü müziği ilk dokunuşta), XOX verisi `no-cache` ile 304 dönebiliyor.
- **#274, #275, #276** Açılışta yarım ekran yok; animasyon düzeltmeleri (dokunmatik hover, reduced-motion, ölü kurallar).
- **#280** Dokunma alanları en az 44 px.
- Kök ve `side-games/` altında başka hiçbir dosyanın referans vermediği JS/CSS kalmadı (24 Aralık taraması).

Yani ilk plandaki A (ölçüm, masaüstü telefon profiliyle), B (ana sayfayı çekirdekten ayırma), C (emekli yamalar), D (kullanılmayan kod) ve F (çekirdeği bölme) bitti.

## Kalanlar

### 1. Oyun içinde büyük veri yükleme (en olası takılma kaynağı)
- **EN 11:** `side-games/en11/index.html` `loadRolePool(role)` oyuncu bir mevki yuvasına ilk dokunduğunda o mevkinin dosyasını indirip çözümlüyor: `players-attack.json` 7,9 MB, `players-defender.json` 9,0 MB, `players-midfield.json` 8,6 MB, `players-goalkeeper.json` 3,2 MB (20 bin+ satır, 19 alan). Bu maçın ortasında, ana iş parçacığında oluyor; Android'de belirgin donma beklenir.
- **Futbol XOX:** `side-games/football-xox/game-v2.js` `init()` girişte 12 MB'lık `side-games/data/master/xox-players.json`'ı (62 bin oyuncu) indirip çözümlüyor.
- Yapılacaklar:
  - Her oyun için yalnızca kullandığı alanları ve oyuncuları içeren ince dosyalar üret (ör. EN 11'de soru metrikleri + ad + id; kısa anahtarlar; tanınırlığı çok düşük ve hiçbir metriği olmayan oyuncuları çıkar). Üretimi `scripts/build_en11_pool.mjs` ve XOX'un builder'ına ekle; haftalık iş akışı aynı dosyaları üretmeye devam etsin.
  - EN 11'de dört mevki dosyasını maç başlamadan (menü/eşleşme ekranında, boşta) önceden yükle; maç ortasında indirme olmasın.
  - JSON çözümlemeyi ve arama dizinini bir Web Worker'a taşı ya da önceden hesaplanmış arama dizini üret; ana iş parçacığında 50 ms'den uzun görev kalmasın.
  - EN 11 oyuncu aramasına (`input.oninput` → `fillCandidates`) 120–150 ms debounce ekle.

### 2. Sayfalar arası geçiş
- Her oyun ayrı sayfa; ana menüden oyuna ve geri dönüş tam sayfa yüklemesi.
- `@view-transition { navigation: auto; }` ve kısa bir solma ekle (destekleyen WebView'larda; desteklemeyende davranış değişmesin). Uygulama ve yan oyun sayfalarında aynı koyu zemin (`#050708`) ilk boyamadan önce satır içi olsun.
- Ana menüde (`side-games/neon-home-v2.js`, `GAMES`) bir karta dokunulduğu ya da kart görünür olduğu anda hedef sayfayı önceden getir (`<link rel="prefetch">` veya Speculation Rules). `navigator.connection.saveData` açıksa getirme.

### 3. Gerçek Android ölçümü
- #284'teki ölçüm masaüstü tarayıcıda telefon profiliyle. Capacitor uygulamasında (`android-app/`) orta seviye bir Android telefonda (veya Android emülatöründe, 4x CPU yavaşlatmayla) ölç: ana menü açılışı, ana menü → EN 11 → mevkiye ilk dokunuş → ana menü, ana menü → Futbol XOX girişi. Uzun görevleri ve kare düşüşlerini PR açıklamasına önce/sonra tablosu olarak yaz.

## Kabul ölçütleri
- EN 11'de maç sırasında oyuncu verisi indirilmiyor; ilk yuva dokunuşunda 50 ms'den uzun ana iş parçacığı görevi yok.
- Futbol XOX girişinde indirilen veri en az yarı yarıya küçük; çözümleme ana iş parçacığını 50 ms'den uzun kilitlemiyor.
- Ana menü ↔ oyun geçişinde beyaz/boş kare yok; destekleyen WebView'da geçiş solmalı.
- Oyun sonuçları, soru metrikleri ve oyuncu değerleri değişmedi (ince dosyalar eski dosyalarla aynı değerleri veriyor; test ekle).
- Android ölçüm tablosu PR açıklamasında; CI ve Android AAB iş akışı yeşil.

## Kapsam dışı
- Oyun kuralları, sorular, istatistik tanımları (Görev 2), soruyu değiştirme (Görev 3).
- Firebase kuralları ve reklam kodu.
