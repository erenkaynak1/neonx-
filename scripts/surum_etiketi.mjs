// Sürüm etiketleri (?v=…): içeriği değişen dosyanın etiketi de değişmeli. Yoksa oyunu az önce açmış telefon, sayfanın yenisini
// önbellekteki eski dosyayla birlikte çalıştırır. 1 Ocak 2027'deki yayından sonra Higher or Lower ve Kariyer İkizi, oyunu az önce
// kapatmış oyuncularda bu yüzden açılmadı (site dosyaları on dakika önbellekte tutuyor).
//   node scripts/surum_etiketi.mjs [--taban origin/main]           etiketi eski kalan dosyaları yazar, varsa 1 ile çıkar
//   node scripts/surum_etiketi.mjs [--taban origin/main] --yaz     etiketleri yükseltir
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = process.env.KAYNAK_KOK || join(dirname(fileURLToPath(import.meta.url)), '..'), arg = process.argv, yaz = arg.includes('--yaz');
const taban = arg.includes('--taban') ? arg[arg.indexOf('--taban') + 1] : 'origin/main';
const git = (...a) => execFileSync('git', a, { cwd: KOK, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const oku = (f) => readFileSync(join(KOK, f), 'utf8');
// sayfaların yüklediği metin dosyaları; araçlar, sunucu kodu ve deneme sayfaları değil
const sayfaDosyasi = (f) => /\.(html|js|mjs|css|txt)$/.test(f) && !/^(scripts|docs|admin|worker|bot-worker|security|artifacts|android-app|\.github|\.claude)\/|^draft-xi\/(edge|engine)\//.test(f);
const BAG = /(["'(`])((?:\.{1,2}\/)*[\w./-]+\.(?:js|mjs|css))\?v=([\w.-]+)(?=["')`])/g;
const hedef = (f, yol) => normalize(join(dirname(f.startsWith('side-games/parts/') ? 'side-games/x' : f), yol));   // Imposter'ın parçaları side-games/futbol-imposter.html içinde birleşir
const baglar = (f, metin) => [...metin.matchAll(BAG)].map((m) => [hedef(f, m[2]), m[3]]);

const dosyalar = git('ls-files', '-co', '--exclude-standard').split('\n').filter((f) => sayfaDosyasi(f) && existsSync(join(KOK, f)));
const eskiMetin = new Map(); const eski = (f) => { if (!eskiMetin.has(f)) { let t = null; try { t = git('show', `${taban}:${f}`); } catch { /* tabanda yok: yeni dosya */ } eskiMetin.set(f, t); } return eskiMetin.get(f); };
const metin = new Map(dosyalar.map((f) => [f, oku(f)]));
const degisen = new Set(git('diff', '--name-only', taban).split('\n'));
/** etiketi aynı kalmış, ama içeriği değişmiş dosyalar: dosya → [onu çağıranlar] */
function kalanlar() {
  const o = new Map();
  for (const [f, t] of metin) for (const [h, e] of baglar(f, t)) {
    if (!degisen.has(h) || eski(h) == null || !existsSync(join(KOK, h))) continue;
    if (baglar(f, eski(f) ?? '').some(([h2, e2]) => h2 === h && e2 === e)) o.set(h, [...(o.get(h) || []), `${f} (?v=${e})`]);
  }
  // ana sayfa, kabuğu kendi VERSION değişkeniyle çağırır
  const surum = (t) => /const VERSION='([^']+)'/.exec(t || '')?.[1];
  if (degisen.has('neon-shell.html') && surum(metin.get('index.html')) === surum(eski('index.html'))) o.set('neon-shell.html', ['index.html (VERSION)']);
  return o;
}
let k = kalanlar(); const ilk = k.size;
if (yaz && ilk) {
  const yeni = `${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${createHash('sha1').update([...degisen].sort().map((f) => (metin.get(f) ? f + metin.get(f) : '')).join('')).digest('hex').slice(0, 4)}`, yukselen = new Set();
  for (; k.size; k = kalanlar()) {   // etiketi değişen dosya da değişmiştir: onu çağıranlar da
    for (const h of k.keys()) yukselen.add(h);
    for (const [f, t] of metin) {
      let y = t.replace(BAG, (m, tirnak, yol) => (k.has(hedef(f, yol)) ? `${tirnak}${yol}?v=${yeni}` : m)); if (f === 'index.html' && k.has('neon-shell.html')) y = y.replace(/const VERSION='[^']+'/, `const VERSION='${yeni}'`);
      if (y !== t) { metin.set(f, y); degisen.add(f); writeFileSync(join(KOK, f), y); }
    }
  }
  console.log(`Sürüm etiketi ?v=${yeni}: ${yukselen.size} dosya\n  ${[...yukselen].sort().join('\n  ')}`);
} else if (ilk) {
  console.error([...k].map(([h, v]) => `${h} değişti, etiketi aynı: ${v.slice(0, 3).join(', ')}${v.length > 3 ? ` ve ${v.length - 3} sayfa daha` : ''}`).join('\n'));
  console.error(`\n${ilk} dosyanın sürüm etiketi eski. Düzeltmek için: node scripts/surum_etiketi.mjs --yaz`); process.exit(1);
} else console.log(`Sürüm etiketleri: ${taban} sürümünden beri değişen her etiketli dosyanın etiketi de değişmiş.`);
