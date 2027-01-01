// Football Wordle havuzu: cevap gerçekten soyadı mı, aynı soyadı taşıyanlar sonuçta görünüyor mu, yeni oyun eski sonucu iptal ediyor mu.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..', 'side-games/football-wordle/'), html = fs.readFileSync(kok + 'index.html', 'utf8');
const c = vm.createContext({ window: {}, Map, Set }); vm.runInContext(fs.readFileSync(kok + 'players.js', 'utf8'), c);
const al = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };
vm.runInContext(al('const OVERRIDES={', '\nconst board=') + '\n' + al('function normalize(text)', '\npoolCount.textContent') + ';globalThis.API={answerFor,pool,rawPool};', c);
const { answerFor, pool, rawPool } = c.API, adlar = c.window.NX_WORDLE_PLAYERS;
// "Del Piero" gibi ön ekli soyadı tek parça sorulur: PIERO değil DELPIERO
const ek = /^(de|del|della|di|da|dos|du|le|la|el|van|von|ter|ten|lo|mc|san|saint)$/i, duz = (s) => s.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
const kirik = adlar.filter((n) => { const k = n.split(/\s+/); return k.length >= 2 && ek.test(k[k.length - 2]) && answerFor(n) === duz(k[k.length - 1]); });
assert.equal(kirik.length, 0, 'soyadı yarım soruluyor: ' + kirik.join(', '));
for (const [n, a] of [['Del Piero', 'DELPIERO'], ['Son Heung-min', 'SON'], ['Kim Min-jae', 'KIM'], ['Park Ji-sung', 'PARK'], ['Lionel Messi', 'MESSI']]) if (adlar.includes(n)) assert.equal(answerFor(n), a);
assert.equal(new Set(pool.map((p) => p.answer)).size, pool.length); assert.ok(pool.length > 300, 'havuz küçük: ' + pool.length);
const carlos = pool.find((p) => p.answer === 'CARLOS'); assert.ok(carlos.name.includes('Roberto Carlos') && carlos.name.includes('Diego Carlos'), carlos.name);
assert.match(html, /function newGame\(\)\{window\.clearTimeout\(finishTimer\)/);
console.log(`Football Wordle: ${rawPool.length} futbolcu, ${pool.length} ayrı soyadı, ${pool.filter((p) => p.name.includes(' · ')).length} soyadını birden çok futbolcu taşıyor.`);
