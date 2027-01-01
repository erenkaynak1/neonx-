# Görev 3: "Soruyu değiştir" hakkı (EN 11, tek telefon ve online)

> Bu dosya bir uygulama görevidir. Kodu bu dosyadaki plana göre bu dalda (`feat/soruyu-degistir`) yaz.

## Sorun (Eren'in sözleriyle)

Oyuncu gelen soruyu sevmezse (ör. "Dünya Kupası'nda en iyi 11") şu an maçtan çıkıp lobiye dönmek zorunda kalıyor. Tek oyunculu modda da çok oyunculu modda da bunun yerine soruyu değiştirebilmeli.

> **1 Ocak 2027 güncellemesi:** `main`'de hâlâ yapılmadı. EN 11'in maç ekranı 30 Aralık'ta (#330) yeni tasarıma geçti: soru artık `renderGame()` içindeki `section.gorev` ("Maç görevi") bloğunda, başlık `.gorevUst h2` ve hedef çipi `goalChip(g)`. Eski `paramBadge` yok; düğmeyi `.gorevUst` içine koy. Kariyer sayıları artık `side-games/shared-career-v1.js` ile yazılıyor; yeni soru seçilince bu değerlerin hazır olduğunu (`metricReady`) yeniden kontrol et.

## Kodda görülenler (main, 9fc88e9; işlev adları e45fd9e'de de aynı)

- Soru = EN 11'deki **metrik**. `side-games/en11/index.html`:
  - `METRICS` dizisi soruları tanımlıyor (ör. `worldCups` "Dünya Kupası kadrosu", `careerAssists`, `careerGoals`...).
  - `pickRandomMetric()` maç başında rastgele bir metrik seçiyor; %40 ihtimalle hedef maçı (`direction:'target'`, `S.target`).
  - `startLocal()` (TEK TELEFON) ve `startOnlineGame()` (yalnızca host çalıştırır, sonra `broadcastGame()`) `makeGame(...)` ile maçı kuruyor.
  - Online mesajlar: host `bindHost` içinde `join`, `pick`, `rematch` işliyor; misafir `bindGuest` içinde `reject`, `lobby`, `game` işliyor. Bağlantı `social/party-match-broker-v1.js` ve Firebase peer katmanı üzerinden (PeerJS uyumlu `S.conn.send`).
  - Oyun ekranı `renderGame()`; soru `section.gorev` içinde (`.gorevUst h2`). Soruyu değiştirmenin tek yolu şu an menüye dönmek.

## Tasarım

### Ortak kurallar
- Düğme: oyun ekranında `.gorevUst` içinde, başlığın yanında **"SORUYU DEĞİŞTİR"** (kalan hak sayısıyla, ör. "SORUYU DEĞİŞTİR · 2").
- Yalnızca **ilk seçim yapılmadan önce** kullanılabilir (`g.turnIndex===0 && g.used.length===0`). İlk oyuncu seçildikten sonra düğme gizlenir. Böylece kimse kadrosunu görüp soruyu kendi lehine çeviremez.
- Yeni soru, bu maçta daha önce gelmiş sorulardan (ve hedef maçında aynı metrik+hedef ikilisinden) farklı olmalı. `pickRandomMetric()`'e "hariç tutulacaklar" parametresi ekle; uygun soru kalmazsa düğmeyi pasif yap.
- Değişince kısa bir geçiş efekti (`window.NXFX` mevcut) ve "Soru değişti: …" bildirimi. Sıra (kim önce seçer) aynı kalır.
- Rövanşta (`rematch`) haklar yenilenir.

### TEK TELEFON (`S.mode==='local'`)
- Maç başına **2 hak**, iki oyuncunun ortak hakkı. Dokununca onay sormadan değişir.

### ONLINE / RAKİP ARA / PARTİ (`S.mode==='online'`)
- Maç başına **2 değişiklik**.
- Oy mantığı: bir oyuncu düğmeye basınca rakibe "Rakip soruyu değiştirmek istiyor · KABUL / REDDET" çıkar. **İki oyuncu da isterse** soru değişir. 10 saniyede cevap yoksa istek düşer ("reddedildi" sayılır, hak harcanmaz).
- Rakip de aynı anda basmışsa (iki istek çakışırsa) doğrudan değişir.
- Yetki host'ta: soruyu yalnızca host seçer (`pickRandomMetric` + `makeGame`), sonra `broadcastGame()`.
- Yeni mesaj tipleri (öneri):
  - misafir → host: `{type:'rerollRequest'}`, `{type:'rerollVote', accept:true|false}`
  - host → misafir: `{type:'rerollAsk'}` (host isteyince), `{type:'rerollResult', changed:true|false}` ve değiştiyse yeni `{type:'game', game}`
- Durum `S.game` içinde tutulsun ki kopma/yeniden bağlanmada iki taraf aynı görsün: `g.rerollsLeft`, `g.seenMetrics` (dizi), `g.rerollPending` (`null | {from:0|1, at:timestamp}`).
- Gelen mesajları doğrula (`typeof m==='object'`, tipler, `phase==='draft'`, `turnIndex===0`, kalan hak > 0); doğrulanmayan mesajı yok say. Kullanıcıdan gelen metni HTML'e koyarken mevcut `esc()` kullan.

### Diğer oyunlar
- Eren'in örneği EN 11'deki `worldCups` sorusu. Saha Fethi (`side-games/fethet/`) ve Higher or Lower (`side-games/higher-lower/`) da soru/istatistik tabanlı; bu PR yalnızca EN 11'i kapsar. Aynı desen sonra onlara taşınabilir, PR açıklamasında not et.

## Uygulama adımları
1. `pickRandomMetric(exclude)` ve maç durumuna `rerollsLeft`, `seenMetrics`, `rerollPending` ekle (`makeGame`).
2. `renderGame()`'e düğme + online için onay paneli.
3. Yerel mod: `rerollLocal()`.
4. Online: host ve misafir mesaj işleyicileri (`bindHost`, `bindGuest`), zaman aşımı.
5. `side-games/how-to-play.html` EN 11 bölümüne bir cümle: "Soruyu beğenmezsen ilk seçimden önce değiştirebilirsin (maç başına 2 hak; online'da iki oyuncu da kabul etmeli)."
6. Test: `scripts/` altına `test_en11_reroll.mjs` (veya mevcut bir EN 11 testi varsa ona ekle). En az şu durumlar: yerel 2 hak sonra pasif; ilk seçimden sonra gizli; aynı soru tekrar gelmiyor; online tek taraf isteyince değişmiyor, iki taraf isteyince değişiyor; zaman aşımında hak harcanmıyor; geçersiz/erken mesaj yok sayılıyor.

## Kabul ölçütleri
- TEK TELEFON'da oyuncu lobiye dönmeden soruyu 2 kez değiştirebiliyor.
- Online'da soru yalnızca iki oyuncu da isterse değişiyor ve iki ekranda da aynı yeni soru görünüyor.
- İlk oyuncu seçildikten sonra değiştirme yok.
- Hiçbir durumda maç bozulmuyor, bağlantı kopmuyor, sıra karışmıyor.
- Ana menü yapısı ve `CLAUDE.md`'deki yan oyun menü kuralları değişmiyor.
- Mevcut CI testleri ve yeni test geçiyor.

## Kapsam dışı
- Soru listesinin (metriklerin) içeriği ve istatistik tanımları (bkz. Görev 2).
- Diğer yan oyunlar.
