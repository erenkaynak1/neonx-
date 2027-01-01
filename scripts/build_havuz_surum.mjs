// Question pools the store app may refresh from the site (side-games/nx-havuz-v1.mjs).
//   node scripts/build_havuz_surum.mjs          after changing konular.mjs or fethet/data/questions.json
//   node scripts/build_havuz_surum.mjs --check  CI: the list and the auction JSON match the sources
// sema: raise it by hand below when the game code has to change to read the new data; apps with the older code then keep
// the copy they came with.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { KONULAR } from '../side-games/acik-artirma/konular.mjs';

const SG = new URL('../side-games/', import.meta.url), LISTE = new URL('havuz-surum.json', SG), KONU_JSON = new URL('acik-artirma/konular.json', SG);
const HAVUZLAR = { fethet: { sema: 1, yol: 'fethet/data/questions.json' }, auction: { sema: 1, yol: 'acik-artirma/konular.json' } };
const check = process.argv.includes('--check');
const oku = (u) => { try { return readFileSync(u); } catch { return null; } };
const sha = (b) => createHash('sha256').update(b).digest('hex');

const konuMetni = JSON.stringify(KONULAR) + '\n';
const eski = JSON.parse(oku(LISTE)?.toString() || '{"havuzlar":{}}');
const sorun = [];
if (oku(KONU_JSON)?.toString() !== konuMetni) { if (check) sorun.push('acik-artirma/konular.json, konular.mjs ile aynı değil'); else writeFileSync(KONU_JSON, konuMetni); }
const simdi = Number(new Date().toISOString().slice(0, 13).replace(/\D/g, ''));   // YYYYMMDDHH (UTC)
const havuzlar = {};
for (const [ad, h] of Object.entries(HAVUZLAR)) {
  const s = sha(ad === 'auction' ? Buffer.from(konuMetni) : readFileSync(new URL(h.yol, SG))), o = eski.havuzlar[ad];
  const ayni = o && o.sha === s && o.sema === h.sema && o.yol === h.yol;
  if (!ayni) sorun.push(`${ad}: içerik değişmiş, sürüm listesi eski`);
  havuzlar[ad] = ayni ? o : { v: Math.max(simdi, (o?.v || 0) + 1), ...h, sha: s };
}
if (check) {
  if (sorun.length) { console.error(sorun.join('\n') + '\nÇözüm: node scripts/build_havuz_surum.mjs'); process.exit(1); }
  console.log('Havuz sürümleri güncel: ' + Object.entries(havuzlar).map(([a, h]) => `${a} ${h.v}`).join(', '));
} else {
  writeFileSync(LISTE, JSON.stringify({ havuzlar }, null, 1) + '\n');
  console.log('havuz-surum.json: ' + Object.entries(havuzlar).map(([a, h]) => `${a} ${h.v}`).join(', '));
}
