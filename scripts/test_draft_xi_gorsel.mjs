// No browser or live services. The same poses are projected from both ends.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { action } from '../draft-xi/ui/mac/futbolcu.mjs?v=1';
import { pose, unit, height } from '../draft-xi/ui/mac/rig.mjs?v=1';
import { nodeAt } from '../draft-xi/ui/mac/file.mjs?v=1';
import mesh from '../draft-xi/ui/mac/forma.mjs?v=1';
import { labels } from '../draft-xi/ui/mac/isim.mjs?v=1';
const atlas = fs.readFileSync(new URL('../draft-xi/ui/mac/kosu.webp', import.meta.url));
assert.equal(atlas.toString('ascii', 8, 12), 'WEBP');
assert.equal(atlas.readUIntLE(24, 3) + 1, 1536);
assert.equal(atlas.readUIntLE(27, 3) + 1, 1344);
function gap(parts, part, k, dx, dy) {
  let d = Infinity;
  for (const { name, B, at, sz } of parts)
    if (name === part) {
      for (const v of mesh[name].p) {
        const [x, y, z] = at.map(
          (a, i) => a + B[0][i] * v[0] * sz[0] + B[1][i] * v[1] * sz[1] + B[2][i] * v[2] * sz[2],
        );
        d = Math.min(d, Math.hypot(x * unit * k - dx, (y * unit + z * height) * k - dy));
      }
    }
  return d;
}
for (const flip of [false, true])
  for (const [state, dx, dy, remaining] of [
    ['kick', -0.86, -0.78, 0.33],
    ['slide', -0.94, -1.24, 0.43],
    ['diveL', -1.84, 0, 0.76],
    ['diveR', 1.84, 0, 0.76],
  ]) {
    const gk = state.startsWith('dive');
    const p = Object.freeze({
      state,
      stateT: remaining,
      x: 50,
      y: 30,
      face: (flip ? Math.PI : 0) - 1.6,
      stride: 1,
      gk,
      vx: 0,
      vy: 0,
    });
    const b = Object.freeze({ x: p.x + dx / 0.68, y: p.y + dy / 1.05, z: 0, owner: -1 });
    const f = Object.freeze({ kind: 'shot', fx: b.x, fy: b.y, tx: b.x, ty: b.y, t: 0.4, dur: 0.4 });
    const a = action(p, b, f, flip, null, false),
      sign = flip ? -1 : 1;
    for (const k of [0.81, 1, 1.08]) {
      const model = pose(p, gk ? 0 : 1, k, a, a.t, b);
      assert.ok(gap(model.parts, gk ? 'glove' : 'boot', k, dx * sign, dy * sign) < 0.315, state + ' ' + k + ' ' + flip);
    }
  }
for (const s of [0, 0.15, 0.5, 0.84, 1])
  for (const h of [0.9, 3.66, 6.1]) {
    const base = nodeAt(s, 1, h, -1);
    assert.deepEqual(nodeAt(s, 1, h, 1.3), base);
    assert.deepEqual(nodeAt(s, 0, h, 0.09), nodeAt(s, 0, h, 0));
    if (!s || s === 1) assert.deepEqual(nodeAt(s, 1, h, 0.09), base);
  }
assert.ok(nodeAt(0.5, 1, 3.66, 0.08)[1] > 2.5);
const text = [],
  ctx = new Proxy(
    { measureText: () => ({ width: 55 }), fillText: (t) => text.push(t) },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
const tag = labels(),
  W = { time: 0, ball: { owner: [0, 0] }, bodies: [[{}], [{}]] };
const info = { name: ([s]) => (s ? 'B' : 'A'), number: () => 9, ctl: { receiver: { side: 1, i: 0 } } };
const boxes = [];
boxes[0] = [70, 50, 85, 75];
boxes[11] = [170, 50, 185, 75];
tag(ctx, W, info, boxes, [90, 75, 100, 85], 300, 300);
W.ball = { flight: { kind: 'ground', t: 0.7, dur: 1 }, owner: null };
tag(ctx, W, info, boxes, [115, 70, 125, 80], 300, 300);
assert.deepEqual(text, [9, 'A', 9, 'B']);
console.log('Futbolcu, kale filesi, top teması ve isim geçişi doğrulandı.');
