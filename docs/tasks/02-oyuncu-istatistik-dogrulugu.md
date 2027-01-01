# Görev 2: Oyuncu istatistiklerinin doğruluğu, kalan işler

> Bu dosya bir uygulama görevidir. Kodu bu dalda (`data/oyuncu-istatistik-dogrulama`) yaz.
>
> **1 Ocak 2027 güncellemesi:** Bu görevin asıl işi 28–31 Aralık'ta ayrı PR'larla `main`'e girdi ve ilk plandan **farklı bir tanım** seçildi. Bu dosyanın eski sürümündeki plan (lig toplamı, FBref'ten elle doğrulama, ilk 100 CSV'si) artık geçerli değil; onu uygulama. Aşağıda yalnızca kalanlar var.
>
> Oyuncu puanlarına/reytinglerine dokunma (Eren'in 16 Aralık 2026 kararı).

## Zaten yapıldı (main, e45fd9e'ye kadar)

- **#313** Kariyer verileri için kaynak denetimi (`scripts/reconcile_career.py`).
- **#332** Yan oyunlar için ortak tam kariyer verisi: `side-games/data/master/career-v1/` (40.566 oyuncu) ve `side-games/shared-career-v1.js`. Kapsam: **tüm resmî kulüp turnuvaları, millî takım hariç**, tüm kariyer. EN 11, Higher or Lower ve Kariyer İkizi çalışırken eski kapsamlı gol, asist, maç ve kart alanlarını siler, bu değerleri yazar. Oyunun eski sayısı tam kariyer sayısından büyükse (eksik kapsam belirtisi) değer gösterilmez.
  - Örnek (career-v1): Beckham asist 226, Ronaldo gol 846, Messi gol 817. Beckham'ın eski "2 asist" sorunu bu katmanla kalktı.
- **#335** Oyuncu verisi doğrulama motoru (`scripts/oyuncu_verisi/`, `docs/OYUNCU_VERISI_DOGRULAMA.md`): 34 kural, alan bazında güven puanı, 5.479 kanıtlı düzeltme, kötü güncellemeyi durduran karşılaştırma.
- EN 11 soru etiketleri yeni tanımla uyumlu: "Tüm resmî kulüp turnuvalarında kariyer golleri (millî takım hariç)" vb.

## Kalanlar

1. **"Nasıl oynanır" metni eski:** `side-games/how-to-play.html` EN 11 "SORULAR" bölümü hâlâ "lig golü ve maçı" ve "Kart ve asist sayıları 2012/13 sezonundan bu yanaki resmî kulüp maçlarına göredir" diyor. Yeni tanımla değiştir: gol, asist, maç ve kartlar tüm kariyer boyunca resmî kulüp turnuvalarından (millî takım hariç). Veri bir oyuncu için eksikse o oyuncunun o soruda seçilemediğini de bir cümleyle yaz.
2. **İncelemede bekleyenler:** `career-v1/manifest.json` sayımlarında `identity_review` (27) ve `source_review` (2) kayıtları var. Bunları listeleyen küçük bir betik yaz (`scripts/` altında, yalnız standart kütüphane), çıktıyı PR açıklamasına koy. Düzeltme yapma; karar Eren'in.
3. **Test:** `how-to-play.html` metninde "2012/13" geçmediğini ve EN 11 `METRICS` etiketlerinin kapsamıyla uyuştuğunu kontrol eden küçük bir test ekle ve CI'daki mevcut test listesine koy.

## Kabul ölçütleri
- "Nasıl oynanır" metni EN 11 ve Higher or Lower'daki etiketlerle aynı tanımı söylüyor.
- İncelemede bekleyen 29 kayıt listesi PR açıklamasında.
- Oyuncu değerleri ve puanlar değişmedi; CI yeşil.
