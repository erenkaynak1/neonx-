import { clamp, dist } from './physics.mjs';
import { known } from './perception.mjs';

// A player can only attack a gap in front of a recently observed opponent.
export function takeOn(w, p, rivals, tactic) {
  const dir = p.s ? -1 : 1,
    d = p.s ? 105 - p.y : p.y;
  if (w.held || p.gk || p.duelReady > w.tick || d < 53 || d > 97 || p.vy * dir < -0.5) return;
  const rush = (q) => q.gk && d >= 87 && q.age < 0.18 && q.vy * dir < -1.5 &&
    Math.abs(p.x - 34) < 10 && Math.abs(p.x - q.x) < 1.4 && dist(p, q) < 4.6 &&
    p.a.dri >= 75 && p.vy * dir > 1 && (q.s ? 105 - q.y : q.y) > 3;
  const front = rivals
    .filter(
      (q) => (!q.gk || rush(q)) && q.age < 0.25 && (q.y - p.y) * dir > 1.7 && Math.abs(q.x - p.x) < 2.6 && dist(q, p) < 6,
    )
    .sort((a, b) => dist(a, p) - dist(b, p))[0];
  if (!front) return;
  // A retreating runner outside tackling distance can be carried at without a feint.
  if ((front.y - p.y) * dir > 3 && front.vy * dir > 2.5) return;
  let best;
  for (const side of [-1, 1]) {
    const x = p.x + side * 3.2;
    if (x < 1.5 || x > 66.5) continue;
    const exit = { x, y: front.y + dir * 1.8 };
    let room = 7;
    for (const q of rivals) {
      if (q === front) continue;
      const next = { x: q.x + q.vx * 0.45, y: q.y + q.vy * 0.45 };
      room = Math.min(room, dist(next, exit), dist(next, { x, y: p.y + dir * 2 }));
    }
    if (room < 3.3) continue;
    const leverage = clamp((p.x - front.x - front.vx * 0.4) * side, -2, 2);
    const inside = (34 - p.x) * side > 0;
    const score =
      (front.gk ? 10 + (p.a.ft - 65) * 0.08 : 4.3) +
      (p.a.dri - 70) * 0.075 +
      (room - 5) * 0.5 +
      leverage * 0.6 +
      (inside ? 0.55 : 0) +
      (tactic.finishing === 'dribble' ? 2 : 0) -
      (tactic.passing === 'short' ? 1.3 : 0);
    // Skip the shoulder fake only when a fresh sighting shows the marker
    // already travelling away from an open exit.
    const quick = front.age < 0.15 && front.vx * side < -1.5 && leverage > 0.5 && room >= 4;
    if (!best || score > best.score + 1e-6) {
      best = { kind: 'takeOn', score, side, opponent: front.id, room, quick };
    }
  }
  return best;
}

// Movement remains acceleration-limited. Never award a successful dribble on intent.
export function beginDuel(w, p, a) {
  const fake = clamp(Math.round(16 - p.a.dri * 0.08), 8, 14);
  w.duel = {
    attacker: p.id,
    opponent: a.opponent,
    side: a.side,
    x: p.x,
    cut: w.tick + (a.quick ? 0 : fake),
    quick: !!a.quick,
    end: w.tick + 84,
  };
  p.duelReady = w.tick + 115;
  w.next = w.duel.end;
}
export function duelGoals(w) {
  const a = w.duel,
    p = w.owner;
  if (!a || p?.id !== a.attacker) return;
  const dir = p.s ? -1 : 1;
  const fake = w.tick < a.cut;
  const side = a.side;
  const burst = clamp((p.a.dri - 40) / 60, 0, 1);
  const lateral = fake ? -0.9 : a.quick ? 2.1 + 0.65 * burst : 2.4 + burst * 1.1;
  p.goal = {
    x: clamp(a.x + side * lateral, 1, 67),
    y: p.y + dir * (fake ? 1.3 : w.tick < a.cut + (a.quick ? 18 : 28) ? 1.4 : 5),
    job: 'carry',
    pace: fake ? 0.42 : 0.7 + 0.3 * burst,
  };
  const q = w.players[a.opponent];
  if (q.ready > w.tick) {
    q.goal = { x: q.x, y: q.y, job: 'recover', pace: 0 };
    return;
  }
  if (q.goal.job !== 'press') return;
  const seen = known(w, q, p.s).find((r) => r.id === p.id && r.age < 0.22);
  if (!seen) return;
  // A marker reads the ball and the shoulder cue, not the hidden direction of the cut.
  const discipline = clamp((q.a.mar - 35) / 60, 0, 1);
  const careful = w.tactics[q.s].tackling === 'careful';
  const standOff = w.tactics[q.s].tackling === 'hard' ? 0.2 : careful ? 1.2 : 0.7;
  const gap = (q.y - seen.y) * dir;
  if (gap < 0.6 || dist(q, w.ball) < 1.15) {
    // Match the runner's lateral movement instead of chasing the last ball position.
    const lead = 0.06 + discipline * 0.17;
    q.goal = {
      x: clamp(seen.x + seen.vx * lead, 1, 67),
      y: clamp(seen.y + seen.vy * lead + dir * standOff * 0.5, 0, 105),
      pace: 0.75 + 0.2 * discipline,
      job: 'press',
    };
    return;
  }
  const cue = seen.lean ?? 0;
  const targetX = seen.x + seen.vx * (0.13 + discipline * 0.18) + cue * (1 - discipline) * 3.2;
  q.goal = {
    x: clamp(targetX, 1, 67),
    y: seen.y + dir * standOff + seen.vy * 0.12 * discipline,
    pace: gap > 3 ? 0.95 : 0.64,
    job: 'press',
  };
}
export function finishDuel(w) {
  const a = w.duel;
  if (!a) return;
  const p = w.players[a.attacker],
    q = w.players[a.opponent];
  if (w.owner === p && !w.ended && w.tick < a.end) return;
  const past = (p.y - q.y) * (p.s ? -1 : 1);
  const kind = w.owner !== p || w.ended ? 'duelLost' : past > 1 && dist(p, q) > 1.5 ? 'beat' : 'contained';
  w.events.push({ tick: w.tick, kind, player: p.id, opponent: q.id, past });
  w.duel = null;
}
