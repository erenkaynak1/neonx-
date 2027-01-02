// RE:VERSE tahmin denetimi: oyunun kendi eşleştirme kodu gerçek ad listesiyle çalıştırılır.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..', 'side-games/reverse-xi/'), src = fs.readFileSync(kok + 'reverse-xi.js', 'utf8'), data = JSON.parse(fs.readFileSync(kok + 'data/names.json', 'utf8'));
const c = vm.createContext({ window: {}, document: { currentScript: { src: 'http://x/a.js' } }, location: { href: 'http://x/' }, URL, fetch: async () => ({ json: async () => data }), console, performance });
vm.runInContext(fs.readFileSync(kok + 'name-match-v1.js', 'utf8'), c);
vm.runInContext(src.slice(src.indexOf('const normalize='), src.indexOf('async function ensureAuth')) + ';globalThis.answerMatches=answerMatches;', c);
(async () => {
  await c.window.NX_NAME_MATCH.ready; const ok = (t, a) => c.answerMatches(t, a);
  for (const [t, a] of [['Messi', 'Lionel Messi'], ['Lionel Messi', 'Messi'], ['lionel messi', 'Lionel Messi'], ['Ronaldo', 'Cristiano Ronaldo'], ['ronaldo cristiano', 'Cristiano Ronaldo'], ['Mbappe', 'Kylian Mbappé'], ['odegaard', 'Martin Ødegaard'],
    ['Haland', 'Erling Haaland'], ['holland', 'Erling Haaland'], ['kvara', 'Khvicha Kvaratskhelia'], ['kvaratshelia', 'Khvicha Kvaratskhelia'], ['levandovski', 'Robert Lewandowski'], ['ibrahimoviç', 'Zlatan Ibrahimović'], ['ICARDI', 'Mauro Icardi'], ['de bruyne', 'Kevin De Bruyne'], ['Vinicius', 'Vinícius Júnior'],
    // kulaktan yazılanlar, kısaltmalar ve lakaplar
    ['Neymar Jr', 'Neymar'], ['Neymar Junior', 'Neymar'], ['Vinicius Jr', 'Vinicius Junior'], ['Rodrigo', 'Rodrygo'], ['Rafinha', 'Raphinha'], ['Tiago Silva', 'Thiago Silva'], ['Ibra', 'Zlatan Ibrahimović'], ['Lewa', 'Robert Lewandowski'], ['Auba', 'Pierre-Emerick Aubameyang'],
    ['Khvicha Kvara', 'Khvicha Kvaratskhelia'], ['Son', 'Heung-min Son'], ['Kros', 'Toni Kroos'], ['Leo Messi', 'Lionel Messi'], ['Kun Aguero', 'Sergio Agüero'], ['Xavi Hernandez', 'Xavi'], ['Ronaldinho Gaucho', 'Ronaldinho'], ['Mo Salah', 'Mohamed Salah']]) assert.ok(ok(t, a), `"${t}" ${a} için doğru sayılmalı`);
  for (const [t, a] of [['Rivaldo', 'Ronaldo'], ['Pedri', 'Rodri'], ['Rodri', 'Pedri'], ['Cristiano Ronaldo', 'Ronaldo'], ['naldo', 'Cristiano Ronaldo'], ['Silva', 'Lionel Messi'], ['', 'Messi'], ['leo', 'Lionel Messi'], ['Luis Suárez', 'Luis Figo'], ['Mandzukic', 'Lukaku'], ['Pepe Reina', 'Pepe'], ['Arda Turan', 'Arda Güler'], ['Kane', 'Sadio Mané'], ['Arda Kaya', 'Arda Güler'], ['van', 'Virgil van Dijk']]) assert.ok(!ok(t, a), `"${t}" ${a} için yanlış sayılmalı`);
  // listede: herkes kendi adı ve soyadıyla bulunur; başka bir tanınmış futbolcunun tam adı hiç kimsenin cevabı sayılmaz (ad kapsaması dışında)
  const unlu = data.names.slice(0, 700).map((x) => x[0]); let yanlis = [];
  for (const a of unlu) { assert.ok(ok(a, a), a); const s = a.split(/\s+/).pop(); if (s.length >= 4) assert.ok(ok(s, a), `soyadı kabul edilmeli: ${s} → ${a}`); }
  for (let i = 0; i < unlu.length; i += 3) for (let j = 1; j < unlu.length; j += 5) { const x = unlu[i], y = unlu[j]; if (x === y) continue; const w = (s) => s.toLowerCase().split(/[\s-]+/); if (ok(x, y) && !w(x).every((k) => w(y).includes(k))) yanlis.push(`${x} → ${y}`); }
  assert.deepEqual(yanlis, [], 'başka futbolcunun adı doğru sayılıyor');
  // soyadının ilk dört harfi ("Ibra", "Lewa") ve ad + ilk beş harf yeter; yalnızca başka bir futbolcunun adı olan kısaltmalar ("Beck") kabul edilmez
  const uzun = unlu.filter((x) => x.includes(' ') && x.split(/\s+/).pop().length >= 8), kisa = uzun.filter((x) => ok(x.split(/\s+/).pop().slice(0, 4), x)), orta = uzun.filter((x) => ok(`${x.split(/\s+/)[0]} ${x.split(/\s+/).pop().slice(0, 5)}`, x));
  assert.ok(kisa.length >= uzun.length * 0.9, `soyadının ilk dört harfi: ${kisa.length}/${uzun.length}`); assert.ok(orta.length >= uzun.length * 0.98, `ad ve soyadının ilk beş harfi: ${orta.length}/${uzun.length}`);
  // tanınmış bir soyadı, adında o sözcük geçmeyen hiç kimsenin cevabı sayılmaz
  const soyad = [...new Set(unlu.slice(0, 300).map((x) => x.split(/[\s-]+/).pop()))], kacan = [];
  for (const x of soyad) for (const y of unlu.slice(0, 300)) if (ok(x, y) && !y.toLowerCase().split(/[\s-]+/).some((k) => k === x.toLowerCase())) kacan.push(`${x} → ${y}`);
  const ayni = kacan.filter((k) => { const [x, y] = k.split(' → ').map((s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()); return !y.split(/[\s-]+/).some((w) => w === x); });
  assert.deepEqual(ayni, [], 'başka futbolcunun soyadı doğru sayılıyor');
  // öneriler: kestirmeli arama, bütün adları tek tek karşılaştıran yalın hesapla aynı sonucu verir
  const ns = fs.readFileSync(kok + 'name-match-v1.js', 'utf8'), al = (ad) => ns.match(new RegExp(`  (?:const ${ad} = [^\\n]*|function ${ad}\\([\\s\\S]*?\\n  \\})`))[0], { trKey, foreignKey, tidy } = c.window.NX_NAME_MATCH._keys;
  const { jw, sk } = new Function(al('skeleton') + '\n' + al('jaroWinkler') + '\nreturn { jw: jaroWinkler, sk: skeleton }')(), sim = (x, y) => 0.55 * jw(x, y) + 0.45 * jw(sk(x), sk(y));
  const yalin = (q) => { const H = [...new Set([tidy(trKey(q)), tidy(foreignKey(q))].filter(Boolean))], fame = H.every((x) => !x.includes(' ')) ? 9000 : 20000, en = new Map();
    for (const [name, rec, tr] of data.names) for (const key of new Set((tr || /[ğşıçöüİ]/.test(name) ? [trKey(name)] : /ch/i.test(name) ? ['C', 'S', 'k'].map((v) => foreignKey(name, v)) : [foreignKey(name)]).map(tidy))) {
      const w = key.split(' '), ilk = w[0], son = w.slice(1).join(' '), sw = w[w.length - 1]; let b = 0;
      for (const h of H) { b = Math.max(b, sim(h, key)); if (!h.includes(' ')) { b = Math.max(b, sim(h, sw) - 0.02); if (son) b = Math.max(b, sim(h, son) - 0.02, sim(h, ilk) - 0.04); } else if (son) b = Math.max(b, sim(h, ilk + ' ' + sw) - 0.01, sim(h, son) - 0.02); }
      const s = b + Math.min(rec || 0, 800) / fame; if (s > 0.72 && s > (en.get(name) || 0)) en.set(name, s); }
    return [...en.values()].sort((a, b) => b - a).slice(0, 3).map((x) => Math.round(x * 1000) / 1000); };
  const sorgu = ['ırling holand', 'kilyan embape', 'cud belingım', 'pedri', 'messi', 'zlatan ibrahimoviç', 'hakan çalhanoğlu', 'vinisyus', 'ronaldo', 'kevin dö bruyne', 'şava', 'ngolo kante', 'mudrik', 'luka modriç', 'xyzxyz'];
  c.window.NX_NAME_MATCH.suggest('ısınma'); const t0 = performance.now(); const hizli = sorgu.map((q) => c.window.NX_NAME_MATCH.suggest(q, 3)), ms = (performance.now() - t0) / sorgu.length;
  sorgu.forEach((q, i) => assert.equal(JSON.stringify(hizli[i].map((x) => x.score)), JSON.stringify(yalin(q)), `öneri farklı: ${q}`));
  console.log(`RE:VERSE öneri: ${sorgu.length} sorgu yalın hesapla aynı, ortalama ${ms.toFixed(0)} ms.`);
  console.log(`RE:VERSE tahmin: 48 örnek, ${unlu.length} tanınmış futbolcu ve yaklaşık ${Math.round((unlu.length / 3) * (unlu.length / 5)).toLocaleString('tr-TR')} ad çifti denetlendi.`);
})().catch((e) => { console.error(e); process.exit(1); });
