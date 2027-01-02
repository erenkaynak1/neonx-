// "Nasıl oynanır" metni oyunun gerçek kurallarını mı anlatıyor? Sayılar ve adlar koddan okunur: biri değişip öteki unutulursa test söyler.
// (1 Ocak 2027: metin kimyanın katkısını %25 yazıyordu, motorda %8; "2012/13'ten bu yana" ve kaldırılmış taktikler de duruyordu.)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CHEM_BOOST } from '../draft-xi/engine/match.mjs';
import { PLANLAR, TAKTIK } from '../draft-xi/ui/ortak.mjs';
import { BUTCE, MADDE, SECIM } from '../side-games/acik-artirma/oyun.mjs';

const oku = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), sayfa = oku('side-games/how-to-play.html');
const bolum = (oyun) => { const m = sayfa.match(new RegExp(`\\n ${oyun}:\\{title:[\\s\\S]*?html:\`([\\s\\S]*?)\``)); assert.ok(m, `${oyun}: kılavuz bölümü yok`); return m[1]; };
const yazar = (oyun, metin) => assert.ok(bolum(oyun).includes(metin), `${oyun}: kılavuzda "${metin}" yok`);
const sayi = (dosya, kalip) => { const m = oku(dosya).match(kalip); assert.ok(m, `${dosya}: ${kalip} bulunamadı`); return Number(m[1]); };
const SOZ = { 5: 'beş', 6: 'altı', 10: 'on' };

// Draft XI: kimya katkısı motordaki sayıyla, planlar ve ayarlar ekrandaki adlarla
const yuzde = (x) => `+%${x.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}`;
yazar('draft', `HER KİMYA PUANI ${yuzde(CHEM_BOOST / 10)}`); for (const n of [2, 4, 6, 8, 10]) yazar('draft', `<b>${n}/10</b><small>${yuzde((n * CHEM_BOOST) / 10)}</small>`);
for (const [, ad] of PLANLAR) yazar('draft', ad); for (const { ad } of TAKTIK) yazar('draft', ad);
yazar('draft', `${SOZ[PLANLAR.length][0].toUpperCase() + SOZ[PLANLAR.length].slice(1)} hazır plandan`); yazar('draft', `${SOZ[TAKTIK.length]} ayarı`);

// EN 11 ve Higher or Lower: kariyer sayılarının kapsamı oyundaki etiketle aynı
for (const id of ['careerGoals', 'careerAssists', 'careerAppearances']) assert.match(oku('side-games/en11/index.html'), new RegExp(`id:'${id}'[^}]*detail:'Tüm resmî kulüp turnuvalarında`), id);
assert.match(oku('side-games/higher-lower/hl-game-v1.js'), /key: 'g'|sub: 'Tüm resmî kulüp turnuvaları · millî takım hariç'/);
for (const o of ['en11', 'higherlower']) { assert.match(bolum(o), /resmî kulüp turnuvalarını kapsar; millî takım dahil değildir/, o); }

// Saha Fethi, Açık Artırma, Football Wordle: kurallardaki sayılar
const F = 'side-games/fethet/fethet-game-v2.js';
yazar('fethet', `eşit (${sayi(F, /START_VILLAGES = (\d+)/)} köy)`); yazar('fethet', `${sayi(F, /GRAB_ROUNDS = (\d+)/)} <b>tahmin sorusu`); yazar('fethet', `${sayi(F, /TOWERS = (\d+)/)} kaleli`); yazar('fethet', `(${sayi(F, /roundsFor = \(\) => (\d+)/)} tur)`);
for (const [, ad] of oku(F).matchAll(/\$\{sgmMode\('\w+', '([^']+)'/g)) yazar('fethet', `<b>${ad}</b>`);
yazar('auction', `${BUTCE} NP`); assert.equal(MADDE, 2 * SECIM); assert.match(bolum('auction'), new RegExp(`${SOZ[MADDE]} madde`, 'i')); yazar('auction', `${SOZ[SECIM]} seçim`);
yazar('wordle', `${sayi('side-games/football-wordle/index.html', /MAX_GUESSES=(\d+)/)} hak`);

// Kaldırılmış tanımlar ve ekranlar geri gelmesin
for (const eski of ['2012/13', 'lig golü', '%25', 'Genel Plan', 'Son Aksiyon', 'Oyuncu Rolleri', 'RAKİP BUL', 'Solo AI']) assert.ok(!sayfa.includes(eski), `kılavuzda eski bilgi: "${eski}"`);
console.log('Nasıl oynanır: metin, kimya, taktik, veri kapsamı ve oyun sayıları kodla aynı.');
