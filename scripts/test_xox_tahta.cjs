// Futbol XOX tahta denetimi. Oyunun kendi tahta üreticisi gerçek havuz ve kurallarla çalıştırılır; her hücre için
//   · en az üç doğru cevap, ikisi tanınmış; lig koşulu boşa düşmüyor; bir tahtada en çok iki lig, · dokuz hücre dokuz ayrı oyuncuyla doldurulabiliyor mu,
//   · sayılan her doğru cevap oyunun kendi `matches` kuralını sağlıyor mu.
//   node scripts/test_xox_tahta.cjs [tahta sayısı]      varsayılan 1.500 tahta (13.500 soru); 11200 → 100.800 soru
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..'), oku = (p) => fs.readFileSync(path.join(kok, p), 'utf8'), N = Number(process.argv[2]) || 1500;
const kod = oku('side-games/football-xox/game-v2.js'), bas = kod.indexOf('  function condLabel('), son = kod.indexOf('  function reportOnlineResult(');
assert.ok(bas > 0 && son > bas, 'tahta üreticisi bulunamadı');
const ham = JSON.parse(oku('side-games/data/master/xox-players.slim.json')), RULES = JSON.parse(oku('side-games/data/master/xox-rules.json'));
const PLAYERS = ham.rows.map((r) => Object.fromEntries(ham.keys.map((k, i) => [k, r[i]])));
let tohum = 20270101; const rng = () => { tohum = (tohum + 0x6d2b79f5) >>> 0; let t = tohum; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const M = Object.create(Math); M.random = rng;
const c = vm.createContext({ PLAYERS, RULES, SEARCH_ROWS: [], norm: (s) => String(s), setTimeout, Set, Map, Math: M, console, CONDITION_IDS: new Map(), PAIR_CACHE: new Map() });
vm.runInContext(kod.slice(bas, son) + '\n;globalThis.API={buildIndexes,generateChallenge,validPair,matches,conditionKey,allConditions,known:()=>KNOWN_IDS,ids:(c)=>CONDITION_IDS.get(conditionKey(c)),newGame};', c);

(async () => {
  const A = c.API; await A.buildIndexes(); const bilinen = A.known(), BY = new Map(PLAYERS.map((p) => [p.id, p]));
  const hucre = new Map(), tahta = new Set(), tur = {}, kac = []; let ayni = 0;
  const incele = (a, b) => {
    const k = [A.conditionKey(a), A.conditionKey(b)].sort().join('|'); if (hucre.has(k)) return hucre.get(k);
    const x = A.ids(a), y = A.ids(b), uyan = [...x].filter((id) => y.has(id)), tan = uyan.filter((id) => bilinen.has(id));
    assert.ok(tan.length >= 2 && uyan.length >= 3, `${k}: yalnız ${uyan.length} cevap, ${tan.length} tanınmış`);
    for (const id of uyan) assert.ok(A.matches(BY.get(id), a) && A.matches(BY.get(id), b), `${k}: ${BY.get(id).name} kurala uymuyor`);
    const kulup = a.type === 'club' ? x : b.type === 'club' ? y : null;
    if (kulup && (a.type === 'league' || b.type === 'league')) assert.ok(uyan.length < kulup.size * 0.9, `${k}: lig koşulu boşa düşüyor`);
    const v = { tan, n: uyan.length }; hucre.set(k, v); return v;
  };
  for (let i = 0; i < N; i++) {
    const { rows, cols } = A.generateChallenge(), h = rows.flatMap((r) => cols.map((s) => incele(r, s)));
    assert.equal(new Set([...rows, ...cols].map(A.conditionKey)).size, 6, 'aynı koşul iki kez'); assert.ok([...rows, ...cols].filter((s) => s.type === 'league').length <= 2, 'bir tahtada en çok iki lig');
    // dokuz hücre, dokuz ayrı tanınmış oyuncu: ikili eşleştirme (bir oyuncu tahtada bir kez kullanılabilir)
    const kim = new Map(), yer = (k, gor) => h[k].tan.slice(0, 60).some((id) => { if (gor.has(id)) return false; gor.add(id); if (!kim.has(id) || yer(kim.get(id), gor)) { kim.set(id, k); return true; } return false; });
    for (let k = 0; k < 9; k++) assert.ok(yer(k, new Set()), 'tahta doldurulamıyor: ' + JSON.stringify({ rows, cols }));
    const anahtar = [...rows.map(A.conditionKey).sort(), '×', ...cols.map(A.conditionKey).sort()].join(','); if (tahta.has(anahtar)) ayni++; tahta.add(anahtar);
    for (const s of [...rows, ...cols]) tur[s.type] = (tur[s.type] || 0) + 1; for (const x of h) kac.push(x.tan.length);
  }
  const kosul = A.allConditions(), hic = kosul.filter((x) => !kosul.some((y) => A.validPair(x, y)));
  assert.equal(hic.length, 0, 'hiçbir hücrede çıkamayan koşul: ' + hic.map(A.conditionKey).join(', '));
  assert.ok(ayni <= N * 0.01, 'tahtalar fazla tekrar ediyor: ' + ayni);
  assert.ok(A.newGame().turn !== A.newGame().turn, 'yeni tahtada başlayan oyuncu değişmeli');
  kac.sort((a, b) => a - b); const y = (v) => ((100 * v) / (6 * N)).toFixed(0);
  console.log(`Futbol XOX: ${N} tahta, ${kac.length} soru, ${hucre.size} farklı hücre. Tanınmış cevap: en az ${kac[0]}, ortanca ${kac[kac.length >> 1]}. Koşullar: kulüp %${y(tur.club)}, ülke %${y(tur.nationality)}, lig %${y(tur.league)}. Aynı tahta ${ayni}.`);
})().catch((e) => { console.error(e); process.exit(1); });
