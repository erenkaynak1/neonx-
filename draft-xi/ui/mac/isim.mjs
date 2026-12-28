export function labels() {
  let prev = null,
    held = null,
    until = 0;
  return (g, W, info, boxes, ball, width, height) => {
    const f = W.ball.flight,
      rc = info.ctl?.receiver;
    let key = W.ball.owner;
    if (!key && rc && Number.isInteger(rc.i) && f && f.t > f.dur * 0.43 && f.kind !== 'shot') key = [rc.side, rc.i];
    if (!key)
      for (let j = 0; j < 22; j++) {
        const p = W.bodies[Math.floor(j / 11)][j % 11];
        if (
          p &&
          ['set', 'diveL', 'diveR'].includes(p.state) &&
          Math.hypot((p.x - W.ball.x) * 0.68, (p.y - W.ball.y) * 1.05) < 3.4
        ) {
          key = [Math.floor(j / 11), j % 11];
          break;
        }
      }
    if (info.dim > 0.6) {
      held = null;
      prev = null;
      return;
    }
    if (key) {
      held = key;
      until = W.time + 0.32;
    } else if (W.time < until && until - W.time <= 0.33) key = held;
    if (!key) return;
    const [s, i] = key,
      j = 11 * s + i,
      box = boxes[j];
    if (!box) return;
    const [l, t, r, b] = box,
      x = (l + r) / 2,
      y = (t + b) / 2;
    const size = Math.max(11, Math.min(16, Math.round(width / 38))),
      h = size + 9;
    g.save();
    g.font = 'bold ' + size + 'px system-ui,sans-serif';
    const name = info.name(key),
      col = s ? '#38e0ff' : '#bdff18';
    const w = Math.min(width - 12, Math.ceil(g.measureText(name).width) + size * 2.6);
    const gap = h / 2 + 5;
    const options = [
      [x, t - gap],
      [x, b + gap],
      [l - w / 2 - 6, y],
      [r + w / 2 + 6, y],
      [l - w / 2, t - gap],
      [r + w / 2, t - gap],
      [l - w / 2, b + gap],
      [r + w / 2, b + gap],
    ];
    for (let n = 1; n <= 3; n++) {
      options.push([x, t - gap - n * h], [x, b + gap + n * h]);
    }
    const obstacles = [...boxes.filter(Boolean), ball];
    const order = options.map((_, k) => k);
    if (prev?.j === j && prev.k < 8) order.unshift(prev.k);
    for (const k of order) {
      const [cx, cy] = options[k],
        X = Math.max(4, Math.min(width - w - 4, cx - w / 2)),
        Y = cy - h / 2;
      if (
        Y < 3 ||
        Y + h > height - 3 ||
        obstacles.some(([a, b, c, d]) => X < c + 2 && X + w > a - 2 && Y < d + 2 && Y + h > b - 2)
      )
        continue;
      prev = { j, k };
      g.beginPath();
      if (g.roundRect) g.roundRect(X, Y, w, h, 5);
      else g.rect(X, Y, w, h);
      g.fillStyle = 'rgba(6,13,19,.92)';
      g.fill();
      g.lineWidth = 0.8;
      g.strokeStyle = col;
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = col;
      g.fillText(info.number(s, i), X + size, Y + h / 2);
      g.fillStyle = '#f7fbff';
      g.textAlign = 'left';
      g.fillText(name, X + size * 1.98, Y + h / 2, w - size * 2.3);
      break;
    }
    g.restore();
  };
}
