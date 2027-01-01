# Görev 1: Android akıcılığı — kodda kalan iş yok

> **1 Ocak 2027 (öğleden önce) güncellemesi:** Bu görevin bütün kod işleri `main`'e girdi. ChatGPT'ye verilecek bir iş kalmadı; **bu dosyaya göre kod yazma.**

## Nerede yapıldı

- **22 Aralık (#283, #284, #278, #274–#276, #280):** ana sayfa 1 MB'lık eski oyun yerine 87 KB'lık `neon-shell.html`'i yüklüyor, eski yamalar ve kullanılmayan dosyalar silindi.
- **27 Aralık (#306):** Futbol XOX ince dosya ve parça parça çözümleme; EN 11 mevki dosyalarını maçtan önce yüklüyor.
- **1 Ocak (#342, #339, #344):** EN 11 ince dosyaları (`players-*.slim.json`, toplam ~9 MB), satır satır çözülen havuz, aramada 120 ms bekleme, sayfalar arası 0,18 sn solma (`@view-transition`, her sayfanın `<head>` başında), karta dokununca önceden indirme (web), menülerin veriyi beklememesi, Google Fonts isteklerinin kaldırılması, uygulama paketi 89,3 → 36,6 MB, geri tuşu ve arka planda ses, ölü kod temizliği. Ölçümler `docs/ANDROID_PERFORMANS.md`'de (EN 11 indirilen veri 31,2 → 9,6 MB, maç hazır 3.397 → 1.246 ms).

## Kalan tek şey (kod değil, telefonda deneme)

`docs/ANDROID_PERFORMANS.md` ölçümlerin masaüstü Chrome'da telefon profiliyle yapıldığını, **gerçek bir Android telefonda denenmediğini** söylüyor. Yeni sürümden önce bir telefonda:
- ana menü ↔ EN 11 ↔ Futbol XOX geçişlerinde takılma var mı,
- isim kutusuna "ğışöü" yazılıyor mu,
- oyun içinde geri tuşu bir önceki sayfaya dönüyor mu,
- maç sırasında uygulama arkaya alınıp geri gelince ses ve oyun devam ediyor mu.

Bir sorun çıkarsa ayrıntısıyla yeni bir görev açılır.
