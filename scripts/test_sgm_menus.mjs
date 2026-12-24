// Every side game opens on the shared menu (CLAUDE.md: side-games/sidegame-skin-v2.css .sgm).
// Higher or Lower and Football Wordle used their own first screens until 2026-12-22.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const games = [
  { name: 'Higher or Lower', src: 'side-games/higher-lower/hl-game-v1.js', page: 'side-games/higher-lower/index.html', emblem: 'hl-emblem-v1.svg', title: 'HIGHER<br><span>OR LOWER</span>' },
  { name: 'Football Wordle', src: 'side-games/football-wordle/index.html', page: 'side-games/football-wordle/index.html', emblem: 'wordle-emblem-v1.svg', title: 'FOOTBALL<br><span>WORDLE</span>' },
];
for (const g of games) {
  const src = read(g.src), page = read(g.page);
  assert.match(page, /sidegame-skin-v2\.css\?v=/, `${g.name}: loads the shared menu skin`);
  assert.match(page, /sidegame-loader-v1\.js/, `${g.name}: shared loading screen`);
  for (const part of ['class="sgm"', 'class="sgm-logo" href="../index.html"', 'YAN OYUNLAR', 'class="sgm-hero"', 'class="sgm-emblem"', 'OYUN MODUNU SEÇ', 'NASIL OYNANIR?', 'class="sgm-how"', 'class="sgm-panel"', 'class="sgm-sheet"', 'sgm-btn primary', 'class="sgm-back"', 'YAKINDA'])
    assert.ok(src.includes(part), `${g.name}: menu has ${part}`);
  for (const mode of ['TEK TELEFON', 'ARKADAŞLARINLA OYNA', 'RAKİP ARA']) assert.ok(src.includes(`'${mode}'`), `${g.name}: mode ${mode}`);
  assert.ok(src.includes(g.title), `${g.name}: hero title on two lines, second word lime`);
  assert.ok(src.includes(`../assets/${g.emblem}`), `${g.name}: emblem wired`);
  const svg = read('side-games/assets/' + g.emblem);
  assert.match(svg, /viewBox="0 0 720 640"/, `${g.name}: emblem is 720×640 like the others`);
  assert.match(svg, /<!-- side blades -->/, `${g.name}: emblem uses the shared shield frame`);
}
// Higher or Lower: the skin is on the body only while the menu is open, so the game keeps its own look
const hl = read('side-games/higher-lower/hl-game-v1.js');
assert.match(hl, /document\.body\.classList\.add\('sg-skin'\)/);
assert.match(hl, /document\.body\.classList\.remove\('sg-skin'\); document\.body\.classList\.add\('hl-oyunda'\)/);
// Wordle: the seeded online round still starts straight away; the local game opens on the menu
const wd = read('side-games/football-wordle/index.html');
assert.match(wd, /if\(document\.documentElement\.dataset\.nxOnlineWordle==='1'\)newGame\(\);else menu\(\);/);
assert.match(wd, /keydown',e=>\{if\(menuHost\.firstChild\)return;/, 'Wordle: typing on the menu does not reach the hidden board');
console.log('sgm menus OK');
