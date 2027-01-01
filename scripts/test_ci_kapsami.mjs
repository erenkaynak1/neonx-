// Depodaki her test dosyası bir iş akışında çalışıyor mu? node scripts/test_ci_kapsami.mjs
// 31 Aralık 2026'da 31 test dosyası hiçbir iş akışında yoktu; dördü kimse fark etmeden bozulmuştu. Yeni bir test yazan
// onu .github/workflows altına eklemek ya da aşağıya gerekçesiyle yazmak zorunda.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
/** dosya → neden CI'da çalışmadığı */
const HARIC = {};

const dosyalar = execFileSync('git', ['ls-files'], { cwd: kok, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n')
  .filter((f) => /\.(mjs|cjs|js|py)$/.test(f) && (/^test[_-]/.test(basename(f)) || /\.test\.(mjs|cjs|js)$/.test(f)) && !f.includes('node_modules/'));
assert.ok(dosyalar.length > 60, 'test dosyaları bulunamadı');

const akisKok = join(kok, '.github/workflows');
const akis = readdirSync(akisKok).filter((f) => /\.ya?ml$/.test(f)).map((f) => readFileSync(join(akisKok, f), 'utf8')).join('\n');
// `node --test "klasor/*.test.mjs"` biçimi klasörün tamamını çalıştırır
const globlar = [...akis.matchAll(/node --test "([^"]+)\/\*\.test\.mjs"/g)].map((m) => m[1]);
const calisir = (f) => akis.includes(basename(f)) || (f.endsWith('.test.mjs') && globlar.includes(dirname(f)));

const eksik = dosyalar.filter((f) => !calisir(f) && !HARIC[f]);
assert.deepEqual(eksik, [], 'hiçbir iş akışında çalışmayan testler');
for (const f of Object.keys(HARIC)) assert.ok(dosyalar.includes(f), 'HARIC listesindeki dosya artık yok: ' + f);
console.log(`CI kapsamı: ${dosyalar.length} test dosyasının tamamı bir iş akışında çalışıyor`);
