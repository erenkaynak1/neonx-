// Keeps the home screen and the games light: heavy files must not come back on first load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const size = (p) => fs.statSync(new URL('../' + p, import.meta.url)).size;

// the home loads the small menu shell, not the retired 1 MB classic Draft document
assert.ok(!fs.existsSync(new URL('../neon-xi-core.html', import.meta.url)), 'the classic Draft core must not come back');
assert.match(read('index.html'), /fetch\('\.\/neon-shell\.html\?v='/);
assert.ok(size('neon-shell.html') < 150_000, 'menu shell must stay under 150 KB');

// menu music downloads only when it starts playing (first tap), not with the home screen
const music = read('side-games/neon-menu-music-v1.js');
assert.match(music, /track\.preload = 'none';/);
assert.match(music, /audio\/stadium-run-v2\.mp3/);
assert.ok(size('side-games/audio/stadium-run-v2.mp3') < 1_000_000);

// entry art: lossless WebP of the approved PNG
assert.match(read('side-games/neon-entry-v1.js'), /first-login-v1\.webp/);
assert.ok(size('assets/entry/first-login-v1.webp') < size('assets/entry/first-login-v1.png'));

// XOX: the 11.7 MB player pool (1.6 MB compressed) is revalidated, not downloaded again on every visit
const xox = read('side-games/football-xox/game-v2.js');
assert.match(xox, /fetch\('\.\.\/data\/master\/xox-players\.json',\{cache:'no-cache'\}\)/);
assert.doesNotMatch(xox + read('side-games/football-xox/xox-data-integrity-v1.js'), /cache:'no-store'/);
console.log('hafif yük OK');
