import { weightPass, sprintLane, approach } from './transition.mjs';
import { outlet, escapeValue, releaseWindow } from './matchup.mjs';
import { crossTarget, shotSkill, passSkill } from './technique.mjs';
import { secondBall } from './second-ball.mjs';
import { shotPlan, guard } from './finishing.mjs';
// Read-only planning. Convert to team-relative metres only when choosing shape.
import { takeOn } from './duel.mjs';
import { combination } from './combinations.mjs';
import { arrival, clamp, dist, drag } from './physics.mjs';
import { known, pressureAt } from './perception.mjs';
import { coverFor, assignMarks, coordinate } from './movement.mjs';
const sign = (s) => (s ? -1 : 1);
const depth = (s, y) => (s ? 105 - y : y);
const aim = (x, y, pace, job) => ({ x: clamp(x, 1, 67), y: clamp(y, 0.6, 104.4), pace, job });
export function offsideLine(rivals, s) {
  return Math.max(52.5, rivals.map((p) => depth(s, p.y)).sort((a, b) => b - a)[1]);
}
export function beyond(q, b, line) {
  return depth(q.s, q.y) > Math.max(line, depth(q.s, b.y)) + 0.01;
}

// One hunter per team on a loose ball. A second defender screens the inside lane.
export function shape(w, s) {
  const team = w.teams[s],
    rival = w.teams[1 - s],
    t = w.tactics[s],
    b = w.ball;
  const attack = w.side === s,
    d = depth(s, b.y),
    line = offsideLine(rival, s);
  const counter = attack && t.onWin === 'counter' && w.tick - w.turnover < 300;
  const high = t.press === 'high',
    low = t.press === 'low';
  const target = { x: b.x + b.vx * 0.32, y: b.y + b.vy * 0.32 };
  const rank = team
    .filter((p) => !p.gk)
    .map((p) => [p, arrival(p, target) + (p.role === 'CB' && d > 28 ? 0.55 : 0)])
    .sort((a, b) => a[1] - b[1]);
  const rebound = w.reboundAt != null && !w.owner ? secondBall(w, team) : null;
  const hunter = rebound?.p ?? rank[0][0];
  const hunt = !w.owner || (!attack && (d < (high ? 100 : low ? 50 : 66) || rank[0][1] < 1.05));
  const cover = !attack && hunt ? coverFor(w, s, hunter) : null;
  const goals = team.map((p) => {
    if (p.gk) {
      if (!attack && d < 24 && (w.owner || w.shot)) return guard(w, p);
      const y = clamp(d * 0.17, 1, t.line === 'high' ? 15 : 10);
      const shot = !attack && !w.owner && b.vy * sign(s) < -3 && d < 25;
      const intercept = shot ? clamp((d - y) / Math.abs(b.vy), 0, 0.65) : 0;
      return aim(
        34 + clamp((b.x - 34) * (shot ? 1 : 0.22) + b.vx * intercept, -5, 5),
        depth(s, y),
        shot ? 1 : 0.65,
        'guard',
      );
    }
    if (p === w.owner) {
      const seen = known(w, p, 1 - s);
      const near = seen
        .filter((r) => dist(r, p) < 5 && depth(s, r.y) > d)
        .sort((a, b) => dist(a, p) - dist(b, p))[0];
      const open = !near && d > 35 && d < 80 && line < 73 ? sprintLane(p, seen) : 0;
      const avoid = near ? (near.x > p.x ? -1 : 1) * 3 : 0;
      return aim(
        p.x + (34 - p.x) * (d > 73 ? 0.32 : 0.08) + avoid,
        p.y + sign(s) * (w.action?.kind === 'shot' ? 1 : 7),
        w.action?.kind === 'pass' ? 0.24 : 0.43 + p.a.dri * 0.003 + open * 0.25,
        'carry',
      );
    }
    if (!w.owner && (attack && w.receiver ? p === w.receiver : p === hunter)) {
      if (rebound) return aim(rebound.x, rebound.y, 1, 'race');
      // Find a reachable point along the rolling ball, accounting for braking.
      const speed = Math.hypot(b.vx, b.vy);
      let target = b;
      for (let i = 1; i <= 28; i++) {
        const time = Math.min(i * 0.1, speed / drag);
        const factor = time * (1 - (0.5 * drag * time) / (speed || 1));
        target = { x: b.x + b.vx * factor, y: b.y + b.vy * factor };
        if (
          arrival(p, target) <= time + 0.12 ||
          time >= speed / drag ||
          target.x < 0 ||
          target.x > 68 ||
          target.y < 0 ||
          target.y > 105
        )
          break;
      }
      return aim(target.x, target.y, 1, 'race');
    }
    if (!attack) {
      if (hunt && p === hunter) return aim(target.x, target.y, high ? 1 : 0.91, 'press');
      if (p === cover?.p) return aim(cover.target.x, cover.target.y, 0.94, 'cover');
      // A back line cannot drop through its own goal. Pressing support steps
      // toward the ball, leaving the opposite channel exposed after a switch.
      const stepUp = high && hunt ? clamp((d - 32) / 20, 0, 1) : 0;
      const offset = t.line === 'high' ? 9 : t.line === 'low' ? -8 : 0;
      const base = clamp(d * 0.67 - 5 + offset * clamp((d - 38) / 28, 0, 1), 5, 51);
      let y = base + (p.def.y - 26) * 0.64;
      if (p.role !== 'CB') y += stepUp * Math.max(0, d - y - 2) * 0.9;
      // A wide forward on the far side can stay available while the block retreats.
      if (t.direction === 'wings' && p.base.y > 74 && (p.def.x - 34) * (b.x - 34) < 0) {
        return aim(p.def.x, depth(s, Math.max(y, Math.min(49, d + 19))), 0.84, 'screen');
      }
      // A deep block can leave distant forwards up. A pressing front must
      // track back with the unit once the opponent breaks the first wave.
      if (t.onWin === 'counter' && !high && p.base.y > 74 && d < 45 && dist(p, b) > 15)
        y = Math.max(y, Math.min(50, d + (p.role === 'ST' ? 28 : 17)));
      const width = t.closed === 'centre' ? 0.54 : t.closed === 'wings' ? 0.88 : 0.7;
      const x = 34 + (p.def.x - 34) * width + (b.x - 34) * (0.36 + stepUp * 0.56);
      return aim(x, depth(s, y), 0.84, 'screen');
    }
    const wing = t.direction === 'wings',
      short = t.passing === 'short';
    const x = 34 + (p.base.x - 34) * (wing ? 1.12 : short ? 0.74 : 0.95) + (b.x - 34) * (short ? 0.31 : 0.13);
    const y = clamp(d * 0.69 + (p.base.y - 54) * (short ? 0.57 : 0.79) + 14, 5, 98);
    return aim(x, depth(s, Math.min(y, Math.max(d, line) - 1)), 0.72, 'support');
  });
  return attack ? coordinate(w, s, goals, line, counter) : assignMarks(w, s, goals);
}

