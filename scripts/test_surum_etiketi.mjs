// scripts/surum_etiketi.mjs küçük, geçici bir depoda: eski kalan etiketi bulur, yükseltir, değişmeyene dokunmaz.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ARAC = fileURLToPath(new URL('./surum_etiketi.mjs', import.meta.url)), y = mkdtempSync(join(tmpdir(), 'etiket-'));
const yaz = (f, t) => { mkdirSync(dirname(join(y, f)), { recursive: true }); writeFileSync(join(y, f), t); }, oku = (f) => readFileSync(join(y, f), 'utf8');
const git = (...a) => execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', ...a], { cwd: y, stdio: 'pipe' });
const kos = (...a) => { const r = spawnSync('node', [ARAC, '--taban', 'HEAD', ...a], { env: { ...process.env, KAYNAK_KOK: y }, encoding: 'utf8' }); return { kod: r.status, yazi: r.stdout + r.stderr }; };
try {
  yaz('index.html', "<script>const VERSION='1';fetch('./neon-shell.html?v='+VERSION)</script>"); yaz('neon-shell.html', '<script src="./side-games/ortak.js?v=1"></script>');
  yaz('side-games/oyun/index.html', '<script src="../ortak.js?v=1"></script><link href="./oyun.css?v=1"><script type="module" src="./ana.mjs?v=1"></script>');
  yaz('side-games/oyun/ana.mjs', "import { a } from './ic.mjs?v=1';\na();\n"); yaz('side-games/oyun/ic.mjs', 'export const a = () => 1;\n'); yaz('side-games/oyun/oyun.css', 'a{}'); yaz('side-games/ortak.js', 'var x=1;'); yaz('side-games/reklam.js', 'var r=1;');
  yaz('side-games/parts/part01.txt', '<script src="./reklam.js?v=1"></script>'); git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'taban');
  assert.equal(kos().kod, 0, 'değişmemiş depo');
  // zincir: en içteki modül değişti; onu çağıran modülün metni etiketle birlikte değişir, sayfadaki etiketi de yükselmeli
  yaz('side-games/oyun/ic.mjs', 'export const a = () => 2;\n'); let r = kos(); assert.equal(r.kod, 1); assert.match(r.yazi, /side-games\/oyun\/ic\.mjs değişti, etiketi aynı: side-games\/oyun\/ana\.mjs \(\?v=1\)/);
  r = kos('--yaz'); assert.equal(r.kod, 0, r.yazi); assert.equal(kos().kod, 0, 'yazınca sorun kalmamalı');
  const sayfa = oku('side-games/oyun/index.html'); assert.doesNotMatch(oku('side-games/oyun/ana.mjs'), /\?v=1'/); assert.doesNotMatch(sayfa, /ana\.mjs\?v=1"/); assert.match(sayfa, /ortak\.js\?v=1"/, 'değişmeyen dosyanın etiketi kalır'); assert.match(sayfa, /oyun\.css\?v=1"/);
  git('add', '-A'); git('commit', '-qm', 'yayın');
  // elle yükseltilmiş etiket yeter; kabuk, ana sayfanın VERSION değişkeniyle; Imposter'ın .txt parçaları side-games/ klasörüne göre
  yaz('side-games/oyun/oyun.css', 'b{}'); yaz('side-games/oyun/index.html', sayfa.replace('oyun.css?v=1', 'oyun.css?v=elle')); assert.equal(kos().kod, 0);
  yaz('neon-shell.html', oku('neon-shell.html') + ' '); assert.match(kos().yazi, /index\.html \(VERSION\)/); yaz('side-games/reklam.js', 'var r=2;'); assert.match(kos().yazi, /side-games\/reklam\.js değişti, etiketi aynı: side-games\/parts\/part01\.txt/);
  assert.equal(kos('--yaz').kod, 0); assert.equal(kos().kod, 0); assert.doesNotMatch(oku('index.html'), /VERSION='1'/); assert.doesNotMatch(oku('side-games/parts/part01.txt'), /\?v=1"/);
  yaz('side-games/yeni.js', 'var y=1;'); yaz('side-games/oyun/index.html', oku('side-games/oyun/index.html') + '<script src="../yeni.js?v=1"></script>'); assert.equal(kos().kod, 0, 'yeni dosyanın eski sürümü yoktur');
  console.log('Sürüm etiketi aracı: eski kalan etiket bulunur, zinciriyle yükselir, değişmeyene dokunulmaz.');
} finally { rmSync(y, { recursive: true, force: true }); }
