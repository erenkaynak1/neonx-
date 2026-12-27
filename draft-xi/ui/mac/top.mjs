// Truncated icosahedron, shaded on the unit sphere.
export function football() {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  const g = c.getContext('2d'),
    im = g.createImageData(48, 48),
    D = im.data;
  const verts = [],
    faces = [],
    phi = (1 + Math.sqrt(5)) / 2;
  for (const a of [-1, 1]) for (const b of [-phi, phi]) verts.push([0, a, b], [b, 0, a], [a, b, 0]);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      for (let k = j + 1; k < 12; k++) {
        const a = verts[i],
          b = verts[j],
          d = verts[k];
        if (Math.min(dot(a, b), dot(b, d), dot(a, d)) < 1) continue;
        const v = a.map((x, l) => x + b[l] + d[l]);
        faces.push(v.map((x) => x / Math.hypot(...v)));
      }
  const m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return (ctx, x, y, r, dx, dy) => {
    const len = Math.hypot(dx, dy) || 1,
      angle = Math.min(0.91, len / 0.44),
      a = -dy / len,
      b = dx / len;
    const C = Math.cos(angle),
      S = Math.sin(angle),
      T = 1 - C;
    if (dx || dy)
      for (let i = 0; i < 9; i += 3) {
        const u = m[i],
          v = m[i + 1],
          w = m[i + 2];
        m[i] = u * (C + a * a * T) + v * a * b * T - w * b * S;
        m[i + 1] = u * a * b * T + v * (C + b * b * T) + w * a * S;
        m[i + 2] = u * b * S - v * a * S + w * C;
      }
    D.fill(0);
    for (let i = 0; i < 2304; i++) {
      const X = ((i % 48) - 23.5) / 24,
        Y = (Math.floor(i / 48) - 23.5) / 24,
        Z = Math.sqrt(1 - X * X - Y * Y);
      if (!Z) continue;
      const q = [m[0] * X + m[1] * Y + m[2] * Z, m[3] * X + m[4] * Y + m[5] * Z, m[6] * X + m[7] * Y + m[8] * Z];
      let hi = -1,
        lo = -1,
        vmax = -2;
      for (const f of faces) {
        const z = dot(q, f);
        if (z > hi) {
          lo = hi;
          hi = z;
        } else if (z > lo) lo = z;
      }
      for (const v of verts) vmax = Math.max(vmax, dot(q, v));
      const cut = vmax - 1.9525 * hi;
      const dark = cut > 0,
        edge = dark ? 1 : Math.min(1, (hi - lo) * 95);
      const light = 0.64 + 0.43 * Math.max(0, -X * 0.44 - Y * 0.59 + Z * 0.68);
      const val = light * (dark ? 23 : 244) * (0.73 + 0.27 * edge);
      const shine = 55 * Math.pow(Math.max(0, -X * 0.29 - Y * 0.34 + Z * 0.893), 38);
      const h = i * 4;
      D[h] = val + shine;
      D[h + 1] = val + shine + (dark ? 11 : 5);
      D[h + 2] = val + shine + (dark ? 23 : 9);
      D[h + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0b1626';
    ctx.strokeStyle = '#071322';
    ctx.lineWidth = Math.max(1.3, r * 0.13);
    ctx.stroke();
    ctx.fill();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(c, x - r, y - r, 2 * r, 2 * r);
    ctx.restore();
  };
}
