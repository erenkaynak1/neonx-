const { sin, cos, PI, hypot, min, max, sqrt } = Math;
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]],
  sub = (a, b) => add(a, b, -1),
  mul = (a, k) => a.map((x) => x * k);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => mul(a, 1 / (hypot(...a) || 1)),
  mix = (a, b, t) => add(a, sub(b, a), t),
  up = [0, 0, 1];
const sat = (k) => min(1, max(0, k)),
  ease = (k) => ((k = sat(k)), k * k * (3 - 2 * k));
function axis(z, x) {
  z = norm(z);
  let y = norm(cross(z, x));
  return [cross(y, z), y, z];
}
function bend(a, b, dir, length) {
  const v = sub(b, a),
    mid = mix(a, b, 0.5),
    d = norm(v);
  return add(mid, norm(add(dir, d, -dot(dir, d))), sqrt(max(0, length * length - dot(v, v) * 0.25)));
}
function loc(o, b, x, y, z) {
  return add(add(add(o, b[0], x), b[1], y), b[2], z);
}
export const unit = 1.69,
  height = 1.32;
const delta = (p, b) => [(b.x - p.x) * 0.68, (b.y - p.y) * 1.05, b.z || 0];
export function pose(p, j, k, a, t, ball) {
  const g = p.gk,
    speed = hypot(p.vx * 0.68, p.vy * 1.05),
    run = sat(speed / 6);
  const shot = a.kind === 'kick',
    slide = a.kind === 'slide' || a.kind === 'lunge';
  const save = a.keeper,
    dive = save && a.kind !== 'set',
    crouch = g ? 0.13 : 0;
  const contact = shot || slide || save,
    reach = contact
      ? ease((t + (save ? 15 : slide ? 11 : 6)) / (save ? 15 : slide ? 11 : 6)) *
        ease(1 - (save ? t - 8 : t) / (save ? 34 : slide ? 20 : 13))
      : 0;
  const wind = shot ? ease((t + 16) / 9) * ease(-t / 7) : 0;
  const follow = shot ? ease(t / 5) * ease((17 - t) / 12) : 0;
  const anticipation = save ? ease((t + 26) / 10) * ease(-t / 14) : 0;
  const duel = p.state === 'duel' ? sin(PI * sat(p.stateT / 0.6)) : 0;
  const jump = p.state === 'jump' ? sin(PI * sat(p.stateT / 0.55)) : 0;
  const stumble = p.state === 'beaten' ? sin(PI * sat(p.stateT / 0.65)) : 0;
  const angle =
    p.face +
    (shot || slide
      ? Math.atan2(sin(a.aim - p.face), cos(a.aim - p.face)) * min(0.95, reach + wind * 0.78 + follow * 0.6)
      : 0);
  const right = [sin(angle), -cos(angle), 0],
    dir = [cos(angle), sin(angle), 0],
    flat = [right, dir, up];
  const actionDir = contact ? norm([a.v[0], a.v[1], 0]) : dir;
  const stride = p.stride * 1.39 + j * 2.2,
    beat = cos(stride) * run;
  const slideAmt = slide ? reach * (a.kind === 'slide' ? 1 : 0.52) : 0;
  const bodyDir = dive ? norm(mix(up, actionDir, reach)) : up;
  const lean =
    0.09 +
    0.28 * run +
    crouch +
    0.29 * anticipation +
    0.18 * duel +
    0.54 * stumble -
    0.89 * slideAmt -
    0.19 * wind +
    0.17 * follow;
  const z =
    0.935 +
    0.05 * run * cos(stride * 2) -
    crouch -
    0.2 * anticipation -
    0.42 * slideAmt -
    0.09 * duel +
    0.36 * jump -
    0.13 * stumble -
    (dive ? 0.55 * reach : save ? 0.25 * reach : 0);
  const hip = add([0, 0, z], actionDir, -slideAmt * 0.2 - (dive ? -0.04 * reach : 0));
  const spine = norm(add(bodyDir, dir, lean * (1 - (dive ? reach : 0))));
  const twist = beat * 0.21 + (shot ? -wind * 0.32 + follow * 0.49 : 0) * (a.foot || 1);
  const basis = axis(spine, add(right, dir, twist));
  const top = add(hip, spine, 0.64);
  const parts = [];
  const put = (name, at, B = basis, sz = [1, 1, 1], material = null) => parts.push({ name, at, B, sz, material });
  const bone = (name, from, to, material = null) => {
    const v = sub(to, from);
    put(name, from, axis(v, right), [1, 1, hypot(...v)], material);
  };
  put('hip', hip, flat);
  put('shirt', hip, basis, [1.06, 1.04, 0.64]);
  // Raised neck binding and shoulder piping follow the turning torso.
  put('tape', loc(hip, basis, 0, 0, 0.616), basis, [2.52, 2.37, 0.72], 'ink');
  for (const side of [-1, 1]) {
    put('patch', loc(hip, basis, side * 0.197, 0, 0.605), basis, [1.64, 6.6, 0.68], 'detail');
  }
  put('neck', top);
  const head = loc(top, basis, 0, 0.035, 0.17);
  put('head', head);
  const style = (j * 7 + 3) % 5;
  put('crop', head, basis, style === 1 ? [1, 1, 0.92] : [1.04, 1.03, 1.08]);
  if (style === 3) {
    for (let n = -1; n <= 1; n++)
      put('tuft', loc(head, basis, n * 0.078, 0.065, 0.183 - n * 0.025), basis, [0.92, 1.28, 0.93]);
  }
  if (style === 0 || style === 2)
    for (let l = 0; l < 7; l++)
      put('tuft', loc(head, basis, 0.104 * cos((l * PI * 2) / 7), 0.115 * sin((l * PI * 2) / 7), 0.146), basis, [
        1,
        1,
        style === 0 ? 0.9 : 1.33,
      ]);
  if (style === 4) put('tuft', loc(head, basis, 0, -0.165, 0.14), basis, [1.25, 1.15, 1.26]);
  put('nose', loc(head, basis, 0, 0.158, -0.032));
  put('patch', loc(hip, basis, -0.117, 0.169, 0.44), basis, [1.13, 1, 1.12]);

  for (const s of [-1, 1]) {
    put('ear', loc(head, basis, s * 0.142, -0.017, -0.027));
    put('eye', loc(head, basis, s * 0.061, 0.155, 0.009));
    const base = loc(hip, flat, s * 0.116, -s * beat * 0.035, 0),
      phase = stride + (s < 0 ? PI : 0);
    let ankle = loc(
      [0, 0, 0],
      flat,
      s * (0.186 + crouch + 0.08 * duel),
      0.48 * run * cos(phase) + s * 0.08,
      0.079 + run * 0.46 * max(0, -sin(phase)) ** 1.5 + jump * 0.47,
    );
    if (g) ankle = add(ankle, right, s * anticipation * 0.15);
    const active = s === a.foot;
    if (shot && active) ankle = mix(ankle, loc(hip, flat, s * 0.18, -0.72, -0.44), wind);
    if ((shot || slide) && active) {
      const len = min(1.07, max(0.025, (a.d - 0.32) / (unit * k) - 0.1));
      const dest = add([0, 0, 0.1], actionDir, len);
      if (t > 0 && shot) {
        dest[2] += 0.44 * follow;
        dest[0] += dir[0] * 0.19 * follow;
        dest[1] += dir[1] * 0.19 * follow;
      }
      ankle = mix(ankle, dest, reach);
    } else if (shot || slide)
      ankle = mix(ankle, loc([0, 0, 0], flat, s * 0.215, slide ? 0.42 : 0.04, 0.085), min(1, reach + wind));
    if (dive) ankle = mix(ankle, add(loc(hip, flat, 0, s * 0.21, s * 0.12), actionDir, -0.84), reach);
    if (ball?.owner === j && !contact && ball.z < 0.28) {
      const v = delta(p, ball),
        d = hypot(...v);
      if ((dot(v, right) > 0 ? 1 : -1) === s && d < 1.38)
        ankle = mix(ankle, add([0, 0, 0.08], norm(v), max(0, (d - 0.39) / (unit * k))), ease((1.38 - d) / 0.56));
    }
    const knee = bend(base, ankle, add(dir, right, s * 0.16), 0.46);
    bone('shorts', base, knee);
    bone('sock', knee, ankle);
    put('boot', ankle, flat);
    put('patch', loc(ankle, flat, 0, 0.108, 0.052), flat, [1.45, 1.9, 0.36], 'kit');
    put('tape', mix(knee, ankle, 0.34), axis(sub(ankle, knee), right), [1.51, 1.41, 0.46], 'kit');
    const sh = loc(hip, basis, s * 0.247, 0, 0.52);
    let wrist = loc(
      sh,
      flat,
      s * (0.156 + 0.09 * run + 0.19 * duel + 0.26 * jump),
      0.125 - s * 0.42 * beat,
      -0.535 + 0.2 * run - 0.106 * s * beat + 0.55 * jump,
    );
    if (shot || slide)
      wrist = mix(
        wrist,
        loc(sh, flat, s * (active ? 0.31 : 0.56), active ? -0.31 : 0.11, active ? -0.23 : -0.045),
        min(1, reach + wind),
      );
    if (g) wrist = loc(sh, flat, s * (0.21 + anticipation * 0.17), 0.265, -0.41 + 0.08 * anticipation);
    if (save) {
      let dest = add([0, 0, 0.105], actionDir, min(1.65, max(0.1, (a.d - 0.18) / (unit * k))));
      dest = add(dest, [-actionDir[1], actionDir[0], 0], s * 0.082);
      const v = sub(dest, sh);
      if (hypot(...v) > 0.76) dest = add(sh, norm(v), 0.76);
      wrist = mix(wrist, dest, reach);
    }
    const elbow = bend(
      sh,
      wrist,
      add(add(dir, up, 0.65), right, -s * 0.63).map((c) => -c),
      0.318,
    );
    bone('arm', sh, elbow);
    bone('lower', elbow, wrist, g ? 'ink' : null);
    put(g ? 'glove' : 'hand', wrist, axis(sub(wrist, elbow), right));
    if (g || (s === 1 && j % 3 === 1)) put('tape', mix(elbow, wrist, 0.79), axis(sub(wrist, elbow), right));
  }
  return { parts, k };
}
