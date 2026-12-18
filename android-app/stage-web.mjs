// Copies the web game (the files GitHub Pages serves) into www/ for Capacitor. The list comes from git, so only
// committed files go in; build tooling, servers, docs and test pages stay out. Run from android-app/.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = new URL('./www/', import.meta.url).pathname;
const SKIP_DIRS = ['android-app/', 'scripts/', 'draft-xi/data/fm-kaynak/', '.github/', 'docs/', 'admin/', 'artifacts/', 'worker/', 'bot-worker/', 'security/', 'node_modules/', '.claude/'];
const SKIP_FILES = new Set(['CNAME', 'ads.txt', 'app-ads.txt', 'robots.txt', 'sitemap.xml', 'sw.js', 'offline.html', 'wrangler.jsonc',
  'firebase.json', 'package.json', 'package-lock.json', 'draft-xi/test.html', 'design-qa.md', '_config.yml',
  // build-time source for the side-game pools; no page loads it (85 MB)
  'side-games/data/master/transfermarkt-players.json',
  // raw source data for the Draft XI pool; the game loads only draft-xi/data/havuz-fm.mjs (same list as _config.yml)
  'draft-xi/data/kaynak-havuz.json', 'draft-xi/data/kaynak-havuz-v1.json', 'draft-xi/data/havuz.mjs',
  'draft-xi/data/formul-agirliklari.json', 'draft-xi/data/kulup-adlari.json', 'draft-xi/data/yaz-2026-transferleri.json']);
const SKIP_EXT = /\.(md|py|cjs|ts|map|psd|xcf|zip|xlsx|csv|log)$/i;

const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT }).toString().split('\0').filter(Boolean)
  .filter((f) => !SKIP_DIRS.some((d) => f.startsWith(d)) && !SKIP_FILES.has(f) && !SKIP_EXT.test(f) && !/(^|\/)\./.test(f));
rmSync(OUT, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  const to = join(OUT, f);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(ROOT, f), to);
  bytes += statSync(to).size;
}
console.log(`www/: ${files.length} dosya, ${(bytes / 1048576).toFixed(1)} MB`);
