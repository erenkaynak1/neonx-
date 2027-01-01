/* NEON XI: futbolcu adı araması. Futbol XOX, EN 11 ve Kariyer İkizi aynı kuralları kullanır, bir ad bir oyunda bulunup
   ötekinde bulunamaz olmasın diye.
     NeonSearch.norm('Ødegaard')            → 'odegaard'   (aksan, ı/İ, ø ł đ æ ß, tire, kesme fark etmez)
     NeonSearch.rank(ad, sorgu)             → 3 tam ad · 2 her kelime adda bir kelimenin başı · 1 içinde geçiyor · 0 yok
     NeonSearch.find(satırlar, sorgu, {…})  → en iyi eşleşenler (kelime başı eşleşmesi önce, tanınırlık sırasıyla)
   `rank` ve `find`, `norm` ile sadeleştirilmiş adlarla çalışır (her tuşta 40.000 ad yeniden sadeleştirilmesin). */
(function (kok) {
  'use strict';
  const HARF = { 'ı': 'i', 'ø': 'o', 'ł': 'l', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'æ': 'ae', 'œ': 'oe', 'ß': 'ss', 'ə': 'e' };
  const norm = (s) => {
    const ad = String(s == null ? '' : s);
    // adların çoğu düz harflidir ve açılışta on binlercesi sadeleştirilir: aynı sonuç, daha kısa yoldan
    if (/^[A-Za-z]+(?: [A-Za-z]+)*$/.test(ad)) return ad.toLowerCase();
    return ad.toLocaleLowerCase('tr-TR').replace(/[ıøłđðþæœßə]/g, (h) => HARF[h])
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’‘`´ʼ.]/g, '').replace(/[\s\-\u2010-\u2015_/(),]+/g, ' ').trim();
  };
  function rank(ad, sorgu) {
    if (!sorgu || !ad) return 0;
    if (ad === sorgu) return 3;
    if (ad.startsWith(sorgu) || ad.includes(' ' + sorgu)) return 2;
    if (sorgu.includes(' ')) {                       // 'son heung min' = Heung-min Son, 'ronaldo cris' = Cristiano Ronaldo
      const adda = ' ' + ad;
      return sorgu.split(' ').every((k) => adda.includes(' ' + k)) ? 2 : ad.includes(sorgu) ? 1 : 0;
    }
    return ad.includes(sorgu) ? 1 : 0;
  }
  const bitisik = (s) => s.replace(/ /g, '');
  function find(satirlar, sorgu, secenek) {
    const o = secenek || {}, ad = o.name || ((r) => r.name), taninma = o.score || (() => 0), sinir = o.limit || 14, q = norm(sorgu);
    if (!q) return [];
    let bulunan = [];
    for (const r of satirlar) { const p = rank(ad(r), q); if (p) bulunan.push([p, Number(taninma(r)) || 0, r]); }
    // hiç sonuç yoksa boşluksuz yazım: 'saintmaximin', 'heungmin', 'vandijk'
    if (!bulunan.length && q.length >= 4) { const b = bitisik(q); for (const r of satirlar) if (bitisik(ad(r)).includes(b)) bulunan.push([1, Number(taninma(r)) || 0, r]); }
    // Tanınırlık sırası (0–750). Tam ad 150 puan öne geçer: 'alex' → önce Alex, ama 'ronaldo' → Cristiano da ilk sıralarda
    const deger = (x) => x[1] + (x[0] === 3 ? 150 : 0);
    bulunan.sort((a, b) => (b[0] > 1) - (a[0] > 1) || deger(b) - deger(a));
    // Tam adı yazılan oyuncu sıra kesilince listeden düşmez (havuzda 20'den çok 'Paulinho' var)
    return bulunan.slice(0, sinir).concat(bulunan.slice(sinir).filter((x) => x[0] === 3).slice(0, 30)).map((x) => x[2]);
  }
  kok.NeonSearch = { norm, rank, find };
})(typeof window === 'undefined' ? globalThis : window);
