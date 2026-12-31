import { resetPlay, resume } from './restarts.mjs';
import { clamp, dist, HZ, exert, move, separate } from './physics.mjs';
import { inArea } from './finishing.mjs';

// Experimental thresholds for the match lab. Read impact speed before separation.
export function challenge(w, p, q, won) {
  const dx = p.x - q.x,
    dy = p.y - q.y,
    d = dist(p, q);
  if (d > 1.08 || !d) return null;
  const closing = Math.max(0, ((q.inX - p.inX) * dx + (q.inY - p.inY) * dy) / d);
  const behind = (dx * Math.cos(p.face) + dy * Math.sin(p.face)) / d > 0.45;
  const approach = w.tactics[q.s].tackling;
  const intensity = approach === 'hard' ? 1.5 : approach === 'careful' ? -1.6 : 0;
  const late = dist(q, w.ball) > 0.67;
  const danger = closing + intensity + (behind ? 1.5 : 0) + (late ? 1 : 0);
  const chance = clamp((danger - 2) * 0.048 + (65 - q.a.tac) * 0.0025, 0, 0.88);
  if (w.referee.roll() >= 10000 * chance * (won ? 0.18 : 1)) return null;
  return { closing, behind, card: danger >= 12 && closing >= 8 ? 'red' : danger >= 7 ? 'yellow' : null };
}
function discipline(w, q, card) {
  if (!card) return;
  if (card === 'yellow') {
    q.yellows = (q.yellows || 0) + 1;
    w.events.push({ tick: w.tick, kind: 'yellow', player: q.id });
    if (q.yellows < 2) return;
  }
  q.sentOff = true;
  const team = (w.teams[q.s] = w.teams[q.s].filter((p) => p !== q));
  team.forEach((p, i) => (p.i = i));
  w.active = w.teams.flat();
  for (const p of w.active) p.memory[q.id] = undefined;
  w.events.push({ tick: w.tick, kind: 'red', player: q.id, secondYellow: card === 'yellow' });
  if (team.length < 7) {
    w.ended = 'abandoned';
    return;
  }
  if (q.gk) {
    const standIn = team.slice().sort((a, b) => dist(a, q) - dist(b, q))[0];
    standIn.gk = true;
  }
}

export function whistle(w, p, q, incident) {
  const dir = p.s ? -1 : 1,
    goalY = p.s ? 0 : 105;
  const penalty = inArea(q, p);
  const spot = penalty ? { x: 34, y: goalY - dir * 11 } : { x: p.x, y: p.y };
  w.events.push({ tick: w.tick, kind: 'foul', player: q.id, victim: p.id, x: p.x, y: p.y, ...incident });
  discipline(w, q, incident.card);
  if (w.ended) return;
  const card = q.sentOff ? 'red' : incident.card;
  const kind = penalty ? 'penalty' : 'freeKick';
  const direct =
    penalty ||
    (Math.hypot(34 - spot.x, goalY - spot.y) < 30 &&
      Math.abs(spot.x - 34) < 21 &&
      Math.abs(goalY - spot.y) > 6);
  const taker = penalty ? w.teams[p.s].filter((a) => !a.gk).sort((a, b) => b.a.fin - a.a.fin)[0] : p;
  const opponents = w.teams[q.s];
  const keeper = opponents.find((a) => a.gk);
  const wall =
    direct && !penalty
      ? opponents
          .filter((a) => !a.gk)
          .sort((a, b) => dist(a, spot) - dist(b, spot))
          .slice(0, 3)
      : [];
  w.restart = { kind, spot, dir, goalY, taker, keeper, wall, direct, card, start: w.tick };
  w.events.push({ tick: w.tick, kind, player: taker.id, offender: q.id, card, ...spot });
  resetPlay(w);
  const len = Math.hypot(34 - spot.x, goalY - spot.y) || 1;
  const nx = (34 - spot.x) / len,
    ny = (goalY - spot.y) / len;
  for (const a of w.active) {
    let { x, y } = a,
      job = 'wait';
    const i = wall.indexOf(a);
    if (a === taker) {
      x = spot.x;
      y = spot.y - dir * 0.58;
      job = 'taker';
    } else if (a === keeper) {
      x = 34;
      y = goalY - dir * (penalty ? 0 : 1.2);
      job = 'guard';
    } else if (penalty) {
      const lane = clamp((a.x - 34) * 1.1 + (a.s === p.s ? -1 : 1), -31, 31);
      x = 34 + lane;
      y = goalY - dir * Math.max(21 + (a.id % 3) * 1.4, Math.abs(goalY - a.y));
    } else if (i >= 0) {
      x = spot.x + nx * 9.65 - ny * (i - 1) * 0.96;
      y = spot.y + ny * 9.65 + nx * (i - 1) * 0.96;
      job = 'wall';
    } else if (a.s !== p.s && dist(a, spot) < 10.4) {
      const angle = Math.atan2(a.y - spot.y, a.x - spot.x);
      x = spot.x + Math.cos(angle) * 11;
      y = spot.y + Math.sin(angle) * 11;
      if (x < 0 || x > 68 || y < 0 || y > 105) {
        x = spot.x + (spot.x < 34 ? 11 : -11);
        y = spot.y;
      }
    } else if (dist(a, spot) < 2.5) {
      x = spot.x + (spot.x < 34 ? 4 : -4);
      y = spot.y - dir * 2;
    }
    a.goal = { x: clamp(x, 0, 68), y: clamp(y, 0, 105), pace: 0.86, job };
  }
  // Keep waiting players clear of the wall and the kicker, including near the touchline.
  const reserved = [taker, keeper, ...wall].map((a) => a.goal);
  for (const a of w.active) {
    const g = a.goal;
    if (g.job !== 'wait') continue;
    if (reserved.some((b) => dist(g, b) < 1.15)) {
      for (let n = 1; n <= 120; n++) {
        const radius = 1.4 * Math.ceil(n / 12),
          angle = (n * Math.PI) / 6;
        const pos = { x: g.x + radius * Math.cos(angle), y: g.y + radius * Math.sin(angle) };
        if (pos.x < 0 || pos.x > 68 || pos.y < 0 || pos.y > 105 || reserved.some((b) => dist(pos, b) < 1.15))
          continue;
        if (penalty && Math.abs(goalY - pos.y) < 20.5) continue;
        if (dist(spot, pos) < (a.s === p.s ? 2 : 10)) continue;
        Object.assign(g, pos);
        break;
      }
    }
    reserved.push(g);
  }
}

