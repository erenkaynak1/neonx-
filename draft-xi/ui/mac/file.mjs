// x and y in projected pitch metres. Front and rear supports stay anchored.
export function nodeAt(s, v, h, t, power = 1) {
  const x = 7.32 * s,
    dist = Math.abs(x - h),
    pin = Math.min(1, Math.min(x, 7.32 - x) / 0.86);
  const delay = (Math.sqrt(dist * dist + 0.16) - 0.4) / 15 + (1 - v) * 0.038,
    a = Math.max(0, t - delay);
  const envelope = Math.max(0, Math.min(1, (1.3 - t) / 0.3));
  const ramp = Math.min(1, a / 0.046);
  const kick = (2 * ramp - ramp * ramp) * power * pin * envelope * Math.exp((-dist * dist) / 2.6) * Math.pow(v, 1.4);
  const pulse = kick * (1.11 * Math.sin(13 * a) * Math.exp(-5.9 * a) + 0.18 * Math.sin(25 * a) * Math.exp(-6 * a));
  const ripple = 0.085 * ramp * pin * envelope * Math.sin(22 * a) * Math.exp(-4 * a - dist * 0.35) * v;
  return [x + (h - x) * pulse * 0.12, 2 * v + 0.07 * Math.sin(Math.PI * s) * v + pulse + ripple];
}
export function net(g, x, y, u, side, hit, age, power, screenHeight) {
  if (y > screenHeight + 4 * u || y < -4 * u) return;
  g.save();
  g.translate(x, y);
  g.scale(u, side * u);
  const cols = u < 20 ? 22 : 36,
    rows = u < 20 ? 6 : 10;
  const grid = Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i) => nodeAt(i / cols, j / rows, hit, age, power)),
  );
  function trace(row) {
    g.moveTo(...row[0]);
    for (let i = 1; i < row.length; i++) g.lineTo(...row[i]);
  }
  g.beginPath();
  trace(grid[rows]);
  g.lineTo(7.32, 0);
  g.lineTo(0, 0);
  g.closePath();
  g.fillStyle = 'rgba(10,26,30,.19)';
  g.fill();
  g.beginPath();
  for (let j = 1; j < rows; j++) trace(grid[j]);
  for (let i = 1; i < cols; i++) trace(grid.map((r) => r[i]));
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(238,252,255,.49)';
  g.lineWidth = Math.max(0.013, 0.62 / u);
  g.stroke();
  g.beginPath();
  trace(grid[rows]);
  g.lineTo(7.32, 0);
  g.moveTo(0, 0);
  g.lineTo(0, 2);
  g.lineWidth = Math.max(0.029, 0.95 / u);
  g.strokeStyle = 'rgba(234,249,255,.78)';
  g.stroke();
  for (const dx of [0, 7.32]) {
    g.beginPath();
    g.moveTo(dx, 0);
    g.lineTo(dx, 2);
    g.strokeStyle = '#a5bdbe';
    g.lineWidth = 0.058;
    g.stroke();
    g.beginPath();
    g.arc(dx, 2, 0.048, 0, Math.PI * 2);
    g.fillStyle = '#f6ffff';
    g.fill();
  }
  g.lineCap = 'round';
  for (const [dy, color, width] of [
    [0.05, '#07141499', 0.155],
    [0, '#d2dedf', 0.124],
    [-0.022, '#fff', 0.073],
  ]) {
    g.beginPath();
    g.moveTo(0, dy);
    g.lineTo(7.32, dy);
    g.lineWidth = Math.max(width, 1.45 / u);
    g.strokeStyle = color;
    g.stroke();
  }
  for (const dx of [0, 7.32]) {
    g.beginPath();
    g.arc(dx, 0, 0.088, 0, Math.PI * 2);
    g.fillStyle = '#fff';
    g.fill();
  }
  g.restore();
}
