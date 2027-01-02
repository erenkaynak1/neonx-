// From repository root, with @napi-rs/canvas 0.1.100 installed for asset generation only.
// blender -b -P scripts/draft_xi_model.py -- draft-xi/ui/mac/forma.mjs
// node scripts/draft_xi_kosu.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { pose } from '../draft-xi/ui/mac/rig.mjs?v=2';
import { raster } from '../draft-xi/ui/mac/draw.mjs?v=3';
import mesh from '../draft-xi/ui/mac/forma.mjs?v=1';
const { createCanvas } = createRequire(import.meta.url)('@napi-rs/canvas');
globalThis.document = { createElement: () => createCanvas(1, 1) };
const paint = raster(mesh, 256),
  c = createCanvas(16 * 3 * 64, 21 * 2 * 64),
  g = c.getContext('2d');
g.imageSmoothingQuality = 'high';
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
      const [l, t, r, b] = sp.bounds;
      if (l < -2.5 || r > 2.5 || t < -3.4375 || b > 1.5625) throw Error('Clipped pose: ' + sp.bounds);
      g.drawImage(sp, 48, 18, 160, 160, ((row % 3) * 16 + i) * 64, (Math.floor(row / 3) * 21 + k) * 64, 64, 64);
    }
fs.writeFileSync('draft-xi/ui/mac/kosu.webp', c.toBuffer('image/webp', 92));
