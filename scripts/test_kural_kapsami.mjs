// Koruma listesi gerçekten koruyor mu? Her kural satırı bir kez tamamen açılır (true), bir kez tamamen kapatılır (false) ve korumalar.mjs
// yeniden çalıştırılır. İkisinden birini hiçbir iddia fark etmiyorsa o satır bozulsa kimse görmez: test, satırın adını söyler.
//   node scripts/test_kural_kapsami.mjs            satır satır, birkaç saniye (CI)
//   node scripts/test_kural_kapsami.mjs --ince     satırların içindeki her koşul da tek tek, yaklaşık bir dakika
import { readFileSync } from 'node:fs';
import { compile } from './kurallar/motor.mjs';
import { korumalar } from './kurallar/korumalar.mjs';
import * as sahte from './kurallar/sahte-emulator.mjs';

const metin = readFileSync(process.env.KURAL_DOSYASI || new URL('../security/database.rules.json', import.meta.url), 'utf8').split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n');
const agac = compile(JSON.parse(metin).rules), INCE = process.argv.includes('--ince');
const gecer = async () => { try { await korumalar(sahte, agac); return true; } catch (e) { if (e.iddia) return false; throw e; } };
if (!await gecer()) { await korumalar(sahte, agac); }

// Aynı kararı başka bir satır da verdiği için tek başına bozulunca sonucu değiştirmeyen satırlar
const ORTULU = new Set(['.validate /moderation/reviews/$rid/$event/actor', '.write /social/parties/$pid/members/$uid']);
const yerler = []; (function gez(n, yol) { for (const [tur, r] of Object.entries(n.r)) yerler.push({ r, ad: `${tur} /${yol.join('/')}` }); for (const [k, c] of Object.entries(n.kids)) gez(c, [...yol, k]); if (n.wild) gez(n.wild, [...yol, n.wild.name]); })(agac, []);
const SABIT = (v) => ({ k: 'lit', v, ty: 'boolean' }), kacan = []; let say = 0, yakalanan = 0;
async function dene(ad, koy, geri) { say++; koy(); const g = await gecer(); geri(); if (!g) yakalanan++; else if (!ORTULU.has(ad.split(' → ')[0])) kacan.push(ad); }
for (const { r, ad } of yerler) {
  const asil = r.ast; if (asil.k === 'lit') { await dene(`${ad} → ${!asil.v}`, () => { r.ast = SABIT(!asil.v); }, () => { r.ast = asil; }); continue; }
  for (const v of [true, false]) await dene(`${ad} → ${v}`, () => { r.ast = SABIT(v); }, () => { r.ast = asil; });
  if (!INCE) continue;
  const gez = async (d) => { if (d.k === 'not') { await gez(d.a); return; } if (d.k !== 'log') return; for (const yan of ['l', 'r']) { const eski = d[yan]; await dene(`${ad} → ${d.op} koşulu düştü: ${yaz(eski).slice(0, 150)}`, () => { d[yan] = SABIT(d.op === '&&'); }, () => { d[yan] = eski; }); await gez(eski); } };
  await gez(asil);
}
function yaz(d) { switch (d.k) { case 'lit': return d.v instanceof RegExp ? String(d.v) : JSON.stringify(d.v); case 'id': return d.n; case 'arr': return `[${d.el.map(yaz)}]`; case 'not': return '!' + yaz(d.a); case 'mem': return `${yaz(d.o)}.${d.p.v ?? yaz(d.p)}`; case 'call': return `${yaz(d.f)}(${d.a.map(yaz)})`; case 'log': case 'bin': return `(${yaz(d.l)} ${d.op} ${yaz(d.r)})`; default: return d.k; } }
console.log(`Kural kapsamı: ${yerler.length} satır, ${say} bozma denemesi, ${yakalanan} yakalandı (%${((100 * yakalanan) / say).toFixed(1)})`);
if (kacan.length) { console.log(`Fark edilmeyen ${kacan.length}:\n  ` + kacan.slice(0, INCE ? 400 : 80).join('\n  ')); if (!INCE) process.exit(1); }
