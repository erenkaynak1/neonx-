// Saha Fethi denge benzetimi (tarayıcısız): soru seçimi, bot kararı, harita, komşuluk ve başlangıç üsleri oyunun kendi
// kodundan alınır; tur döngüsü oyundakiyle aynı kurallarla burada yürütülür. Denetlenenler:
//   · eşit güçte botlarda hiçbir koltuk (oyuncu sırası) ve hiçbir başlangıç üssü üstün ya da şanssız değil, · zorluk seviyeleri sıralı ve aradaki fark uçurum değil,
//   · her sorunun cevabı şıklarda, · filtre şampiyonluk sorularını silmiyor, · maç geçerli bir durumda bitiyor.
//   node scripts/test_fethet_denge.cjs [satır başına maç]     varsayılan 60 (yaklaşık 1 dakika)
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..', 'side-games/fethet/'), src = fs.readFileSync(kok + 'fethet-game-v2.js', 'utf8'), json = (p) => JSON.parse(fs.readFileSync(kok + p, 'utf8'));
const N = Number(process.argv[2]) || 60, rng = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); if (i < 0 || j < 0) throw new Error('kod değişmiş, test güncellenmeli: ' + a); return src.slice(i, j).replace(/^ {2}const /gm, '  var '); };
const satir = (a) => src.slice(src.indexOf(a), src.indexOf('\n', src.indexOf(a))).replace(/const /, 'var ');
const M = Object.create(Math); M.random = rng(20270101); const R = () => M.random();
const g = vm.createContext({ Math: M, Date, console });
vm.runInContext([satir('const LEVEL = { easy'), satir('const T_MC'), satir('const START_VILLAGES'), 'var rnd=(a,b)=>a+Math.random()*(b-a);var pickOne=arr=>arr[Math.floor(Math.random()*arr.length)];var roundsFor=()=>25;var S={map:null,bank:null,byId:{},players:[],owner:{},used:new Set(),level:"normal",count:3};',
  cut('  function consistentQuestions', '  // inside the store app the questions'), cut('  const mapFor', '  // Multiple choice: pick a question type'), cut('  const MC_WEIGHTS', '  /* ---------- screens'), cut('  function startBases', '  function start('),
  cut('  function assignStart', '  async function opening'), cut('  function frontier', '  async function pickRegion'), cut('  function targets', '  async function turn'), cut('  function botTarget', '  // An empty village')].join('\n'), g);
const S = g.S, ham = json('data/questions.json').questions; S.bank = g.consistentQuestions(ham); S.maps = { L: json('data/map-tr.json'), S: json('data/map-tr-2.json') };

// sorular
const say = (t, l) => l.filter((q) => q.type === t).length;
assert.ok(say('titles', S.bank) >= say('titles', ham) * 0.9, `şampiyonluk soruları eleniyor: ${say('titles', S.bank)}/${say('titles', ham)}`);
for (const q of S.bank) if (q.options) { assert.ok(q.options.includes(q.answer), `cevap şıklarda yok: ${q.id}`); assert.equal(new Set(q.options).size, q.options.length, `aynı şık iki kez: ${q.id}`); }

