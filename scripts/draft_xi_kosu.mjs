// From repository root, with @napi-rs/canvas 0.1.100 installed for asset generation only.
// blender -b -P scripts/draft_xi_model.py -- draft-xi/ui/mac/forma.mjs
// node scripts/draft_xi_kosu.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { pose } from '../draft-xi/ui/mac/rig.mjs?v=1';
import { raster } from '../draft-xi/ui/mac/draw.mjs?v=1';
import mesh from '../draft-xi/ui/mac/forma.mjs?v=1';
const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document = { createElement: () => createCanvas(1, 1) };
const paint = raster(mesh, 96),
  c = createCanvas(16 * 3 * 32, 21 * 2 * 32),
  g = c.getContext('2d');
for (const [row, j] of [0, 1, 4, 11, 12, 14].entries())
  for (let i = 0; i < 16; i++)
    for (let k = 0; k < 21; k++) {
      const p = {
        vx: (k === 0 ? 0 : k <= 8 ? 2.6 : 6) / 0.68,
        vy: 0,
        face: (i * Math.PI) / 8,
        stride: ((k <= 8 ? (k - 1) / 8 : (k - 9) / 12) * Math.PI * 2 - j * 2.2) / 1.39,
        gk: j % 11 === 0,
      };
      const sp = paint(pose(p, j, 1, {}, 0), j);
      g.drawImage(sp, 24, 12, 48, 48, ((row % 3) * 16 + i) * 32, (Math.floor(row / 3) * 21 + k) * 32, 32, 32);
    }
fs.writeFileSync('draft-xi/ui/mac/kosu.webp', c.toBuffer('image/webp', 80));
