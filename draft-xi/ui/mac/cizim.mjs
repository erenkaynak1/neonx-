// Draft XI 2D — rendering (prompt §1 Rendering Engine, §9 animations, §11 performance).
// Canvas renderer, independent of the simulation: it reads body and ball state and interpolates between the last
// two physics steps (alpha), so motion stays smooth at any frame rate. The pitch is drawn once into an offscreen
// canvas and reused; each frame draws 22 players and the ball only. Coordinates come in 0–100 pitch units.
// The glowing player discs are drawn once into small sprites and stamped each frame (2026-12): a canvas glow
// (shadowBlur) on 22 discs every frame was the most expensive thing on a phone. Each man shows which way he faces
// (a chevron), his stride and lean grow with his speed and a sprinter leaves a short streak — so a run in behind or a
// recovery sprint reads at a glance.
import { MX, MY, GOAL_HALF, BOX } from './saha.mjs?v=2';

const COL = ['#baff18', '#2fe0ff'], KEEPER = ['#ffd34d', '#ff8ad8'], DARK = '#070b0a';

// Where the name of the man on the ball goes: under him, or over him when it would run off the bottom of the view (the
// taker of a corner, a keeper on his line), and moved in from the sides so it is never cut. All in the same pixels:
// `x, y` the man, `r` his marker, `w, h` the text, `view` the part of the pitch on screen. `up`: it is over him now, and
// it stays there until there is clear room again (no flicker while he moves along the edge).
export function nameSpot(x, y, r, w, h, view, up = false) {
  const over = y + r * 2.2 + h / 2 + (up ? r * 0.6 : 0) > view.b;
  const lo = view.l + w / 2, hi = view.r - w / 2;
  return { x: lo > hi ? (view.l + view.r) / 2 : Math.min(hi, Math.max(lo, x)), y: y + (over ? -2.2 : 2.2) * r, up: over };
}

