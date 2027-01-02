// Higher or Lower soru denetimi: oyunun kendi soru, ikili ve değer işlevleri gerçek havuzla çalıştırılır.
//   · doğru sayılan futbolcunun değeri gerçekten daha yüksek (daha düşük) mü, · iki kart aynı değeri gösterip biri yanlış sayılıyor mu,
//   · "hep ekranda kalanı seç" gibi bir kural işe yarıyor mu, · aynı seride futbolcu tekrarlanıyor mu.
//   node scripts/test_hl_soru.cjs [soru sayısı]       varsayılan 4.000; 100000 → uzun koşu (yaklaşık 6 dakika)
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const kok = path.join(__dirname, '..', 'side-games/higher-lower/'), kod = fs.readFileSync(kok + 'hl-game-v1.js', 'utf8'), N = Number(process.argv[2]) || 4000;
const havuz = JSON.parse(fs.readFileSync(kok + 'data/players.json')), meta = JSON.parse(fs.readFileSync(kok + 'data/meta.json'));
const ust = kod.slice(kod.indexOf("'use strict';"), kod.indexOf('  /* ---------- screens ---------- */')), fresh = kod.match(/  function freshPair\(\) \{[\s\S]*?\n  \}\n/)[0], STAYS = Number(kod.match(/const MAX_STAYS = (\d+)/)[1]);
let tohum = 7; const rng = () => { tohum = (tohum + 0x6d2b79f5) >>> 0; let t = tohum; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const M = Object.create(Math); M.random = rng; const depo = new Map();
const c = vm.createContext({ Math: M, Intl, Date, Set, Map, JSON, document: { getElementById: () => ({}) }, localStorage: { getItem: (k) => depo.get(k) ?? null, setItem: (k, v) => depo.set(k, String(v)) } });
vm.runInContext(`(() => { ${ust}\n${fresh}\nglobalThis.API = { S, quizPlayers, familiar, QUESTIONS, valueOf, shown, poolFor, pickChallenger, chooseQuestion, freshPair }; })()`, c);
const { S, valueOf, shown, poolFor, pickChallenger, chooseQuestion, freshPair } = c.API; S.players = havuz; S.meta = meta;

// The shipped compact data and the full pool must select the same identities.
const slim = JSON.parse(fs.readFileSync(kok + 'data/players.slim.json'));
const rows = slim.rows.map(row => Object.fromEntries(slim.keys.map((key,i) => [key,row[i]])));
const { quizPlayers, familiar, QUESTIONS } = c.API;
const known = quizPlayers(rows);
assert.equal(known.length, 317);
for (const id of [4592, 3966, 3377, 84880, 6871]) assert.ok(!familiar.has(id));
assert.equal(known.find(p => p.id === 18537).n, 'Alex de Souza');
assert.equal(quizPlayers(known).filter(p => p.id === 3366).length, 1);
assert.equal(known.length, familiar.size);
assert.equal(new Set(known.map(p => p.n)).size, known.length);
for (const source of [havuz, rows]) {
  S.players = [...quizPlayers(source), { ...known[0], id: -1, r: 999999 }];
  for (const q of QUESTIONS) {
    const list = poolFor(q);
    assert.ok(list.length >= 85, q.id + ': yetersiz havuz ' + list.length);
    assert.ok(list.every(p => familiar.has(p.id)), q.id + ': liste dışı futbolcu');
  }
}
S.players = quizPlayers(process.argv[3] === 'slim' ? rows : havuz);

let soru = 0, kalanHakli = 0, kalanli = 0, yakin = 0; const tur = {}, sayim = { rc: [0, 0], cl: [0, 0], wc: [0, 0] };
while (soru < N) {
  const q = chooseQuestion(); S.q = q; S.pool = poolFor(q).sort((a, b) => b.r - a.r); S.streak = 0; S.used = new Set(); tur[q.id] = (tur[q.id] || 0) + 1;
  let p = freshPair(), kalma = 0; const seri = 1 + Math.floor(rng() ** 3 * 40), gorulen = new Set([p.stay.id, p.chal.id]);
  assert.ok(p, q.id + ': ikili kurulamadı');
  while (S.streak < seri && soru < N) {
    const { stay: a, chal: b } = p, va = valueOf(q, a), vb = valueOf(q, b); soru++;
    assert.ok(Number.isFinite(va) && Number.isFinite(vb), `${q.id}: değeri olmayan futbolcu soruldu`);
    assert.notEqual(va, vb, `${q.id}: eşit değer soruldu: ${a.n} / ${b.n}`); assert.notEqual(a.n, b.n);
    assert.notEqual(shown(q, a), shown(q, b), `${q.id}: iki kart aynı değeri gösteriyor: ${a.n} / ${b.n} · ${shown(q, a)}`);
    // cevap anahtarı ham veriden, oyunun değer işlevinden bağımsız
    const ham = (x) => (q.key === 'b' ? Date.parse(x.b) : x[q.key]), ters = q.id === 'old' || q.id === 'short', dogru = ters ? (ham(a) < ham(b) ? a : b) : ham(a) > ham(b) ? a : b;
    assert.equal(va > vb ? a.id : b.id, dogru.id, `${q.id}: yanlış cevap doğru sayılıyor (${a.n} / ${b.n})`);
    if (sayim[q.key] && S.streak < 10) { sayim[q.key][0]++; if (Math.abs(va - vb) < 2) sayim[q.key][1]++; }
    if (kalma > 0) { kalanli++; if (va > vb) kalanHakli++; }
    const kazanan = va > vb ? a : b; S.streak++; kalma = kazanan === a ? kalma + 1 : 1;
    const yeni = kalma < STAYS ? pickChallenger(q, kazanan) : null;
    if (yeni) { assert.ok(!gorulen.has(yeni.id), 'aynı seride futbolcu tekrarı'); S.used.add(yeni.id); gorulen.add(yeni.id); p = { stay: kazanan, chal: yeni }; }
    else { p = freshPair(); kalma = 0; if (!p) break; for (const x of [p.stay, p.chal]) { assert.ok(!gorulen.has(x.id), 'aynı seride futbolcu tekrarı'); gorulen.add(x.id); } }
  }
}
const oran = kalanHakli / kalanli; assert.ok(oran > 0.42 && oran < 0.58, `ekranda kalanı seçmek avantaj sağlıyor: ${oran.toFixed(3)}`);
for (const [k, [n, bir]] of Object.entries(sayim)) assert.ok(bir <= n * 0.25, `${k}: ilk on soruda farkı 1 olan ikili çok: ${bir}/${n}`);
const say = Object.values(tur); assert.ok(Math.min(...say) > 0.4 * (say.reduce((a, b) => a + b, 0) / say.length), 'bazı sorular çok seyrek geliyor: ' + JSON.stringify(tur));

// çıkışta rekor kaydı ve menü üstüne çizim (kod düzeyinde)
assert.match(kod, /hlQuit'\)\.onclick = \(\) => \{ if \(S\.busy\) return; if \(S\.streak > 0\) saveRun\(\); renderMenu\(\); \}/);
assert.equal((kod.match(/if \(S\.screen === 'game'\) renderGame\(true/g) || []).length, 2, 'geciken kart çizimi menünün üstüne gelmemeli');
console.log(`Higher or Lower: ${soru} karşılaştırma, ${say.length} soru türü, eşit ya da aynı görünen değer 0. Ekranda kalan futbolcu %${(100 * oran).toFixed(1)} haklı. Farkı 1 olan ikililer (ilk 10): ` + Object.entries(sayim).map(([k, [n, b]]) => `${k} %${((100 * b) / n).toFixed(0)}`).join(', ') + '.');
