// Draft XI motoru: altın sonuçlar. Çevrimiçi maçta iki telefon aynı maçı ayrı ayrı hesaplar, bu yüzden motorun sonucu
// ENGINE_VERSION artmadan bir bit bile değişemez. Bu test sabit tohumlu 96 maçı oynatır ve sonucu (skor, istatistik,
// olaylar, puanlar) draft-xi-motor-altin.json'daki parmak iziyle karşılaştırır.
//   node scripts/test_draft_xi_motor_altin.mjs          denetle
//   node scripts/test_draft_xi_motor_altin.mjs --yaz    yeni motor sürümünün sonuçlarını kaydet
// Oyuncular havuzdan gelmez, burada üretilir: havuz güncellemesi bu testi etkilemez.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMATIONS } from '../draft-xi/engine/formations.mjs';
import { TAKTIK } from '../draft-xi/ui/ortak.mjs';

const { simulateMatch, ENGINE_VERSION } = await import(process.env.DXI_MOTOR || '../draft-xi/engine/match.mjs');
const DOSYA = new URL('./draft-xi-motor-altin.json', import.meta.url);
const MAC = 96, FORMS = Object.keys(FORMATIONS);
const rng = (a) => () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const OZELLIK = ['fin', 'lon', 'dri', 'sp', 'lp', 'cro', 'vis', 'tac', 'mar', 'hed', 'pac', 'str', 'ft', 'posn'], KALECI = ['ref', 'gpos', 'ghd', 'one'];

/** Mevkisinde makul, tohumla belirlenen bir oyuncu (gerçek kişi değil) */
function oyuncu(r, no, mevki) {
  const zar = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), a = {}, kaleci = mevki === 'GK';
  for (const k of OZELLIK) a[k] = kaleci ? zar(10, 45) : zar(42, 94);
  for (const k of KALECI) a[k] = kaleci ? zar(55, 94) : zar(5, 20);
  return { id: 'altin' + no, name: 'Oyuncu ' + no, positions: r() < 0.15 && !kaleci ? ['CM', mevki] : [mevki], foot: r() < 0.7 ? 'R' : 'L', weakFoot: zar(1, 5), height: zar(168, 198),
    nation: 'N' + zar(1, 6), club: 'K' + zar(1, 8), league: 'L' + zar(1, 4), former: ['K' + zar(1, 8)], age: zar(18, 36), attrs: a };
}
function mac(i) {
  const r = rng(i * 7919 + 11); let no = 0;
  const takim = (name) => { const formation = FORMS[Math.floor(r() * FORMS.length)]; return { name, formation, players: Object.fromEntries(FORMATIONS[formation].map(([slot, , m]) => [slot, oyuncu(r, i * 100 + no++, m)])) }; };
  const taktik = () => Object.fromEntries(TAKTIK.map((s) => [s.k, s.o[Math.floor(r() * s.o.length)][0]]));
  return { home: takim('Ev'), away: takim('Deplasman'), seed: Math.floor(r() * 1e6), tacticHome: taktik(), tacticAway: taktik() };
}

const sonuc = []; let kirmizi = 0, gol = 0;
for (let i = 0; i < MAC; i++) {
  const m = simulateMatch(mac(i)); kirmizi += m.stats[0].reds + m.stats[1].reds; gol += m.score[0] + m.score[1];
  sonuc.push(`${m.score.join('-')} ${createHash('sha1').update(JSON.stringify([m.score, m.stats, m.events, m.ratings, m.motm, m.teams])).digest('hex').slice(0, 12)}`);
}
assert.ok(kirmizi >= 10 && gol >= 150, `örnek yeterince çeşitli değil (kırmızı ${kirmizi}, gol ${gol})`);

if (process.argv.includes('--yaz')) { writeFileSync(DOSYA, JSON.stringify({ motor: ENGINE_VERSION, sonuc }, null, 1) + '\n'); console.log(`yazıldı: motor ${ENGINE_VERSION}, ${MAC} maç`); process.exit(0); }
const altin = JSON.parse(readFileSync(DOSYA, 'utf8'));
const farkli = sonuc.flatMap((x, i) => (x === altin.sonuc[i] ? [] : [`#${i}: ${altin.sonuc[i]} → ${x}`]));
if (altin.motor === ENGINE_VERSION) assert.equal(farkli.length, 0, `${farkli.length}/${MAC} maçın sonucu değişti ama ENGINE_VERSION hâlâ ${ENGINE_VERSION}. Çevrimiçi maçta eski ve yeni sürüm ayrı maç görür: sürümü artır, sonra --yaz ile kaydet.\n${farkli.slice(0, 5).join('\n')}`);
else assert.fail(`motor ${altin.motor} → ${ENGINE_VERSION} oldu: altın sonuçlar --yaz ile yeniden kaydedilmeli (${farkli.length}/${MAC} maç değişti).`);
console.log(`Draft XI motoru ${ENGINE_VERSION}: ${MAC} altın maçın hepsi birebir aynı (${gol} gol, ${kirmizi} kırmızı kart).`);
