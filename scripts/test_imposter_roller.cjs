// Futbol Imposter rol dağıtımı: oyunun kendi kodu binlerce tur oynatılır (tek telefon ve çevrimiçi).
//   · her turda tam bir imposter, herkes eşit olasılıkla, · futbolcu son 20 turda tekrar etmez, · çevrimiçi turu yalnızca en az üç kişilik odanın sahibi başlatır.
//   node scripts/test_imposter_roller.cjs [tur]      varsayılan 20.000
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..', 'side-games/'), oku = (p) => fs.readFileSync(kok + p, 'utf8'), N = Number(process.argv[2]) || 20000;
const fn = (src, ad) => { const i = src.indexOf(`function ${ad}(`), j = src.indexOf('\n}', i); assert.ok(i >= 0 && j > i, ad + ' bulunamadı'); return src.slice(i, j + 2); };
let a = 7; const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const M = Object.create(Math); M.random = rnd; const depo = new Map();
const c = vm.createContext({ Math: M, JSON, Array, String, Date, render() {}, localStorage: { getItem: (k) => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) }, state: { screen: '', local: { names: [] }, online: {} } });
const p3 = oku('parts/part03.txt'), p4 = oku('parts/part04.txt');
vm.runInContext(p3.slice(p3.indexOf('const FOOTBALLERS'), p3.indexOf('];', p3.indexOf('const FOOTBALLERS')) + 2).replace('const ', 'var ') + '\n' + p3.match(/function pick\(arr\)[^\n]*/)[0] + '\n' + fn(p3, 'pickFootballer') + '\n' + fn(p4, 'startLocalGame'), c);
assert.equal(new Set(c.FOOTBALLERS).size, c.FOOTBALLERS.length, 'futbolcu listesinde tekrar var');
const esit = (say, n, ad) => { const b = n / say.length, pay = 4.5 * Math.sqrt(b * (1 - 1 / say.length)); say.forEach((x, i) => assert.ok(Math.abs(x - b) < pay, `${ad}: ${i + 1}. sıra eşit değil (${x}, beklenen ${b.toFixed(0)} ± ${pay.toFixed(0)})`)); };
const son = [], gecen = new Map();
for (const kisi of [3, 4, 6, 8]) {
  const say = Array(kisi).fill(0), n = Math.floor(N / 4);
  for (let i = 0; i < n; i++) {
    c.state.local.names = Array.from({ length: kisi }, (_, k) => (k % 2 ? '' : 'Ad ' + k)); c.startLocalGame(); const L = c.state.local;
    assert.equal(L.order.length, kisi); assert.ok(Number.isInteger(L.imposterIdx) && L.imposterIdx >= 0 && L.imposterIdx < kisi); say[L.imposterIdx]++;
    assert.ok(c.FOOTBALLERS.includes(L.footballer) && !son.includes(L.footballer), 'futbolcu son 20 turda tekrar etti: ' + L.footballer); son.push(L.footballer); if (son.length > 20) son.shift(); gecen.set(L.footballer, (gecen.get(L.footballer) || 0) + 1);
  }
  esit(say, n, `tek telefon, ${kisi} kişi`);
}
assert.equal(gecen.size, c.FOOTBALLERS.length, 'hiç gelmeyen futbolcu var');
const bozuk = new Map(depo); depo.set('neon-imposter-son-v1', '{bozuk'); c.startLocalGame(); assert.ok(c.state.local.footballer); depo.clear(); bozuk.forEach((v, k) => depo.set(k, v));
// sonuç ekranı ve ele vermeyen titreşim
const p5 = oku('parts/part05.txt'); assert.match(p5, /İMPOSTERİ GÖSTER/); assert.match(p5, /who\.textContent = state\.local\.order\[state\.local\.imposterIdx\]/);
assert.doesNotMatch(oku('imposter-xox-family-v1.js'), /vibrate\(\[/, 'imposter kartı farklı titreşmemeli');
// Aynı cihazdaki son 20 isim çevrimiçi turlara da taşınır.
const p6 = oku('parts/part06.txt');
let yayin = 0;
c.broadcastLobbyState = () => { yayin++; };
vm.runInContext(fn(p6, 'startOnlineRound'), c);
const oda = c.state.online;
oda.players = Array.from({ length: 12 }, (_, id) => ({ id: 'u' + id }));
oda.round = 0;
oda.isHost = false;
c.startOnlineRound();
oda.isHost = true;
const oyuncular = oda.players;
oda.players = oyuncular.slice(0, 2);
c.startOnlineRound();
assert.equal(yayin, 0);
oda.players = oyuncular;
const roller = Array(oyuncular.length).fill(0), gorulen = new Set();
for (let i = 0; i < N; i++) {
  c.startOnlineRound();
  const idx = oyuncular.findIndex(p => p.id === oda.imposterId);
  assert.ok(idx >= 0);
  roller[idx]++;
  assert.equal(oda.round, i + 1);
  assert.equal(yayin, oda.round);
  assert.ok(c.FOOTBALLERS.includes(oda.footballer) && !son.includes(oda.footballer), oda.footballer);
  son.push(oda.footballer); son.shift();
  gorulen.add(oda.footballer);
}
esit(roller, N, 'çevrimiçi');
assert.equal(gorulen.size, c.FOOTBALLERS.length);
console.log(`Futbol Imposter: ${N} yerel + ${N} çevrimiçi tur, ${gorulen.size} futbolcu, son 20 turda tekrar yok.`);
