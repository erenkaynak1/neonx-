// Copies the web game (the files GitHub Pages serves) into www/ for Capacitor. The list comes from git, so only
// committed files go in; build tooling, servers, docs and test pages stay out. Run from android-app/.
import { cpSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT, depodaki, pakete } from './paket-listesi.mjs';

const OUT = new URL('./www/', import.meta.url).pathname;
const files = depodaki().filter(pakete);
rmSync(OUT, { recursive: true, force: true });
let bytes = 0;
for (const f of files) {
  const to = join(OUT, f);
  mkdirSync(dirname(to), { recursive: true });
  cpSync(join(ROOT, f), to);
  bytes += statSync(to).size;
}
console.log(`www/: ${files.length} dosya, ${(bytes / 1048576).toFixed(1)} MB`);