export { margin } from './space.mjs';
import { field, roomAhead, switchValue } from './control-map.mjs';
import { opportunity, threat } from './space.mjs';

export function decide(w, p) {
  const s = p.s,
    t = w.tactics[s],
    rivals = known(w, p, 1 - s),
    d = depth(s, p.y);
  const pressure = pressureAt(p, rivals);
  const goalDist = Math.hypot(105 - d, 34 - p.x),
    line = rivals.length >= 2 ? offsideLine(rivals, s) : 105;
  const exposed = clamp((70 - line) / 16, 0, 1);
  const rush = t.tempo === 'fast' || (t.onWin === 'counter' && w.tick - w.turnover < 300);
  const candidates = [
    {
      kind: 'carry',
      score: w.held
        ? -100
        : 3.4 +
          (d > 35 && d < 80 && line < 73 ? sprintLane(p, rivals) * 4 : 0) +
          p.a.dri * 0.025 +
          approach(p, rivals) * 4 -
          pressure * 6 +
          (t.finishing === 'dribble' ? 2 : 0),
    },
  ];
  if (goalDist < (t.finishing === 'long' ? 32 : 25) && d < 104) {
    const skill = shotSkill(p.a, goalDist);
    const plan = shotPlan(p, rivals, skill, pressure);
    candidates.push({
      kind: 'shot',
      ...plan,
      skill,
      score:
        16 +
        2.4 *
          (1 - plan.block) *
          clamp((18 - goalDist) / 7, 0, 1) *
          clamp((11 - Math.abs(p.x - 34)) / 5, 0, 1) -
        plan.block * 2.5 -
        goalDist * 0.54 +
        (skill - 70) * 0.06 -
        Math.abs(34 - p.x) * 0.24 +
        (t.finishing === 'long' ? 3 : 0),
    });
  }
  const duel = takeOn(w, p, rivals, t);
  if (duel) candidates.push(duel);
  // Compare a low cutback with shooting from the byline, using only recent sightings.
  const byline = d > 96 && Math.abs(p.x - 34) > 7 && !w.held;
  const ownAngle = byline ? threat(s, p, rivals) : 0;
  const mates = known(w, p, s);
  const map = field([p, ...mates], rivals);
  for (const q of mates) {
    if (q === p || beyond(q, w.ball, line)) continue;
    const len = dist(p, q);
    if (len < 3 || len > 16 + p.a.vis * 0.42) continue;
    const forward = depth(s, q.y) - d;
    let cross =
      t.finishing === 'cross' &&
      d > 74 &&
      Math.abs(p.x - 34) > 15 &&
      Math.abs(q.x - 34) < 13 &&
      depth(s, q.y) > 80;
    const through = !cross && q.running && forward > 3;
    const lead = Math.max(0, Math.min(1.25, len / 16) - q.age);
    const x = clamp(q.x + q.vx * lead, 2.3, 65.7);
    // A through ball can stretch a fast run further, but only as far as the
    // passer can judge from a recent sighting. Reuse the same lead at release.
    const runLead = through
      ? sign(s) *
        (t.finishing === 'through'
          ? 6 * clamp(1 + (q.a.pac - 75) * 0.014 * clamp(p.a.vis / 100 - q.age, 0, 1), 0.7, 1.25)
          : 3)
      : 0;
    const y = clamp(q.y + q.vy * lead + runLead, 1, 104);
    const service = passSkill(p.a, len);
    let speed = clamp(10 + len * 0.32, 11, 25);
    // A driven ground pass beats a closing marker. Allow time to receive it.
    if (d < 60 && !cross && !through && pressure > 0.25 && len < 26) {
      const quality = clamp((service - 60) / 32, 0, 1);
      const control = 6.5 + 0.16 * q.a.ft;
      speed += clamp(control - speed, 0, 3) * quality * pressure;
    }
    if (through && line < 76 && d < 60)
      speed = weightPass(p, q, { x, y }, rivals, speed, service);
    let space = opportunity(p, q, { x, y }, rivals, speed);
    // Use a softer delivery across an uncontested corridor only if it stays safe.
    if (len > 30 && !cross && !through && space.gap > 0.4 && space.window > 0.45) {
      const arrivalSpeed = 10 + 0.055 * q.a.ft;
      const soft = Math.sqrt(arrivalSpeed ** 2 + 2 * drag * dist(p, { x, y }));
      if (soft < speed) {
        const slower = opportunity(p, q, { x, y }, rivals, soft);
        if (slower.gap > 0.2 && slower.window > 0.32) {
          speed = soft;
          space = slower;
        }
      }
    }
    const cutback =
      byline && !q.gk && q.age < 0.6 && len < 25 &&
      depth(s, y) < d - 1 && depth(s, y) > 87 && Math.abs(x - 34) < 9 &&
      space.gap > 0.08 && space.window > 0.15 && space.risk < 0.1 &&
      space.danger > ownAngle + 0.15 && forward < 0;
    if (cutback) cross = false;
    const gap = space.gap;
    // Vision and recency limit how much value the passer can recognise.
    const read = clamp(0.35 + p.a.vis * 0.007 - q.age * 0.24, 0.25, 1);
    const room = roomAhead(map, { x, y }, s);
    const switchBonus = switchValue(p, q, { x, y }, rivals, map, space, t);
    const progress = clamp((depth(s, y) - 40) / 20, 0, 1) * clamp((80 - depth(s, y)) / 13, 0, 1);
    const upside =
      read *
      (space.value +
        room * (1 - space.risk) * progress * 0.62 +
        switchBonus +
        (1 - space.risk) * outlet(t, rivals, pressure, line, forward, len, through, x, y, s));

    const wide = Math.abs(q.x - 34) > 17;
    const fav =
      t.direction === 'wings'
        ? wide
        : t.direction === 'centre'
          ? !wide
          : t.direction === 'left'
            ? (q.x - 34) * sign(s) < -12
            : t.direction === 'right'
              ? (q.x - 34) * sign(s) > 12
              : false;
    const pattern = cross ? undefined : combination(w, p, q, space);
    const breakaway =
      forward > 3 && !cross
        ? exposed *
          (1 - space.risk) *
          read *
          clamp((depth(s, y) - line + 12) / 12, 0, 1) *
          clamp((q.a.pac - 60) / 30, 0, 1)
        : 0;
    // A lofted cross can clear a ground interception, but the far post must be reachable.
    const aerialLane =
      cross && len > 14 && len < 36
        ? clamp((depth(s, q.y) - 82) / 10, 0, 1) * clamp((p.a.vis - 45) / 40, 0, 1)
        : 0;
    const score =
      3 +
      aerialLane * clamp(-gap * 4, 0, 4) +
      breakaway * 4 +
      (cross ? 0 : escapeValue(p, q, { x, y }, rivals, space, service)) +
      (cutback
        ? (space.danger - ownAngle) * read * clamp((p.a.sp - 40) / 15, 0, 3)
        : forward * (rush ? 0.39 : t.tempo === 'patient' ? 0.13 : 0.26)) +
      clamp(gap, -1, 0.65) * (t.creativity === 'high' ? 3 : 5) +
      upside -
      space.risk * (t.creativity === 'high' ? 3.5 : 5.2) +
      (fav ? 3 : 0) +
      (q.overlap && forward > 0 && gap > 0 ? 2.4 : 0) +
      (cross ? 6 : 0) +
      (through && t.finishing === 'through' ? 2 : 0) -
      len * (t.passing === 'short' ? 0.17 : t.passing === 'long' ? -0.04 : 0.06) +
      (pattern ? read * (t.passing === 'short' ? 4 : 2.4) : q.id === w.previous?.id ? -2 : 0) -
      q.age * 1.8 +
      pressure * 2;
    candidates.push({
      kind: 'pass',
      to: q.id,
      pattern: cutback ? 'cutback' : pattern,
      forward,
      seenAgo: q.age,
      urgency: through ? releaseWindow(p, q, line, space, service) : 0,
      room,
      switchBonus,
      runLead,
      x,
      y,
      speed,
      skill: cross ? p.a.cro : service,
      score,
      gap,
      space,
      through,
      cross,
    });
  }
  if (
    pressure > 0.32 &&
    !candidates.some((a) => a.kind === 'pass' && a.forward >= 0 && a.space.risk < 0.25 && a.gap > 0)
  ) {
    for (const a of candidates) {
      if (
        a.kind === 'pass' &&
        a.forward < -1 &&
        a.space.risk < 0.15 &&
        a.space.window > 0.15 &&
        a.gap > 0.08 &&
        a.seenAgo < 0.55
      ) {
        a.score += pressure * 5;
        a.pattern = 'reset';
      }
    }
  }
  const choice = { ...candidates.sort((a, b) => b.score - a.score)[0], pressure };
  if (choice.cross) crossTarget(w, p, choice, rivals);
  return choice;
}
