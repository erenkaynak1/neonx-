import { unit, height } from './rig.mjs?v=2';
export function raster(mesh, N = 192) {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'),
    im = g.createImageData(N, N),
    pix = im.data,
    Z = new Float32Array(N * N);
  const vs = new Float32Array(8192);
  const palettes = Array.from({ length: 22 }, (_, j) => {
    const kit = j === 0 ? [255, 186, 20] : j === 11 ? [255, 84, 162] : j < 11 ? [195, 255, 29] : [39, 238, 255];
    return {
      kit,
      ink: [16, 26, 39],
      shade: kit.map((x) => x * 0.63),
      white: [248, 254, 255],
      detail: [245, 255, 241],
      shoe: [42, 50, 64],
      skin: [
        [215, 138, 90],
        [132, 74, 46],
        [252, 180, 117],
        [174, 100, 61],
        [248, 166, 107],
      ][(j * 3) % 5],
      hair: [
        [34, 21, 17],
        [154, 102, 49],
        [21, 18, 22],
        [109, 71, 35],
        [33, 24, 19],
      ][j % 5],
    };
  });
  return ({ parts, k }, j) => {
    let left = N,
      right = 0,
      top = N,
      bottom = 0;
    pix.fill(0);
    Z.fill(-99);
    const palette = palettes[j],
      u = (N / 8) * k;
    for (const {
      name,
      B: [a, b, d],
      at: o,
      sz,
      material,
    } of parts) {
      const { p, t } = mesh[name];
      for (let i = 0, h = 0; i < p.length; i++, h += 4) {
        const v = p[i],
          x = v[0] * sz[0],
          y = v[1] * sz[1],
          z = v[2] * sz[2];
        const X = o[0] + a[0] * x + b[0] * y + d[0] * z,
          Y = o[1] + a[1] * x + b[1] * y + d[1] * z,
          H = o[2] + a[2] * x + b[2] * y + d[2] * z;
        vs[h] = N / 2 + X * unit * u;
        vs[h + 1] = N / 2 - (Y * unit + H * height) * u;
        vs[h + 2] = H * 0.9 - Y * 0.7;
        const nx = a[0] * v[3] + b[0] * v[4] + d[0] * v[5],
          ny = a[1] * v[3] + b[1] * v[4] + d[1] * v[5],
          nz = a[2] * v[3] + b[2] * v[4] + d[2] * v[5];
        vs[h + 3] =
          0.49 +
          0.62 * Math.max(0, -nx * 0.56 - ny * 0.29 + nz * 0.78) +
          0.29 * Math.max(0, nx * 0.86 + ny * 0.44 + nz * 0.19);
      }
      for (const tri of t) {
        const A = 4 * tri[0],
          B = 4 * tri[1],
          C = 4 * tri[2],
          x = vs[A],
          y = vs[A + 1],
          dx = vs[B] - x,
          dy = vs[B + 1] - y,
          ex = vs[C] - x,
          ey = vs[C + 1] - y;
        const x0 = Math.max(0, Math.ceil(x + Math.min(0, dx, ex))),
          x1 = Math.min(N - 1, x + Math.max(0, dx, ex)),
          y0 = Math.max(0, Math.ceil(y + Math.min(0, dy, ey))),
          y1 = Math.min(N - 1, y + Math.max(0, dy, ey));
        if (x0 > x1 || y0 > y1) continue;
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-7) continue;
        const col = palette[material || tri[3]];
        for (let r = y0; r <= y1; r++)
          for (let l = x0; l <= x1; l++) {
            const s = ((l - x) * ey - (r - y) * ex) / det,
              w = ((r - y) * dx - (l - x) * dy) / det,
              h = 1 - s - w;
            if (s < 0 || w < 0 || h < 0) continue;
            const off = r * N + l,
              dep = h * vs[A + 2] + s * vs[B + 2] + w * vs[C + 2];
            if (dep <= Z[off]) continue;
            left = Math.min(left, l);
            right = Math.max(right, l);
            top = Math.min(top, r);
            bottom = Math.max(bottom, r);
            Z[off] = dep;
            const L = h * vs[A + 3] + s * vs[B + 3] + w * vs[C + 3],
              q = off * 4;
            const light = col === palette.kit || col === palette.shade ? 0.22 + L * 0.89 : L;
            const sheen = Math.max(0, L - 0.94) * (col === palette.hair ? 100 : 64);
            pix[q] = col[0] * light + sheen;
            pix[q + 1] = col[1] * light + sheen;
            pix[q + 2] = col[2] * light + 4 + sheen;
            pix[q + 3] = 255;
          }
      }
    }
    // Only opaque body pixels seed the one-pixel navy rim.
    for (let y = Math.max(1, top - 1); y <= Math.min(N - 2, bottom + 1); y++) {
      for (let x = Math.max(1, left - 1); x <= Math.min(N - 2, right + 1); x++) {
        const a = (y * N + x) * 4 + 3;
        if (!pix[a] && (pix[a - 4] === 255 || pix[a + 4] === 255 ||
            pix[a - N * 4] === 255 || pix[a + N * 4] === 255)) {
          pix[a - 3] = 4;
          pix[a - 2] = 12;
          pix[a - 1] = 29;
          pix[a] = 224;
        }
      }
    }
    g.putImageData(im, 0, 0);
    c.bounds = [left - 1, top - 1, right + 2, bottom + 2].map((x) => (x * 8) / N - 4);
    return c;
  };
}
