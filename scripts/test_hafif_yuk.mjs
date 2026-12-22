// Keeps the home screen and the games light: heavy files must not come back on first load.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const size = (p) => fs.statSync(new URL('../' + p, import.meta.url)).size;

// the match-stadium frame mounts on the home screen: WebP, not the 2.8 MB PNG
const stadium = read('match-stadium-user-v3.js');
assert.match(stadium, /FRAME_SRC = '\.\/assets\/match-stadium-user-v7\.webp'/);
assert.ok(size('assets/match-stadium-user-v7.webp') < 500_000, 'stadium frame must stay under 500 KB');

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