function kick(w, r) {
  const { taker: p, goalY, spot, kind } = r;
  if (!r.direct) {
    const target = w.teams[p.s]
      .filter((a) => a !== p && !a.gk)
      .sort((a, b) => dist(a, spot) - dist(b, spot))[0];
    return {
      kind: 'pass',
      x: target.x,
      y: target.y,
      to: target.id,
      runLead: 0,
      speed: clamp(10 + dist(target, spot) * 0.32, 11, 24),
      skill: p.a.sp,
      pressure: 0,
    };
  }
  const penalty = kind === 'penalty';
  const skill = penalty ? p.a.fin : p.a.lon;
  // Trade pace for enough flight time to climb over the wall and dip.
  const technique = clamp((skill - 55) / 40, 0, 1);
  const range = dist(spot, { x: 34, y: goalY });
  const arcSpeed = Math.expm1(0.012 * range) / (0.012 * 1.13);
  const side = w.referee.roll() < 5000 ? -1 : 1;
  return {
    kind: 'shot',
    style: kind,
    x: 34 + side * (penalty ? 2.3 + skill * 0.005 : 2.35),
    wall: penalty ? undefined : r.wall.map(a => a.id),
    // Commit to a side before observing the ball flight.
    guess: penalty ? (w.keeperRng.roll() < 5000 ? -1 : 1) : undefined,
    y: goalY,
    speed: penalty ? 21 + skill * 0.1
      : 17 + skill * 0.095 - technique * Math.max(0, 17 + skill * 0.095 - arcSpeed),
    skill,
    height: penalty ? 0.8 : 1.35 + 0.38 * technique,
    pressure: 0,
  };
}

export function prepare(w) {
  const r = w.restart,
    b = w.ball;
  w.tick++;
  const k = Math.min(1, 0.24 / (dist(b, r.spot) || 1));
  b.x += (r.spot.x - b.x) * k;
  b.y += (r.spot.y - b.y) * k;
  for (const p of w.active) {
    p.prevX = p.x;
    p.prevY = p.y;
    // Two players moving to opposite spots can meet head-on. Step around a
    // stationary blocker instead of pushing indefinitely along the same axis.
    const target = p.goal;
    const d = dist(p, target);
    if (w.tick - r.start > 2 * HZ && d > 0.9 && Math.hypot(p.vx, p.vy) < 0.4) {
      const dx = (target.x - p.x) / d,
        dy = (target.y - p.y) / d;
      const blocked = w.active.some(
        (q) => q !== p && dist(q, p) < 0.98 && (q.x - p.x) * dx + (q.y - p.y) * dy > 0.3,
      );
      if (blocked) {
        const sign =
          p.x - dy * 1.4 < 0 || p.x - dy * 1.4 > 68 || p.y + dx * 1.4 < 0 || p.y + dx * 1.4 > 105 ? -1 : 1;
        p.detour = { x: p.x - sign * dy * 1.4, y: p.y + sign * dx * 1.4, pace: 0.65, until: w.tick + 20 };
      }
    }
    if (p.detour?.until > w.tick) p.goal = p.detour;
    move(p);
    exert(p, 0, 0, true);
    p.goal = target;
    const angle = p === r.taker ? (r.dir * Math.PI) / 2 : Math.atan2(b.y - p.y, b.x - p.x);
    p.face += clamp(Math.atan2(Math.sin(angle - p.face), Math.cos(angle - p.face)), -0.15, 0.15);
  }
  separate(w.active);
  if (w.tick - r.start < 1.25 * HZ || dist(b, r.spot) > 0.001 || dist(r.taker, b) > 0.9) return;
  if (r.open) {
    const action = resume(w, r);
    if (action) w.restart = null;
    return action;
  }
  if (r.wall.some((a) => dist(a, a.goal) > 0.48) || dist(r.keeper, r.keeper.goal) > 0.22) return;
  for (const a of w.active) {
    if (a === r.taker || a === r.keeper) continue;
    if (r.kind === 'penalty' && (Math.abs(a.y - r.goalY) < 16.6 || dist(a, b) < 9.15)) return;
    if (a.s !== r.taker.s && dist(a, b) < 9.15) return;
  }
  if (r.kind === 'penalty') r.keeper.y = r.goalY;
  w.restart = null;
  return kick(w, r);
}
