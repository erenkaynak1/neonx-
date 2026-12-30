// SI units except for the match engine boundary (decimetres). A 0–100 display
// coordinate is deliberately never used as a distance.
export const PHYSICS = Object.freeze({
  height: 1.5, radius: 0.94, lookahead: 0.62, avoid: 1.55, lateral: 3.5,
  touchMin: 0.05, touchRange: 0.4, reactionMin: 0.1, reactionRange: 0.3,
  passSigma: 1.45, speedBase: 0.84, speedRange: 0.23,
});
export const UTILITY = Object.freeze({ decay: 14, clear: 1.25, pressure: 2.6,
  back: 6, open: 40, progress: 25, lane: 35 });
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const skill = (v = 65) => (clamp(v, 1, 100) - 1) / 99;
export const controlTime = ft => PHYSICS.touchMin + PHYSICS.touchRange * (1 - skill(ft));
export const reactionTime = a => PHYSICS.reactionMin + PHYSICS.reactionRange *
  (1 - (skill(a.anticipation ?? a.posn) + skill(a.decisions ?? a.vis)) / 2);
export const maxSpeed = pace => 6.1 + 3.4 * skill(pace);
export const maxForce = acceleration => 5.8 + 1.8 * skill(acceleration);
export const agility = a => 3.8 + 1.9 * skill(a.agility ?? a.dri);
export const eta = (distance, speed) => distance / Math.max(0.1, speed);
export const spread = t => 1 + (clamp(t.width ?? (t.direction === 'wings' ? 70 : t.direction === 'centre' ? 35 : 50), 0, 100) - 50) * 0.004;
export function tactics(t) {
  const level = n => n < 34 ? 'low' : n > 66 ? 'high' : 'mid';
  return { ...t, ...(Number.isFinite(t.defensiveLine) && { line: level(t.defensiveLine) }),
    ...(Number.isFinite(t.pressingIntensity) && { press: level(t.pressingIntensity) }) };
}

// A keeper is expected in a one-on-one; only outfielders obstruct this test.
export function opportunity(origin, goal, opponents) {
  const x = goal.x - origin.x, y = goal.y - origin.y, dd = x*x + y*y;
  const d = Math.sqrt(dd) / 10;
  let pressure = Infinity, gap = Infinity, lastMan = true;
  for (const p of opponents) {
    if (p.off || p.mevki === 'GK') continue;
    const dx = p.cur.x - origin.x, dy = p.cur.y - origin.y;
    pressure = Math.min(pressure, dx*dx + dy*dy);
    // A narrow shooting lane between two centre backs is not a breakaway.
    if (dy * y > 0 && Math.abs(dx) < 95) lastMan = false;
    const u = (dx*x + dy*y) / (dd || 1);
    if (u > 0 && u < 1) gap = Math.min(gap, (dx-u*x)**2 + (dy-u*y)**2);
  }
  const clear = gap > (10 * UTILITY.clear)**2;
  const danger = Math.abs(y) <= 165 && Math.abs(x) <= 201 && pressure > (10 * UTILITY.pressure)**2;
  const one = danger && lastMan && clear && Math.abs(x) <= Math.max(42, Math.abs(y)*0.95);
  const score = Math.round(100 * Math.exp(-d / UTILITY.decay) * (clear ? 1 : 0.32));
  return { danger, one, shoot: one ? 90 + Math.round(score/10) : score };
}
export function passUtility(open, forward, lane, danger) {
  if (danger && forward <= 0) return UTILITY.back;
  return Math.round(UTILITY.open * clamp(open/90,0,1) + UTILITY.progress * clamp((forward+100)/300,0,1)
    + UTILITY.lane * clamp(lane/45,0,1));
}

// Independent seeded Gaussian pair, quantized to dm for portable event replays.
export function delivery(a, kind, length, random) {
  const quality = (2*skill(kind === 'long' ? a.lp : a.sp) + skill(a.technique ?? a.ft)) / 3;
  const sigma = PHYSICS.passSigma * (1.02-quality) * clamp(length/200,0.3,2);
  const r = Math.sqrt(-2*Math.log((random.roll()+1)/10001)) * sigma;
  const angle = 2*Math.PI * random.roll()/10000;
  return { dx: Math.round(10*r*Math.cos(angle)), dy: Math.round(10*r*Math.sin(angle)),
    speed: Math.round(100*(PHYSICS.speedBase + quality*PHYSICS.speedRange))/100 };
}

// Headless and network authority: project each defender onto the travelling
// segment. Only a reachable low contact before the receiver changes possession.
export function firstContact(from, to, defenders, receiver, kind, speed) {
  const x = to.x-from.x, y = to.y-from.y, dd = x*x+y*y;
  if (!dd) return null;
  const length = Math.sqrt(dd)/10, air = kind === 'long';
  const duration = length / ((air ? 21 : kind === 'through' ? 16 : 14)*speed);
  let result = null;
  for (const p of defenders) {
    if (p.off || !p.cur) continue;
    const u = ((p.cur.x-from.x)*x + (p.cur.y-from.y)*y)/dd;
    if (u < 0 || u > 1 || (result && u > result.u)) continue;
    const t = air ? u : (1.3-Math.sqrt(1.69-1.2*u))/0.6;
    if (air && 4*Math.min(7,1.226*duration**2)*t*(1-t) >= PHYSICS.height) continue;
    const bx = from.x+u*x, by = from.y+u*y;
    const d = Math.sqrt((p.cur.x-bx)**2+(p.cur.y-by)**2)/10;
    if (d > PHYSICS.radius+1.4) continue;
    const time = Math.max(0, duration*t-reactionTime(p.a));
    const remaining = Math.max(0,d-Math.min(1.4, maxForce(p.a.acceleration ?? p.a.pac)*time*time/2));
    if (remaining > PHYSICS.radius) continue;
    const arrive = eta(remaining,maxSpeed(p.a.pac));
    const other = Math.sqrt((receiver.cur.x-bx)**2+(receiver.cur.y-by)**2)/10;
    if (arrive >= eta(other,maxSpeed(receiver.a.pac)) || (result && result.u === u && result.arrive <= arrive)) continue;
    result = { p, u, arrive, point:{ x:Math.round(bx), y:Math.round(by) } };
  }
  return result;
}
