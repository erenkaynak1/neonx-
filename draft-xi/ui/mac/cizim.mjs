// Draft XI 2D — rendering (prompt §1 Rendering Engine, §9 animations, §11 performance).
// Canvas renderer, independent of the simulation: it reads body and ball state and interpolates between the last
// two physics steps (alpha), so motion stays smooth at any frame rate. The pitch is drawn once into an offscreen
// canvas and reused; the stands update separately at 16 Hz. Coordinates come in 0–100 pitch units.
import { athletes } from './futbolcu.mjs?v=20270102-06da';
import { football } from './top.mjs?v=1';
import { net } from './file.mjs?v=1';
import { labels } from './isim.mjs?v=1';
import { MX, MY, BOX } from './saha.mjs?v=2';
import { createCamera, WIDE } from './kamera.mjs?v=1';

import { stadiumLayout, stadium, turf } from './stadyum.mjs?v=20270102-06da';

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
  const players=athletes(), roll=football(), label=labels();
  let spin,impact;
  // broadcast camera (kamera.mjs): where to look comes from info.focus, the easing is its own. It only changes the view,
  // never a position. Under a cut (the picture is black) and for a replay it starts where it should be.
  const cam = createCamera();
  let camT = 0, snapped;
  const live = W;   // the match itself; world() puts a replay in its place for a few seconds
  function resize() {
    const r = canvas.getBoundingClientRect();

    cw = Math.max(200, r.width); ch = Math.max(240, r.height);
    // Use native phone density while bounding the cost of the two full-size buffers.
    dpr = Math.min(3, window.devicePixelRatio || 1, Math.max(2, Math.sqrt(3000000 / (cw * ch))));
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    box = stadiumLayout(cw, ch, matchMedia('(max-width:899px)').matches);
    arena = stadium(box, dpr, matchMedia('(prefers-reduced-motion: reduce)'));
    pitch = drawPitch();
  }
  // home attacks upwards in the first half; the teams change ends at half time (the view turns round)
  const sx = (x) => box.x + ((info.flip ? 100 - x : x) / 100) * box.w;
  const sy = (y) => box.y + ((info.flip ? y : 100 - y) / 100) * box.h;
  const sx0 = (x) => box.x + (x / 100) * box.w, sy0 = (y) => box.y + ((100 - y) / 100) * box.h; // the pitch itself (symmetric)
  const unit = () => box.w / 68;                            // pixels per metre

  let arena;
  function react(team, goal) {
    arena?.react(team, goal, W.minute, info.score[0] - info.score[1]);
  }
  function drawPitch() {
    const sx = sx0, sy = sy0, u = unit();
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, cw, ch);
    turf(g, box);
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
    // white LED lines let into the grass: their light lies on the turf on both sides, a dark channel holds the strip and
    // the strip itself is the brightest thing on the pitch. All of it is painted once, into the pitch.
    const w = Math.max(1.3, u * 0.17);
    const glow = (width, blur, colour, light) => { lines(); g.strokeStyle = colour; g.lineWidth = width; g.shadowColor = light; g.shadowBlur = blur * dpr; g.stroke(); };
    g.globalCompositeOperation = 'lighter';
    glow(w * 2, u * 4, 'rgba(190,222,255,.04)', 'rgba(140,195,255,.85)');
    glow(w * 2, u * 1.9, 'rgba(195,225,255,.07)', 'rgba(165,210,255,.75)');
    glow(w * 2, u * 0.9, 'rgba(205,230,255,.10)', 'rgba(195,225,255,.6)');
    g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0;
    lines(); g.strokeStyle = 'rgba(1,8,6,.55)'; g.lineWidth = w + Math.max(1, u * 0.14); g.stroke();
    glow(w, u * 0.5, '#f4fbff', 'rgba(225,242,255,.95)');
    g.shadowBlur = 0; lines(); g.strokeStyle = '#ffffff'; g.lineWidth = w * 0.55; g.stroke();
    const spot = (x, y, r) => { g.fillStyle = '#ffffff'; g.shadowColor = 'rgba(200,230,255,.95)'; for (const k of [1.6, 0.7]) { g.shadowBlur = u * k * dpr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } g.shadowBlur = 0; };
    spot(sx(50), sy(50), u * 0.38);
    for (const end of [0, 100]) {
      const s = end === 0 ? 1 : -1;
      spot(sx(50), sy(end + s * BOX.spot), u * 0.32);
    }
    return c;
  }

  function cue(c) {
    if(c.kind==='net'){
      const f=W.ball.flight;
      const speed=f?Math.hypot((f.tx-f.fx)*MX,(f.ty-f.fy)*MY)/f.dur:Math.hypot(W.ball.vx*MX,W.ball.vy*MY)/.35;
      impact={...c,time:W.time,power:Math.min(1.15,(speed||17)/17)};
    }else cues.push({ ...c, t0: performance.now() });
  }

  const view = () => ({ w: (100 * cw) / box.w, h: (100 * ch) / box.h });   // what is visible at zoom 1, in pitch units
  function camera(now) {
    const dt = camT ? Math.min(0.1, (now - camT) / 1000) : 0; camT = now;
    const a = info.focus || WIDE;
    if (info.dim > 0.95 || a.snap !== snapped) { snapped = a.snap; cam.snap(a); }
    else cam.step(dt, a, W.ball.state === 'dead' ? null : W.ball, view());   // a ball put down for a corner: it pans there, no whip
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
    arena.draw(ctx, now, W.ball.y, W.minute, info.score);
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
    const boxes=players(ctx,list,W,info,u,V,cw,ch,{x:bx,y:by,z:bz});
    // ball: depth is shown three ways — the ball rises above its shadow, grows as it comes up, and the shadow
    // shrinks and fades the higher it goes (a lofted ball is unmistakable)
    const ground = { x: sx(bx), y: sy(by) };
    const H = 1.55;                                        // screen lift per metre of height (in pitch-metre units)
    const zpx = bz * u * H;
    const sh = 1 / (1 + bz * 0.22);                        // shadow scale: 1 on the ground, smaller in the air
    ctx.fillStyle = `rgba(0,0,0,${0.5 * sh + 0.1})`;
    ctx.beginPath(); ctx.ellipse(ground.x + zpx * 0.28, ground.y + 1, u * 0.29 * sh + 1, u * 0.21 * sh + 0.6, 0, 0, Math.PI * 2); ctx.fill();
    if (ball.trail.length > 2) {   // (in a replay in the scorer's colour)
      // the flight path drawn at its height; a faint line down to the ground marks the highest point
      // thin and faint at the tail, thicker and brighter near the ball
      const T = ball.trail, n = T.length, w0 = Math.max(1.2, u * 0.34);
      let X0 = sx(T[0][0]) + T[0][2] * u * H * 0.28, Y0 = sy(T[0][1]) - T[0][2] * u * H;
      ctx.lineCap = 'round'; ctx.strokeStyle = ball.glow || '#fff';
      for (let j = 1; j < n; j++) {
        const [tx, ty, tz] = T[j], X = sx(tx) + tz * u * H * 0.28, Y = sy(ty) - tz * u * H, f = j / (n - 1);
        ctx.globalAlpha = (ball.glow ? 1.6 : 1) * (0.05 + 0.45 * f); ctx.lineWidth = w0 * (0.25 + 0.75 * f);
        ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X, Y); ctx.stroke(); X0 = X; Y0 = Y;
      }
      ctx.globalAlpha = 1; ctx.lineCap = 'butt';
    }
    if (bz > 0.8) {
      ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(ground.x + zpx * 0.28, ground.y); ctx.lineTo(ground.x, ground.y - zpx); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);
    const U=u*V.z, X=ground.x*V.z+V.ox, Y=(ground.y-zpx)*V.z+V.oy;
    const br=Math.max(2.85,U*(.27+Math.min(bz,14)*.026));
    ctx.globalAlpha=ball.fresh>0?Math.max(0,1-ball.fresh/.45):1;
    const dir=info.flip?-1:1;
    if(!spin||spin.dir!==dir||info.dim>.65)spin={x:bx,y:by,dir};
    roll(ctx,X,Y,br,dir*(bx-spin.x)*MX,dir*(spin.y-by)*MY);
    spin={x:bx,y:by,dir};ctx.globalAlpha=1;
    const keep=boxes.slice();   // what a name label may not cover: the players and the two goals (the keeper's name stood on the finish)
    for(const end of [0,100]){
      const line=sy(end), side=line<box.y+box.h/2?-1:1;
      const age=impact&&(impact.y>50)===(end===100)?W.time-impact.time:-1;
      const hit=3.66+dir*((impact?.x??50)-50)*MX;
      const gx=sx(50)*V.z+V.ox, gy=line*V.z+V.oy;
      net(ctx,gx-3.66*U,gy,U,side,hit,age,impact?.power??1,ch);
      keep[end?23:22]=[gx-3.9*U,gy-(side<0?2.4:0.6)*U,gx+3.9*U,gy+(side<0?0.6:2.4)*U];
    }
    label(ctx,W,info,keep,[X-br-1,Y-br-1,X+br+1,Y+br+1],cw,ch);
    if (info.dim > 0) { ctx.fillStyle = `rgba(7,11,10,${info.dim})`; ctx.fillRect(0, 0, cw, ch); }
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  /** draw another world (a replay) instead of the match; null: the match again */
  function world(w) { W = w || live; spin = null; cues.length = 0; }
  return { draw, cue, resize, react, world, dispose: () => observer.disconnect(), toScreen: (p) => ({ x: sx(p.x), y: sy(p.y) }), get zoom() { return cam.z; }, get view() { return pitch ? view() : null; }, get cam() { return { x: cam.x, y: cam.y, z: cam.z }; } };
}
