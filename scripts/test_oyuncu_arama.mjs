// Futbolcu araması (side-games/player-search-v1.js): XOX, EN 11 ve Kariyer İkizi aynı kuralları kullanır.
// En tanınan 800 oyuncu (ya da komutta verilen sayı) altı yazım biçiminde ve tek adlı bütün oyuncular tam adıyla gerçek havuzda aranır.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../side-games/player-search-v1.js';
const ADET = Number(process.argv[2]) || 800;
const { norm, rank, find } = globalThis.NeonSearch, R = new URL('../side-games/', import.meta.url), oku = (p) => readFileSync(new URL(p, R), 'utf8');

for (const [a, b] of [['Mauro Icardi', 'mauro icardi'], ['İBRAHİM', 'ibrahim'], ['Martin Ødegaard', 'martin odegaard'], ['Łukasz Piszczek', 'lukasz piszczek'], ['Đorđe', 'dorde'], ['Hákon Þór', 'hakon thor'],
  ["N'Golo Kanté", 'ngolo kante'], ['Allan Saint-Maximin', 'allan saint maximin'], ['Heung-min Son', 'heung min son'], ['Vinícius Jr.', 'vinicius jr'], [null, '']]) assert.equal(norm(a), b);
assert.equal(rank('alex', 'alex'), 3); assert.equal(rank('alex teixeira', 'alex'), 2); assert.equal(rank('mauro icardi', 'icardi'), 2);
assert.equal(rank('heung min son', 'son heung min'), 2); assert.equal(rank('cristiano ronaldo', 'ronaldo cris'), 2); assert.equal(rank('ricardinho', 'icardi'), 1); assert.equal(rank('ricardinho', 'mauro'), 0);

const ham = JSON.parse(oku('data/master/xox-players.slim.json')), havuz = Array.isArray(ham) ? ham : ham.rows.map((r) => Object.fromEntries(ham.keys.map((k, i) => [k, r[i]])));
const tan = (p) => Number(p.recognition_score ?? p.recognitionScore ?? 0), satir = havuz.filter((p) => p.id && p.name).map((p) => ({ p, name: norm(p.name) }));
const bul = (q) => find(satir, q, { score: (r) => tan(r.p) }).map((r) => r.p.id);
const unlu = satir.slice().sort((a, b) => tan(b.p) - tan(a.p)).slice(0, ADET), ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const BICIM = {
  'göründüğü gibi': (n) => n, 'küçük harfle': (n) => n.toLowerCase(), 'büyük harfle': (n) => n.toUpperCase(), 'aksansız küçük': (n) => ascii(n.toLowerCase()).replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/æ/g, 'ae').replace(/ı/g, 'i'),
  'tire ve kesme yazılmadan': (n) => n.replace(/[-'’]/g, ''), 'önce soyadı': (n) => { const k = n.split(' '); return k.length < 2 ? n : [k[k.length - 1], ...k.slice(0, -1)].join(' '); },
};
for (const [ad, f] of Object.entries(BICIM)) {
  const yok = unlu.filter((r) => !bul(f(r.p.name)).includes(r.p.id));
  assert.ok(yok.length <= 4, `${ad}: ${yok.length} tanınmış oyuncu bulunamadı: ` + yok.slice(0, 8).map((r) => r.p.name).join(', '));
}
const tekAd = satir.filter((r) => !r.name.includes(' ')), kayip = tekAd.filter((r) => !bul(r.p.name).includes(r.p.id));
assert.ok(kayip.length <= tekAd.length * 0.005, `tam adı yazılınca çıkmayan tek adlı oyuncu: ${kayip.length}/${tekAd.length} ` + kayip.slice(0, 8).map((r) => r.p.name).join(', '));
for (const [q, ad] of [['icardi', 'Mauro Icardi'], ['iniesta', 'Andrés Iniesta'], ['odegaard', 'Martin Ødegaard'], ['ngolo', "N'Golo Kanté"], ['ronaldo', 'Cristiano Ronaldo']]) assert.ok(find(satir, q, { score: (r) => tan(r.p) }).slice(0, 5).some((r) => r.p.name === ad), `"${q}" → ${ad} ilk beşte olmalı`);

const bas = performance.now(); for (const q of ['s', 'silva', 'son heung min', 'yokboylebiri']) for (let i = 0; i < 5; i++) bul(q);
const ms = (performance.now() - bas) / 20; assert.ok(ms < 120, `arama yavaş: ${ms.toFixed(0)} ms`);

// oyunlar bu modülü yüklüyor ve kendi kopyalarını tutmuyor
for (const [html, kod] of [['football-xox/index.html', 'football-xox/game-v2.js'], ['en11/index.html', 'en11/index.html'], ['career-twin/index.html', 'career-twin/game.js']]) {
  assert.match(oku(html), /player-search-v1\.js/, html); assert.match(oku(kod), /NeonSearch\.norm/, kod);
}
assert.ok(oku('football-xox/index.html').indexOf('player-search-v1.js') < oku('football-xox/index.html').indexOf('game-v2.js'));
console.log(`Futbolcu araması: ${satir.length} ad, ${ADET} tanınmış oyuncu × 6 yazım biçimi, ${tekAd.length} tek adlı oyuncu (${kayip.length} kayıp), ortalama ${ms.toFixed(1)} ms.`);