const alive = () => S.players.filter((p) => p.alive);
function mac(n, level, insan) {
  S.level = level; S.count = n; S.owner = {}; S.used = new Set(); g.useMap(g.mapFor(n));
  S.players = g.startBases(n).map((b, i) => ({ id: i, base: b, towers: 3, alive: true, insan: i === 0 && insan })); S.map.regions.forEach((r) => { S.owner[r.id] = null; }); S.players.forEach((p) => { S.owner[p.base] = p.id; }); g.assignStart();
  const sec = (p, q) => (p.insan ? (R() < p.insan.acc[q.difficulty || 'medium'] ? q.answer : null) : g.botChoice(q)), tah = (p, q) => Math.abs((p.insan ? p.insan.tahmin(q.answer, q.unit || '') : g.botEstimate(q.answer, q.unit || '')) - q.answer);
  for (let k = 0; k < 4 && g.free().length; k++) {
    const q = g.question('estimate'), s = alive().map((p) => ({ p, d: tah(p, q), ms: R() })).sort((a, b) => a.d - b.d || a.ms - b.ms);
    for (const p of [s[0].p, s[0].p, s[1]?.p].filter(Boolean)) { if (!g.free().length) break; S.owner[g.frontier(p.id).slice().sort((a, b) => S.byId[b].neighbors.length - S.byId[a].neighbors.length)[0]] = p.id; }
  }
  const duello = (a, d, reg) => { const q = g.question('mc', reg), ao = sec(a, q) === q.answer, dk = sec(d, q) === q.answer; if (!ao) return false; if (!dk) return true;
    for (let k = 0; k < 3; k++) { const t = k === 0 && q.followUp ? q.followUp : g.question('estimate', reg), da = tah(a, t), dd = tah(d, t); if (da !== dd) return da < dd; } return false; };
  let tur = 1, elendi = 0;
  for (; tur <= 25 && alive().length > 1; tur++) for (const p of S.players) {
    if (!p.alive || alive().length < 2) continue; const ts = g.targets(p.id); if (!ts.length) continue; const t = g.botTarget(p, ts), o = S.owner[t]; assert.ok(ts.includes(t), 'geçersiz hedef');
    if (o == null) { const q = g.question('mc', S.byId[t]); if (sec(p, q) === q.answer) S.owner[t] = p.id; continue; }
    const d = S.players[o], kusatma = d.base === t;
    while (duello(p, d, S.byId[t])) { if (!kusatma) { S.owner[t] = p.id; break; } if (--d.towers <= 0) { g.regionsOf(d.id).forEach((id) => { S.owner[id] = p.id; }); d.alive = false; if (d.id === 0) elendi = tur; break; } }
  }
  for (const p of S.players) assert.equal(p.alive, S.owner[p.base] === p.id, 'üssü düşen oyuncu elenmeli');
  const tablo = S.players.map((p) => ({ id: p.id, n: g.regionsOf(p.id).length, k: p.towers })).sort((a, b) => b.n - a.n || b.k - a.k);
  return { kazanan: tablo.filter((x) => x.n === tablo[0].n && x.k === tablo[0].k).map((x) => x.id), tur: tur - 1, elendi };
}
for (const n of [2, 3, 4]) {
  const w = Array(n).fill(0), us = {}; let tek = 0, tur = 0; const T = N * 3; for (let i = 0; i < T; i++) { const m = mac(n, ['easy', 'normal', 'hard'][i % 3]); tur += m.tur; if (m.kazanan.length === 1) { const k = m.kazanan[0]; w[k]++; us[S.players[k].base] = (us[S.players[k].base] || 0) + 1; tek++; } }
  const bek = tek / n, pay = 3.5 * Math.sqrt(tek * (1 / n) * (1 - 1 / n)), usler = S.map.starts[String(n)];
  console.log(`${n} oyuncu · ${T} maç · koltukların galibiyeti ${w.map((x) => '%' + ((100 * x) / T).toFixed(0)).join(' / ')} · üslerin ${usler.map((b) => `${S.byId[b].name} %${((100 * (us[b] || 0)) / tek).toFixed(0)}`).join(' / ')} · berabere %${((100 * (T - tek)) / T).toFixed(0)} · ortalama ${(tur / T).toFixed(1)} tur`);
  w.forEach((x, i) => assert.ok(Math.abs(x - bek) <= pay, `${n} kişilik maçta ${i + 1}. koltuk dengesiz: ${x}, beklenen ${bek.toFixed(0)} ± ${pay.toFixed(0)}`));
  // koltuk karılınca herkese aynı ihtimalle kötü üs düşer; üssün kendisi de kazanabilmeli (eski üslerde İstanbul %4, Trabzon %1 idi)
  for (const b of usler) assert.ok((us[b] || 0) >= tek / n / 2.5, `${n} kişilik maçta ${S.byId[b].name} üssü neredeyse kazanamıyor: ${us[b] || 0}/${tek}`);
}
// insan modeli bir varsayımdır (çoktan seçmelide %70/50/35 isabet, tahminde yaklaşık %35 hata); yalnız seviyeleri kıyaslamak için
const norm = () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const insan = { acc: { easy: 0.7, medium: 0.5, hard: 0.35 }, tahmin: (t, u) => { const z = norm(), s = !u && t > 1800 && t < 2100 ? 9 : u === 'cm' ? 6 : Math.max(1.2, t * 0.35); return Math.max(0, Math.round(t + z * s)); } };
const kazanma = {}; for (const n of [2, 4]) for (const lv of ['easy', 'normal', 'hard']) { let w = 0, e = 0; for (let i = 0; i < N; i++) { const m = mac(n, lv, insan); if (m.kazanan.length === 1 && m.kazanan[0] === 0) w++; if (m.elendi) e++; } kazanma[n + lv] = w / N; console.log(`ortalama oyuncu modeli · ${n} kişi · ${lv}: kazanma %${((100 * w) / N).toFixed(0)}, elenme %${((100 * e) / N).toFixed(0)}`); }
const hata = 2.5 * Math.sqrt(0.25 / N);   // satır başına N maçın örnek payı
for (const n of [2, 4]) assert.ok(kazanma[n + 'easy'] > kazanma[n + 'normal'] - hata && kazanma[n + 'normal'] > kazanma[n + 'hard'] - hata && kazanma[n + 'easy'] > kazanma[n + 'hard'], `${n} kişi: seviyeler sıralı değil`);
assert.ok(kazanma['2normal'] >= 0.08, `iki kişilik maçta normal bot neredeyse yenilmiyor (%${(100 * kazanma['2normal']).toFixed(0)})`);
