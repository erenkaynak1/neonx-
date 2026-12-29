import { HZ } from './physics.mjs';

// Recycle the 22 render bodies. Coordinates in the match renderer are percentages.
export function project(w, v) {
  v.time = w.tick / HZ;
  for (const p of w.players) {
    const list = v.bodies[p.s];
    if (p.sentOff) {
      list[p.i] = null;
      continue;
    }
    const b = (list[p.i] ??= {});
    b.gk = p.gk;
    b.face = p.face;
    b.stride = p.stride;
    b.x = p.x / 0.68;
    b.y = p.y / 1.05;
    b.px = (p.prevX ?? p.x) / 0.68;
    b.py = (p.prevY ?? p.y) / 1.05;
    b.vx = p.vx / 0.68;
    b.vy = p.vy / 1.05;
    b.state = '';
    b.stateT = 0;
    if (p.jump) {
      b.state = 'jump';
      b.stateT = 0.55 * (1 - (w.tick - p.jump.start) / (2 * HZ * p.jump.rise));
    } else if (p.kick > w.tick) {
      b.state = 'kick';
      b.stateT = (p.kick - w.tick) / HZ;
    } else if (p.poseUntil > w.tick) {
      b.state = p.poseKind;
      b.stateT = (p.poseUntil - w.tick) / HZ;
    }
  }
  const b = w.ball,
    q = v.ball;
  q.px = q.x = b.x / 0.68;
  q.py = q.y = b.y / 1.05;
  q.pz = q.z = b.z;
  q.vx = b.vx / 0.68;
  q.vy = b.vy / 1.05;
  q.owner = w.owner ? (v.pairs ??= w.players.map((p) => [p.s, p.i]))[w.owner.id] : null;
}