export function createRenderer(canvas, W, info) {
  const ctx = canvas.getContext('2d');
  let dpr = 1, cw = 0, ch = 0, pitch = null, box = { x: 0, y: 0, w: 1, h: 1 };
  const cues = [];   // short-lived drawings: pass lines, net ripple, flashes
  let nameUp = null;  // whose name is drawn over him (see nameSpot)
  // broadcast camera: the whole pitch while the ball is played about; a measured zoom towards the goal for crosses,
  // corners, shots and goals. It eases in and out (never jumps) and only changes the view, never a position.
  const cam = { x: 50, y: 50, z: 1 };
  let camT = 0;
  let sprites = [];
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(200, r.width); ch = Math.max(240, r.height);
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    // fit a 68 × 105 pitch (plus a margin for the goals) into the canvas
    const m = cw < 330 ? 6 : 14, aspect = 68 / 105;   // small pitch panels (phones) waste less space
    let h = ch - m * 2, w = h * aspect;
    if (w > cw - m * 2) { w = cw - m * 2; h = w / aspect; }
    box = { x: (cw - w) / 2, y: (ch - h) / 2, w, h };
    pitch = drawPitch();
    sprites = [];
  }
  // a player disc (dark, or the keeper's colour) with his team's neon ring and glow, drawn at twice the screen
  // resolution so it stays sharp under the camera's zoom; one sprite per team and per keeper
  function sprite(s, keeper, r) {
    const key = s * 2 + (keeper ? 1 : 0), k = dpr * 2;
    const hit = sprites[key];
    if (hit && hit.r === r && hit.k === k) return hit;
    const col = COL[s], lw = Math.max(1.8, r * 0.28), half = r + lw / 2 + 4 + 12 / dpr;
    const c = document.createElement('canvas');
    c.width = c.height = Math.ceil(half * 2 * k);
    const g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, c.width / 2, c.height / 2);
    g.shadowColor = col; g.shadowBlur = (8 * k) / dpr;   // the same glow as before, in sprite pixels
    g.fillStyle = keeper ? KEEPER[s] : DARK; g.strokeStyle = col; g.lineWidth = lw;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
    return (sprites[key] = { c, r, k, half: c.width / k / 2 });
  }
  // home attacks upwards in the first half; the teams change ends at half time (the view turns round)
  const sx = (x) => box.x + ((info.flip ? 100 - x : x) / 100) * box.w;
  const sy = (y) => box.y + ((info.flip ? y : 100 - y) / 100) * box.h;
  const fa = (a) => (info.flip ? a + Math.PI : a);           // facing on screen
  const sx0 = (x) => box.x + (x / 100) * box.w, sy0 = (y) => box.y + ((100 - y) / 100) * box.h; // the pitch itself (symmetric)
  const unit = () => box.w / 68;                            // pixels per metre

  // NEON XI pitch: dark turf with soft mowing bands and a light pool in the middle, every line drawn twice — a lime
  // glow under a bright core — so the markings read as neon tubes
  let logo = null;
  { const im = new Image(); im.onload = () => { logo = im; pitch = drawPitch(); }; im.src = new URL('../../../assets/ui/logo-neon-xi.svg', import.meta.url).href; }
  function drawPitch() {
    const sx = sx0, sy = sy0, u = unit();
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, cw, ch);
    // turf
    g.save();
    g.shadowColor = 'rgba(220,245,255,.22)'; g.shadowBlur = 24; g.fillStyle = '#071a10'; g.fillRect(box.x, box.y, box.w, box.h); g.shadowBlur = 0;
    g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip();
    const pool = g.createRadialGradient(sx(50), sy(50), 0, sx(50), sy(50), box.h * 0.62);
    pool.addColorStop(0, '#11402a'); pool.addColorStop(0.55, '#0b2c1a'); pool.addColorStop(1, '#051309');
    g.fillStyle = pool; g.fillRect(box.x, box.y, box.w, box.h);
    for (let i = 0; i < 14; i++) if (i % 2) { g.fillStyle = 'rgba(186,255,24,.035)'; g.fillRect(box.x, box.y + (i * box.h) / 14, box.w, box.h / 14 + 0.5); }
    g.strokeStyle = 'rgba(255,255,255,.018)'; g.lineWidth = 1;                    // fine turf grain
    for (let x = box.x; x < box.x + box.w; x += Math.max(3, u * 0.9)) { g.beginPath(); g.moveTo(x, box.y); g.lineTo(x, box.y + box.h); g.stroke(); }
    if (logo) { const lw = box.w * 0.34, lh = lw * (logo.height / logo.width || 0.22); g.globalAlpha = 0.07; g.drawImage(logo, sx(50) - lw / 2, sy(50) - lh / 2, lw, lh); g.globalAlpha = 1; }
    const vig = g.createRadialGradient(sx(50), sy(50), box.h * 0.35, sx(50), sy(50), box.h * 0.75);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = vig; g.fillRect(box.x, box.y, box.w, box.h);
    g.restore();
    // markings as one path, stroked twice
    const lines = () => {
      g.beginPath();
      g.rect(box.x, box.y, box.w, box.h);
      g.moveTo(box.x, sy(50)); g.lineTo(box.x + box.w, sy(50));
      g.moveTo(sx(50) + 9.15 * u, sy(50)); g.arc(sx(50), sy(50), 9.15 * u, 0, Math.PI * 2);
      for (const end of [0, 100]) {
        const bx = sx(50 - BOX.halfW), bw = (2 * BOX.halfW / 100) * box.w;
        g.rect(bx, end === 0 ? sy(BOX.depth) : sy(100), bw, (BOX.depth / 100) * box.h);
        const sxx = sx(50 - BOX.sixHalfW), sw = (2 * BOX.sixHalfW / 100) * box.w;
        g.rect(sxx, end === 0 ? sy(BOX.sixDepth) : sy(100), sw, (BOX.sixDepth / 100) * box.h);
        const s = end === 0 ? 1 : -1, cy = sy(end + s * BOX.spot), r = 9.15 * u;
        const ang = Math.acos(Math.min(1, ((BOX.depth - BOX.spot) * MY) / 9.15));
        const a0 = end === 0 ? -Math.PI / 2 - ang : Math.PI / 2 - ang;
        g.moveTo(sx(50) + Math.cos(a0) * r, cy + Math.sin(a0) * r); g.arc(sx(50), cy, r, a0, a0 + 2 * ang);
      }
      for (const [x, y, a0] of [[0, 0, -Math.PI / 2], [100, 0, Math.PI], [0, 100, 0], [100, 100, Math.PI / 2]]) { g.moveTo(sx(x) + Math.cos(a0) * u, sy(y) + Math.sin(a0) * u); g.arc(sx(x), sy(y), u, a0, a0 + Math.PI / 2); }
    };
    const w = Math.max(1.2, u * 0.15);
    // neon white tubes: a soft white halo under a bright white core
    lines(); g.strokeStyle = 'rgba(225,245,255,.42)'; g.lineWidth = w * 2.8; g.shadowColor = 'rgba(235,250,255,.95)'; g.shadowBlur = 14; g.stroke();
    lines(); g.shadowBlur = 4; g.shadowColor = 'rgba(255,255,255,.9)'; g.strokeStyle = '#ffffff'; g.lineWidth = w; g.stroke(); g.shadowBlur = 0;
    const spot = (x, y, r) => { g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(235,250,255,.95)'; g.shadowBlur = 8; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; };
    spot(sx(50), sy(50), u * 0.38);
    for (const end of [0, 100]) {
      const s = end === 0 ? 1 : -1;
      spot(sx(50), sy(end + s * BOX.spot), u * 0.32);
      // goal and net (cyan frame, so the goals stand apart from the lines)
      const gx = sx(50 - GOAL_HALF), gw = (2 * GOAL_HALF / 100) * box.w, depth = 2 * u, gy = end === 0 ? sy(0) : sy(100) - depth;
      g.fillStyle = 'rgba(0,234,255,.10)'; g.fillRect(gx, gy, gw, depth);
      g.strokeStyle = 'rgba(0,234,255,.22)'; g.lineWidth = 1;
      for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(gx + (gw * i) / 8, gy); g.lineTo(gx + (gw * i) / 8, gy + depth); g.stroke(); }
      g.strokeStyle = '#bff8ff'; g.lineWidth = w * 1.3; g.shadowColor = 'rgba(0,234,255,.95)'; g.shadowBlur = 10; g.strokeRect(gx, gy, gw, depth); g.shadowBlur = 0;
    }
    return c;
  }
  const dot = (g, x, y, r) => { g.fillStyle = 'rgba(236,255,228,.7)'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

  function cue(c) { cues.push({ ...c, t0: performance.now() }); }

  function camera(now) {
    const dt = camT ? Math.min(0.1, (now - camT) / 1000) : 0; camT = now;
    const f = info.focus || null;
    const tz = f ? f.z : 1, tx = f ? f.x : 50, ty = f ? f.y : 50;
    const k = 1 - Math.exp(-dt * (f ? 1.8 : 1.3));          // ease: in a little quicker than out
    cam.z += (tz - cam.z) * k; cam.x += (tx - cam.x) * k * 1.4; cam.y += (ty - cam.y) * k * 1.4;
    // keep the view on the pitch: centre of the view in screen pixels, clamped so no empty space opens up
    const z = cam.z, hw = cw / (2 * z), hh = ch / (2 * z);
    let fx = sx(cam.x), fy = sy(cam.y);
    const gm = unit() * 2.8, x0 = box.x - 6, x1 = box.x + box.w + 6, y0 = box.y - gm, y1 = box.y + box.h + gm;   // the goals stay in view
    fx = x1 - x0 > 2 * hw ? Math.min(x1 - hw, Math.max(x0 + hw, fx)) : cw / 2;
    fy = y1 - y0 > 2 * hh ? Math.min(y1 - hh, Math.max(y0 + hh, fy)) : ch / 2;
    if (z < 1.001) { fx = cw / 2; fy = ch / 2; }
    return { z, ox: cw / 2 - fx * z, oy: ch / 2 - fy * z };
  }

  function draw(alpha) {
    if (!pitch) resize();
    const now = performance.now(), u = unit();
    const V = camera(now);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(dpr * V.z, 0, 0, dpr * V.z, dpr * V.ox, dpr * V.oy);
    ctx.drawImage(pitch, 0, 0, cw, ch);
    // short-lived cues under the players
    for (let n = cues.length - 1; n >= 0; n--) {
      const c = cues[n], age = (now - c.t0) / 1000;
      if (age > (c.life || 0.9)) { cues.splice(n, 1); continue; }
      const k = 1 - age / (c.life || 0.9);
      if (c.kind === 'line') {
        const ax = sx(c.a.x), ay = sy(c.a.y), bx2 = sx(c.b.x), by2 = sy(c.b.y);
        const gr = ctx.createLinearGradient(ax, ay, bx2, by2);
        gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, c.color);
        ctx.strokeStyle = gr; ctx.globalAlpha = 0.6 * k; ctx.lineWidth = Math.max(1.4, u * 0.26); ctx.lineCap = 'round'; ctx.setLineDash(c.dash ? [5, 6] : []);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx2, by2); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      } else if (c.kind === 'net') {
        // the goal at that end, drawn outwards from its line (the view turns round at half time)
        const line = sy(c.y > 50 ? 100 : 0), out = line < box.y + box.h / 2 ? -1 : 1;
        const gx = Math.min(sx(50 - GOAL_HALF), sx(50 + GOAL_HALF)), gw = (2 * GOAL_HALF / 100) * box.w, depth = 2 * u;   // (either way round)
        const hx = sx(c.x ?? 50);   // the net bellies out where the ball hit it
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * k})`; ctx.lineWidth = 1.6;
        for (let i = 0; i <= 8; i++) {
          const xi = gx + (gw * i) / 8, near = Math.exp(-(((xi - hx) / (gw * 0.28)) ** 2));
          const wob = Math.sin(age * 22 + i * 1.3) * 2.4 * k * k * (0.4 + near), bulge = out * depth * (1 + k * (0.15 * Math.sin((Math.PI * i) / 8) + 0.6 * near));
          ctx.beginPath(); ctx.moveTo(gx + (gw * i) / 8, line); ctx.lineTo(gx + (gw * i) / 8 + wob, line + bulge); ctx.stroke();
        }
      } else if (c.kind === 'oline') {
        // offside line: across the pitch at the second-last defender
        ctx.strokeStyle = '#ffd34d'; ctx.globalAlpha = 0.85 * Math.min(1, k * 2); ctx.lineWidth = 1.6; ctx.setLineDash([7, 5]);
        ctx.beginPath(); ctx.moveTo(box.x, sy(c.y)); ctx.lineTo(box.x + box.w, sy(c.y)); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      } else if (c.kind === 'ring') {
        // a duel: one thin ring that opens quickly and fades (ease-out), no flashing
        const e = 1 - (1 - age / (c.life || 0.9)) ** 3;
        ctx.strokeStyle = c.color; ctx.globalAlpha = 0.7 * k; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(sx(c.x), sy(c.y), u * (1.2 + e * 2.6), 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      }
    }
    const ball = W.ball;
    const bx = ball.px + (ball.x - ball.px) * alpha, by = ball.py + (ball.y - ball.py) * alpha, bz = ball.pz + (ball.z - ball.pz) * alpha;
    // players (back to front so nearer ones overlap correctly)
    const list = [];
    for (let s = 0; s < 2; s++) W.bodies[s].forEach((b, i) => { if (b) list.push({ b, s, i, x: sx(b.px + (b.x - b.px) * alpha), y: sy(b.py + (b.y - b.py) * alpha) }); });
    list.sort((p, q) => p.y - q.y);
    const r = Math.max(5.5, u * 1.05);
    const own = ball.owner;
    const fl = info.flip ? -1 : 1;
    for (const { b, s, i, x, y } of list) {
      const sp = Math.hypot(b.vx * MX, b.vy * MY);
      const st = b.state;
      let scale = 1, lift = 0;
      if (st === 'jump') { const k = Math.sin(Math.PI * Math.min(1, (0.55 - b.stateT) / 0.55)); scale = 1 + 0.28 * k; lift = r * 0.9 * k; }
      // his run on screen (pixels per second, direction only matters)
      const svx = b.vx * fl * box.w, svy = -b.vy * fl * box.h, sl = Math.hypot(svx, svy) || 1;
      // shadow
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.beginPath(); ctx.ellipse(x + lift * 0.4, y + r * 0.55 + lift * 0.2, r * 0.95, r * 0.5, 0, 0, Math.PI * 2); ctx.fill();
      // a sprinter (≥ 5.5 m/s) leaves a short streak in his team's colour behind him
      if (sp > 5.5 && !st) {
        const L = r * Math.min(2.4, (sp - 5) * 0.6);
        ctx.strokeStyle = COL[s]; ctx.globalAlpha = 0.14 + Math.min(0.14, (sp - 5.5) * 0.05); ctx.lineWidth = r * 1.1; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - (svx / sl) * L, y - (svy / sl) * L); ctx.stroke();
        ctx.globalAlpha = 1; ctx.lineCap = 'butt';
      }
      // the man on the ball: a thin ring in his team's colour on the grass, so he stands out in a crowd
      if (own && own[0] === s && own[1] === i) {
        const pulse = 0.5 + 0.5 * Math.sin(now / 260);
        ctx.strokeStyle = COL[s]; ctx.globalAlpha = 0.55 + 0.3 * pulse; ctx.lineWidth = Math.max(1.2, r * 0.16);
        ctx.beginPath(); ctx.ellipse(x, y + r * 0.35, r * 1.75, r * 1.05, 0, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
      }
      // running feet: two small marks alternating with the stride
      if (sp > 0.6 && !st.startsWith('dive') && st !== 'slide') {
        // the stride grows with his speed: short steps walking, long ones sprinting
        const F = fa(b.face), ph = Math.sin(b.stride * 3.2), fx = -Math.sin(F), fy = -Math.cos(F), amp = r * (0.28 + 0.34 * Math.min(1, sp / 7.5));
        const ax = Math.cos(F) * ph * amp, ay = -Math.sin(F) * ph * amp;
        ctx.fillStyle = 'rgba(0,0,0,.55)';
        ctx.beginPath(); ctx.arc(x + fx * r * 0.35 + ax, y + fy * r * 0.35 + ay, r * 0.22, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(x - fx * r * 0.35 - ax, y - fy * r * 0.35 - ay, r * 0.22, 0, Math.PI * 2); ctx.fill();
      }
      const keeper = W.lineup[s][i].mevki === 'GK';
      const col = COL[s], spr = sprite(s, keeper, r);
      ctx.save();
      ctx.translate(x, y - lift);
      if (st === 'slide' || st.startsWith('dive') || st === 'lunge') {
        // stretched body: a slide along the run, a dive across the goal
        const ang = st.startsWith('dive') ? ((st === 'diveR') !== !!info.flip ? 0 : Math.PI) : -fa(b.face);
        ctx.rotate(ang);
        ctx.scale(st === 'lunge' ? 1.25 : 1.7, st === 'lunge' ? 0.9 : 0.72);
      } else if (st === 'beaten') ctx.scale(0.9, 0.9);
      else if (st === 'duel') { ctx.rotate(Math.sin(now / 55 + i) * 0.16); ctx.scale(1.08, 1.08); }   // battling for the ball: leaning in, jostling
      else if (sp > 5) {   // leaning into a sprint: the body stretches a little along his run
        const a = Math.atan2(svy, svx), k = Math.min(0.09, (sp - 5) * 0.03);
        ctx.rotate(a); ctx.scale(1 + k, 1 - k * 0.6); ctx.rotate(-a);
      }
      ctx.scale(scale, scale);
      ctx.drawImage(spr.c, -spr.half, -spr.half, spr.half * 2, spr.half * 2);
      ctx.restore();
      // which way he faces: a small chevron just outside the ring
      if (!st.startsWith('dive') && st !== 'slide') {
        const A = -fa(b.face), cx = Math.cos(A), cy = Math.sin(A), yy = y - lift, w2 = r * 0.4;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(x + cx * r * 1.62, yy + cy * r * 1.62);
        ctx.lineTo(x + cx * r * 1.12 - cy * w2, yy + cy * r * 1.12 + cx * w2);
        ctx.lineTo(x + cx * r * 1.24, yy + cy * r * 1.24);
        ctx.lineTo(x + cx * r * 1.12 + cy * w2, yy + cy * r * 1.12 - cx * w2);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = keeper ? DARK : col;
      ctx.font = `800 ${Math.round(r * 0.95)}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(info.number(s, i), x, y - lift + r * 0.05);
      if (st === 'kick') { ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, r * 1.5, 0, Math.PI * 2); ctx.stroke(); }
    }
    // ball: depth is shown three ways — the ball rises above its shadow, grows as it comes up, and the shadow
    // shrinks and fades the higher it goes (a lofted ball is unmistakable)
    const ground = { x: sx(bx), y: sy(by) };
    const H = 1.55;                                        // screen lift per metre of height (in pitch-metre units)
    const zpx = bz * u * H;
    const sh = 1 / (1 + bz * 0.22);                        // shadow scale: 1 on the ground, smaller in the air
    ctx.fillStyle = `rgba(0,0,0,${0.5 * sh + 0.1})`;
    ctx.beginPath(); ctx.ellipse(ground.x + zpx * 0.28, ground.y + 1, u * 0.62 * sh + 1, u * 0.36 * sh + 0.6, 0, 0, Math.PI * 2); ctx.fill();
    if (ball.trail.length > 2) {
      // the flight path drawn at its height; a faint line down to the ground marks the highest point
      // thin and faint at the tail, thicker and brighter near the ball
      const T = ball.trail, n = T.length, w0 = Math.max(1.2, u * 0.34);
      let X0 = sx(T[0][0]) + T[0][2] * u * H * 0.28, Y0 = sy(T[0][1]) - T[0][2] * u * H;
      ctx.lineCap = 'round'; ctx.strokeStyle = '#fff';
      for (let j = 1; j < n; j++) {
        const [tx, ty, tz] = T[j], X = sx(tx) + tz * u * H * 0.28, Y = sy(ty) - tz * u * H, f = j / (n - 1);
        ctx.globalAlpha = 0.05 + 0.45 * f; ctx.lineWidth = w0 * (0.25 + 0.75 * f);
        ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X, Y); ctx.stroke(); X0 = X; Y0 = Y;
      }
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    }
    if (bz > 0.8) {
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(ground.x + zpx * 0.28, ground.y); ctx.lineTo(ground.x, ground.y - zpx); ctx.stroke(); ctx.setLineDash([]);
    }
    const br = Math.max(3, u * (0.55 + Math.min(bz, 14) * 0.085));
    ctx.globalAlpha = ball.fresh > 0 ? 1 - ball.fresh / 0.45 : 1;   // a new ball for a restart fades in
    if (bz > 1.5) { ctx.shadowColor = 'rgba(255,255,255,.65)'; ctx.shadowBlur = Math.min(16, bz * 1.4); }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = DARK; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(ground.x, ground.y - zpx, br, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    // name of the man on the ball
    const owner = ball.owner && W.bodies[ball.owner[0]][ball.owner[1]];
    if (owner) {
      const name = info.name(ball.owner), fs = Math.max(10, Math.round(r * 1.05)), id = ball.owner[0] * 100 + ball.owner[1];
      ctx.font = `700 ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center';
      const gap = 5 / V.z, view = { l: -V.ox / V.z + gap, r: (cw - V.ox) / V.z - gap, b: (ch - V.oy) / V.z - gap };
      const at = nameSpot(sx(owner.px + (owner.x - owner.px) * alpha), sy(owner.py + (owner.y - owner.py) * alpha), r, ctx.measureText(name).width, fs, view, nameUp === id);
      nameUp = at.up ? id : null;
      ctx.lineWidth = 3.5; ctx.lineJoin = 'round';   // (sharp joins left black spikes under a w or a v)
      ctx.strokeStyle = 'rgba(7,11,10,.9)'; ctx.strokeText(name, at.x, at.y); ctx.lineJoin = 'miter';
      ctx.fillStyle = '#fff'; ctx.fillText(name, at.x, at.y);
    }
    // dimming during a cut between highlights
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (info.dim > 0) { ctx.fillStyle = `rgba(7,11,10,${info.dim})`; ctx.fillRect(0, 0, cw, ch); }
  }
  new ResizeObserver(() => resize()).observe(canvas);
  return { draw, cue, resize, toScreen: (p) => ({ x: sx(p.x), y: sy(p.y) }), get zoom() { return cam.z; }, get cam() { return { ...cam }; } };
}
