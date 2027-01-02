/* NEON XI: oyuncu havuzu okuyucu. Dosya {"keys":[…],"rows":[…]} biçimindedir: alan adları bir kez, her metin satırında
   birkaç yüz oyuncu (scripts/build_side_slim.py). Dosya indikçe satır satır çözülür ve ekrana sık sık sıra verilir; tek
   parça çözüm orta sınıf telefonda ekranı yarım saniyeden uzun kilitliyordu.
     loadPlayerRows(url, { cache, each })   each(oyuncu): her oyuncu için bir kez, aynı parçanın içinde */
window.loadPlayerRows = async function loadPlayerRows(url, options) {
  const o = options || {}, DILIM = 8;                       // ekrana sıra vermeden en çok bu kadar ms çalışılır
  const response = await fetch(url, {cache: o.cache || 'no-cache'});
  if (!response.ok) throw new Error('Oyuncu havuzu yüklenemedi');
  const sira = typeof MessageChannel === 'function'
    ? () => new Promise(devam => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); devam(); }; c.port2.postMessage(0); })
    : () => new Promise(devam => setTimeout(devam, 0));
  let bas = performance.now(), keys = null, son = false;   // son: dosyanın bitiş işareti okundu
  const players = [];
  const baslik = k => {
    if (!Array.isArray(k) || !k.includes('id') || !(k.includes('name') || k.includes('n')) || !k.every(a => /^[a-z][a-zA-Z_]*$/.test(a))) throw new Error('Oyuncu havuzu biçimi');
    keys = k;
  };
  const ekle = async rows => {
    if (!Array.isArray(rows)) throw new Error('Oyuncu havuzu biçimi');
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], player = {};
      if (!Array.isArray(row) || row.length !== keys.length) throw new Error('Oyuncu alanları');
      for (let j = 0; j < keys.length; j++) if (row[j] != null) player[keys[j]] = row[j];
      if (o.each) o.each(player);
      players.push(player);
      if (i % 128 === 127 && performance.now() - bas >= DILIM) { await sira(); bas = performance.now(); }
    }
  };
  const butun = async d => { baslik(d.keys); await ekle(d.rows); son = true; };
  const satir = async s => {
    if (!s) return;
    if (s === ']}') { son = true; return; }
    if (keys) return ekle(JSON.parse('[' + (s.endsWith(',') ? s.slice(0, -1) : s) + ']'));
    if (s.endsWith('"rows":[')) return baslik(JSON.parse(s + ']}').keys);
    return butun(JSON.parse(s));                             // satırlara bölünmemiş eski dosya
  };
  if (response.body && typeof TextDecoder === 'function') {
    const okuyucu = response.body.getReader(), cozucu = new TextDecoder();
    let yarim = [];                                          // satır sonu henüz gelmemiş metin
    for (let bitti = false; !bitti;) {
      const p = await okuyucu.read(); bitti = p.done; bas = performance.now();
      const metin = p.value ? cozucu.decode(p.value, {stream: true}) : cozucu.decode();
      if (!metin.includes('\n')) { yarim.push(metin); continue; }
      const satirlar = (yarim.join('') + metin).split('\n'); yarim = [satirlar.pop()];
      for (const s of satirlar) await satir(s);
    }
    await satir(yarim.join('').trim());
  } else await butun(await response.json());
  if (!players.length || !son) throw new Error('Oyuncu havuzu eksik');   // satır sonunda kesilmiş dosya da hatasız okunurdu: oyun oyuncuların yarısıyla açılır, doğru cevap bulunmazdı
  return players;
};
