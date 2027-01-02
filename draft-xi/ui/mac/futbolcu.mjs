import { pose } from './rig.mjs?v=2';
import { raster } from './draw.mjs?v=3';
import mesh from './forma.mjs?v=1';

const { hypot, round, max, min, sin, cos, PI } = Math;
const number = (pair) => (pair ? 11 * pair[0] + pair[1] : -1);

// Read-only adapter. The simulation keeps all positions, timing and ownership.
export function action(p, b, flight, flip, previous, preparing) {
  const kind = p.state,
    keeper = kind === 'set' || kind === 'diveL' || kind === 'diveR';
  const kick = kind === 'kick',
    slide = kind === 'slide' || kind === 'lunge';
  if (!keeper && !kick && !slide && !preparing) return {};
  const sign = flip ? -1 : 1;
  // (preparing: the seconds until he strikes it, or true while he waits for the run)
  let target = b,
    t = typeof preparing === 'number' ? -min(9, preparing * 50) : -7;
  if (kick) {
    if (flight) target = { x: flight.fx, y: flight.fy };
    t = max(0, ((flight?.kind === 'shot' ? 0.35 : 0.25) - p.stateT) * 50 - 1);
  } else if (keeper) {
    if (flight?.kind === 'shot') {
      target = { x: flight.tx, y: flight.ty };
      t = -min(26, (flight.dur - flight.t) * 50);
    } else if (previous?.keeper) {
      return {
        ...previous,
        t: min(42, max(0, previous.t) + (previous.remaining - p.stateT) * 50),
        remaining: p.stateT,
      };
    } else t = max(0, (0.7 - p.stateT) * 50);
  } else if (slide) t = max(0, (0.45 - p.stateT) * 50 - 1);
  if ((kick || slide) && previous?.kind === kind && p.stateT <= previous.remaining)
    return { ...previous, t, remaining: p.stateT };
  const v = [(target.x - p.x) * 0.68 * sign, (target.y - p.y) * 1.05 * sign, 0];
  return {
    kind: preparing && !slide && !kick && !keeper ? 'kick' : kind,
    v,
    d: hypot(...v),
    t,
    remaining: p.stateT,
    keeper,
    aim: Math.atan2(v[1], v[0]),
    foot: sin(p.face) * v[0] - cos(p.face) * v[1] > 0 ? 1 : -1,
  };
}

export function athletes() {
  const atlas = new Image();
  atlas.src = new URL('./kosu.webp?v=3', import.meta.url).href;
  const paint = raster(mesh, 160),
    states = [],
    sizes = Array(22).fill(1);
  let last = 0,
    previousFlip;
  return (ctx, list, W, info, u, V, cw, ch, ball) => {
    const boxes = [],
      owner = number(W.ball.owner),
      flip = !!info.flip;
    if (previousFlip !== flip || W.time < last || info.dim > 0.95) {
      states.length = 0;
      sizes.fill(1);
    }
    previousFlip = flip;
    const dt = min(0.15, max(0, W.time - last));
    last = W.time;
    for (const row of list) {
      const { s, i, b, x, y } = row,
        j = s * 11 + i;
      const gk = b.gk ?? W.lineup[s][i].mevki === 'GK';
      const p = {
        x: b.x,
        y: b.y,
        gk,
        face: b.face + (flip ? PI : 0),
        stride: b.stride,
        vx: b.vx,
        vy: b.vy,
        state: b.state,
        stateT: b.stateT,
      };
      const a = action(
        p,
        ball,
        W.ball.flight,
        flip,
        states[j],
        j === owner && (!!info.ctl?.windup || (b.aim?.until > W.time && min(9, b.aim.until - W.time))),
      );
      states[j] = a;
      const X = x * V.z + V.ox,
        Y = y * V.z + V.oy,
        U = u * V.z;
      if (X < -4 * U || Y < -4 * U || X > cw + 4 * U || Y > ch + 4 * U) continue;
      let minSq = 9 * u * u;
      for (const other of list) if (other !== row) minSq = min(minSq, (x - other.x) ** 2 + (y - other.y) ** 2);
      const close = Math.sqrt(minSq) / u;
      const wanted = 0.87 + 0.29 * max(0, min(1, (close - 0.65) / 1.75));
      const k = (sizes[j] += (wanted - sizes[j]) * (1 - Math.exp(-dt * (wanted < sizes[j] ? 19 : 5))));
      const h = u * k,
        variant = gk ? 0 : 1 + (i % 2),
        model = [0, 1, 4, 11, 12, 14][s * 3 + variant];
      ctx.fillStyle = 'rgba(0,8,12,.42)';
      ctx.beginPath();
      ctx.ellipse(x + 0.1 * h, y + 0.05 * h, 0.78 * h, 0.36 * h, -0.18, 0, 7);
      ctx.fill();
      if (atlas.naturalWidth === 3072 && atlas.naturalHeight === 2688 && atlas.complete && !p.state && j !== owner && !a.kind) {
        const speed = hypot(p.vx * 0.68, p.vy * 1.05),
          frames = speed < 3.5 ? 8 : 12;
        const phase = (p.stride * 1.39 + model * 2.2) / (2 * PI);
        const col = ((round((p.face * 8) / PI) % 16) + 16) % 16;
        const frame = speed < 0.4 ? 0 : (frames === 8 ? 1 : 9) + ((round(phase * frames) % frames + frames) % frames);
        ctx.drawImage(
          atlas,
          (variant * 16 + col) * 64,
          (21 * s + frame) * 64,
          64,
          64,
          x - 2.5 * h,
          y - 3.4375 * h,
          5 * h,
          5 * h,
        );
        boxes[j] = [X - 1.18 * h * V.z, Y - 3 * h * V.z, X + 1.18 * h * V.z, Y + 1.5 * h * V.z];
      } else {
        const carried = {
          owner: owner === j ? model : -1,
          x: flip ? 2 * p.x - ball.x : ball.x,
          y: flip ? 2 * p.y - ball.y : ball.y,
          z: ball.z,
        };
        const spr = paint(pose(p, model, k, a, a.t || 0, carried), model);
        ctx.drawImage(spr, x - 4 * u, y - 4 * u, 8 * u, 8 * u);
        boxes[j] = spr.bounds.map((d, m) => (m % 2 ? Y + d * U : X + d * U));
      }
    }
    return boxes;
  };
}
