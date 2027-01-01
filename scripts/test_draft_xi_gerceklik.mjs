// Draft XI motorunun futbola benzerlik ve denge sınırları: üretim motoru, gerçek oyuncu havuzu, sabit tohum.
// Aynı motor ve havuz hep aynı sonucu verir, yani test rastgele kırılmaz. Motor, havuz ya da hazır planlar değişip bir
// ölçü sınırın dışına çıkarsa hangisi olduğunu söyler. Gerçek değerler: beş büyük lig, 17.937 maç (datasets/football-datasets)
// ve SkillCorner/opendata; sınırlar motorun bilinen sapmaları kadar geniş (docs/engine/draft-xi-0.10.md).
//   node scripts/test_draft_xi_gerceklik.mjs            yaklaşık 4.400 maç
//   DXI_MOTOR=/tam/yol/match.mjs node scripts/…         başka bir motor kopyasıyla
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ort, puan, eslesme } from './draft_xi_sim/rapor.mjs';
import { AYAR_AD, PLAN_ID } from './draft_xi_sim/olcum.mjs';

const klasor = mkdtempSync(join(tmpdir(), 'dxi-'));
function kos(mod, mac) {
  const cikti = join(klasor, mod + '.json');
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./draft_xi_sim/kos.mjs', import.meta.url)), mod, '--mac', mac, '--tohum', '7', '--json', cikti], { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) { console.error((r.stdout + r.stderr).slice(0, 4000)); throw new Error(mod + ' koşusu hata verdi (olay kaydı ile istatistik tutmuyor ya da motor durdu)'); }
  return JSON.parse(readFileSync(cikti, 'utf8'));
}
const G = kos('genel', 1500), P = kos('plan', 5); rmSync(klasor, { recursive: true, force: true });

const disi = [];
const sinir = (ad, v, az, cok, gercek = '') => { const ok = v >= az && v <= cok; console.log(`${ok ? '  ' : '✗ '}${ad}: ${v.toFixed(2)} (${az}…${cok}${gercek && ', gerçek ' + gercek})`); if (!ok) disi.push(ad); };
const S = G.ist, n = G.mac, takim = (k) => S[k] / (2 * n);
console.log(`Motor ${G.motor} · ${n} maç, rastgele kadro ve taktik`);
sinir('gol / maç', S.goals / n, 2.8, 3.8, '2,79');
sinir('beraberlik %', (100 * G.ber) / n, 17, 28, '25,0');
sinir('golsüz maç %', (100 * (G.golsuz || 0)) / n, 3, 9, '6,6');
sinir('şut / takım', takim('shots'), 10.5, 14, '12,3');
sinir('isabetli şut / takım', takim('onTarget'), 3.8, 5.3, '4,4');
sinir('beklenen gol / gol', S.xg / 10000 / S.goals, 0.9, 1.12, '1');
sinir('pas isabeti %', (100 * S.passesOk) / S.passes, 72, 85, '83,7');
sinir('ofsayt / takım', takim('offsides'), 1, 3, '1,6');
sinir('faul / takım', takim('fouls'), 9.5, 14, '12,3');
sinir('sarı kart / takım', takim('yellows'), 1.6, 2.6, '2,0');
sinir('kırmızı kart / maç', S.reds / n, 0.08, 0.55, '0,20');
sinir('korner / takım', takim('corners'), 3.8, 6, '4,9');
sinir('orta isabeti %', (100 * S.crossesOk) / S.crosses, 17, 28, '24');
sinir('kafa golünün payı %', (100 * S.headerGoals) / S.goals, 11, 21);
const guclu = Object.entries(G.guc).filter(([f]) => +f >= 6).reduce((t, [, x]) => ({ n: t.n + x.n, w: t.w + x.w, gd: t.gd + x.gd }), { n: 0, w: 0, gd: 0 });
sinir('6+ puan güçlü takım kazandı %', (100 * guclu.w) / guclu.n, 58, 80);

// tek başına seçilince her rakibe karşı kazandıran (ya da kaybettiren) ayar olmamalı
const ayar = Object.entries(G.ayar).flatMap(([k, o]) => Object.entries(o).map(([v, x]) => [`${AYAR_AD[k].ad}: ${AYAR_AD[k].o[v]}`, ort(x)])).sort((a, b) => b[1] - a[1]);
sinir(`en güçlü tek ayar (${ayar[0][0]})`, ayar[0][1], 0, 0.22); sinir(`en zayıf tek ayar (${ayar.at(-1)[0]})`, ayar.at(-1)[1], -0.22, 0);   // 0.8.0'da "Kapatılan alan: Merkez" bu ölçümde +0,23 idi

console.log(`Hazır planlar · ${P.mac} maç, kadrolar yer değiştirerek`);
const pair = eslesme(P.matris, 'kontra', 'pres');
console.log(`Kontra / yüksek pres: ${pair.n} maç, kontra averajı ${ort(pair).toFixed(2)}`);
for (const a of PLAN_ID) {
  const h = PLAN_ID.filter((b) => b !== a).map((b) => [b, P.matris[a + '|' + b]]), t = h.reduce((t, [, x]) => ({ n: t.n + x.n, w: t.w + x.w, d: t.d + x.d }), { n: 0, w: 0, d: 0 });
  const tum = h.map(([b]) => eslesme(P.matris, a, b));
  const toplam = tum.reduce((v, x) => v + x.n, 0);
  const puanOrt = tum.reduce((v, x) => v + 3 * x.w + x.d, 0) / toplam;
  console.log(`${a}: iki sıralama birlikte ${puanOrt.toFixed(2)} puan (${toplam} maç)`);
  sinir(`${a}: ilk sıralamada ortalama puan`, puan(t), 1.05, 1.62);
  const zor = h.sort((x, y) => ort(x[1]) - ort(y[1]))[0]; sinir(`${a}: en zor rakibi ${zor[0]}, averaj`, ort(zor[1]), -1.3, -0.05);
  const of = PLAN_ID.map((b) => [b, P.ofsayt[a + '|' + b] / P.matris[a + '|' + b].n]).sort((x, y) => y[1] - x[1])[0]; sinir(`${a}: en çok ofsayt ${of[0]} karşısında`, of[1], 0, 7);
}
if (disi.length) { console.error(`\nSınır dışı ${disi.length} ölçü: ${disi.join(' · ')}`); process.exit(1); }
console.log('Draft XI motoru futbol ve denge sınırlarının içinde.');
