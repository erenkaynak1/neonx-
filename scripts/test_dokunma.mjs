// Phone tap targets ≥ 44 px and no text under 12 px on the shared menu, the bottom bar and the fixed spots
// found in the 2026-12-22 sweep (390×844 Playwright audit; the Wordle keyboard keys stay 32-36 px wide by design).
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const skin = read('side-games/sidegame-skin-v2.css'), ui = read('side-games/neon-arcade-ui-v1.css');
// ← GERİ pill: 32 px visible, 44 px tap area above the sheet below it
assert.match(skin, /\.sgm-heading \.sgm-back\{position:relative;z-index:4;[^}]*padding:9px 14px;/);
assert.match(skin, /\.sgm-heading \.sgm-back::after\{content:"";position:absolute;inset:-7px -5px\}/);
assert.match(skin, /\.sgm-logo span\{[^}]*font:700 12px/);
assert.match(skin, /\.sgm-mode \.sgm-soon\{[^}]*font:700 12px/);
assert.match(skin, /\.sgm-hero p\{[^}]*font:500 max\(12px,3\.25cqw\)/);
assert.match(ui, /\.nx-nav-label\{[^}]*font-size:12px/);
assert.match(ui, /\.nx-imp-logo span\{[^}]*font-size:12px!important/);
assert.match(read('draft-xi/ui/draft.css'), /\.dx-seg button\{min-height:44px;/);
assert.match(read('side-games/higher-lower/higher-lower.css'), /\.hl-tabs button\{min-height:44px;/);
assert.match(read('side-games/index.html'), /\.brand\{justify-self:center;display:grid;place-items:center;min-height:44px\}/);
assert.match(read('side-games/career-twin/xox-family-ui-v1.css'), /font:500 max\(12px,3\.25cqw\)\/1\.34 Barlow/);
assert.match(read('side-games/imposter-xox-family-v1.css'), /font:500 max\(12px,3\.25cqw\)\/1\.35 Barlow/);
// no font size under 12 px left in the shared menu (.sgm) rules; EN 11's pitch badges are game-screen labels
for (const [, sel, body] of skin.matchAll(/([^{}]*)\{([^}]*)\}/g)) {
  if (!sel.includes('.sgm')) continue;
  for (const m of body.matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(Number(m[1]) >= 12, `${sel.trim()} has ${m[0]}`);
}
console.log('dokunma OK');
