import { stretch } from './short-handed.mjs';
import { applyRuns } from './combinations.mjs';
import { arrival, clamp, dist, drag, HZ } from './physics.mjs';
import { farOutlet } from './control-map.mjs';
import { runValue } from './space.mjs';
import { known } from './perception.mjs';
import { familiar, fit } from './chemistry.mjs';
import { buildShape, pairStrikers } from './structure.mjs';

const back = (p) => ['LB', 'RB', 'LWB', 'RWB'].includes(p.role);
const mid = (p) => ['DM', 'CM', 'AM', 'LM', 'RM'].includes(p.role);
const sign = (s) => (s ? -1 : 1);
const depth = (s, y) => (s ? 105 - y : y);
// Equal geometric alternatives retain their stable candidate order. Tiny differences
// in floating-point distances must not flip the selected side of a passing lane.
function best(list, score) {
  let winner = null,
    value = -Infinity;
  for (const item of list) {
    const rank = Math.round(score(item) * 1e6);
    if (rank > value) {
      value = rank;
      winner = item;
    }
  }
  return winner;
}

// Choose cover relative to our own goal, not the next closest player to the ball.
export function coverFor(w, s, press) {
  const b = w.ball,
    d = depth(s, b.y);
  const target = { x: b.x + clamp((34 - b.x) * 0.34, -6, 6), y: depth(s, Math.max(1, d - 5.5)) };
  const choices = w.teams[s].filter((p) => !p.gk && p !== press);
  const p = best(
    choices,
    (q) =>
      -arrival(q, target) -
      Math.max(0, depth(s, q.y) - d) * 0.14 +
      q.a.mar * 0.008 +
      0.18 * familiar(q, press) - 0.25 * (1 - fit(q)) +
      (q.goal.job === 'cover' ? 0.45 : 0),
  );
  // Read a rolling ball only after release. Do not inspect its intended receiver.
  if (!w.owner && w.groundPassAt != null && !w.shot && w.reboundAt == null &&
      b.z < 0.12 && d > 10 && d < 52 && -sign(s) * b.vy > 8) {
    const skill = clamp((p.a.mar - 45) / 50, 0, 1);
    if (w.tick - w.groundPassAt >= Math.ceil(HZ * (0.32 - skill * 0.18))) {
      const speed = Math.hypot(b.vx, b.vy);
      const time = Math.min(0.65 + 0.35 * skill, (d - 4) / Math.abs(b.vy));
      const travel = time * (1 - 0.5 * drag * time / speed);
      const lane = { x: b.x + b.vx * travel, y: b.y + b.vy * travel };
      const threat = known(w, p, 1 - s).some((q) =>
        !q.gk && q.age < 0.45 && sign(s) * q.vy < -1.5 &&
        dist(q, lane) < 11 && arrival(q, lane) < time + 0.65
      );
      if (threat && Math.abs(lane.x - 34) < 23 && depth(s, lane.y) <= depth(s, p.y) + 2) {
        const blend = 0.45 + 0.45 * skill;
        target.x += (lane.x - target.x) * blend;
        target.y = depth(s, Math.max(2, Math.min(d - 5.5, depth(s, lane.y) - 1.5)));
      }
    }
  }
  // Shade toward a recently seen runner without abandoning the goal side.
  if (w.owner && Math.abs(b.x - 34) > 14 && d < 20) {
    const runs = known(w, p, 1 - s).filter(
      (q) =>
        q.age < 0.35 &&
        q.id !== w.owner.id &&
        !q.gk &&
        sign(s) * q.vy < -1.5 &&
        Math.abs(q.x - 34) < Math.abs(b.x - 34) &&
        depth(s, q.y) < 17 &&
        dist(q, b) < 16,
    );
    const cut = best(runs, (q) => -dist(q, target) - q.age * 5);
    if (cut) {
      const weight = clamp((p.a.mar - 35) / 65, 0, 1);
      target.x += weight * clamp((cut.x + cut.vx * 0.35 - target.x) * 0.65, -4, 4);
    }
  }
  return { p, target };
}

// Allocate marks once. A defender may track only a recently observed opponent.
export function assignMarks(w, s, goals) {
  // When a centre-back is pulled wide, the remaining line protects the
  // central run. Keep the press and cover assignments intact.
  const wide = w.owner && w.owner.s !== s && Math.abs(w.ball.x - 34) > 17 &&
    depth(s, w.ball.y) < 39 && w.teams[s].some((p) => {
      const g = goals[p.i];
      return p.role === 'CB' && (g.job === 'cover' || g.job === 'press') &&
        (p.x - 34) * Math.sign(w.ball.x - 34) > 11 && Math.abs(g.x - 34) > 11;
    });
  const pairs = [];
  for (const p of w.teams[s]) {
    const g = goals[p.i];
    if (g.job !== 'screen') continue;
    for (const q of known(w, p, 1 - s)) {
      if (q.gk || q.id === w.owner?.id || q.age > 0.85) continue;
      const d = dist(q, g);
      const inside = wide && (p.role === 'CB' || p.role === 'DM') &&
        q.age < 0.4 && Math.abs(q.x - 34) < 10 && depth(s, q.y) < 26 &&
        sign(s) * q.vy < -1 && dist(p, q) < 14;
      if (d > (inside ? 18 : 12)) continue;
      const continuity = p.goal.mark === q.id ? 3 : 0;
      const danger = (inside ? 4 : 0) + (q.running ? 3 : 0) + clamp((35 - depth(s, q.y)) * 0.13, 0, 4);
      pairs.push({ p, q, g, score: danger + continuity - d * 0.6 - dist(p, q) * 0.35 - q.age * 2 });
    }
  }
  const taken = new Set();
  for (const { p, q, g } of pairs.sort((a, b) => b.score - a.score)) {
    if (g.mark != null || taken.has(q.id)) continue;
    taken.add(q.id);
    g.mark = q.id;
    const k = clamp((0.2 + p.a.mar * 0.006 + (q.running ? 0.12 : 0) - 0.24 * q.age) * (0.65 + 0.35 * fit(p)), 0.2, 0.91);
    const anticipate = q.running ? fit(p) * clamp((p.a.mar - 50) / 45, 0, 1) * clamp(0.42 - q.age, 0, 0.42) : 0;
    g.x += (q.x + q.vx * anticipate + clamp((34 - q.x) * 0.09, -1, 1) - g.x) * k;
    g.y = clamp(g.y + (q.y + q.vy * anticipate - sign(s) * 1.6 - g.y) * k, 1, 104);
    g.pace = q.running ? 0.96 : 0.84;
  }
  if (wide) {
    // One spare centre-back stays inside rather than following the ball
    // into the same lane as the covering defender.
    const spare = best(w.teams[s].filter((p) => {
      const g = goals[p.i];
      return p.role === 'CB' && g.job === 'screen' && g.mark == null;
    }), (p) => -Math.abs(p.x - 34));
    if (spare) {
      const g = goals[spare.i];
      g.x = clamp(g.x, 29, 39);
    }
  }
  return goals;
}

function clearance(p, point, opponents) {
  let gap = 10;
  for (const q of opponents) {
    const dx = point.x - p.x,
      dy = point.y - p.y;
    const u = clamp(((q.x - p.x) * dx + (q.y - p.y) * dy) / (dx * dx + dy * dy || 1), 0.2, 1);
    gap = Math.min(gap, Math.hypot(q.x - p.x - u * dx, q.y - p.y - u * dy));
  }
  return gap;
}

// Find two non-collinear outlets. The first can move inside, the second stays behind the ball.
function outlets(w, s, goals, free, limit, b = w.ball) {
  const d = depth(s, b.y);
  const radius = w.tactics[s].passing === 'short' ? 11 : 13;
  const chosen = [];
  // Keep one outlet behind the carrier. During flight only one midfielder breaks forward.
  const directions = w.owner ? [1, -1] : [1];
  for (const advance of directions) {
    let option;
    for (const p of free) {
      if (!mid(p) || chosen.includes(p) || dist(p, b) > 32) continue;
      const opponents = known(w, p, 1 - s);
      for (const dir of [-1, 1])
        for (const lateral of [0.55, 0.89]) {
          const x = b.x + dir * lateral * radius;
          const y = d + advance * radius * Math.sqrt(1 - lateral * lateral);
          if (x < 3 || x > 65 || y < 5 || y > limit || y > 99) continue;
          const point = { x, y: depth(s, y) };
          if (dist(p, point) > 23) continue;
          const first = chosen.length ? goals[chosen[0].i] : null;
          const angle = first
            ? Math.abs((first.x - b.x) * (point.y - b.y) - (first.y - b.y) * (point.x - b.x)) /
              (radius * radius)
            : 0;
          if (first && angle < 0.58) continue;
          const score =
            angle * 4 +
            runValue(b, p, point, opponents) +
            Math.min(5, clearance(b, point, opponents)) * 0.7 -
            dist(p, point) * 0.58 -
            dist(goals[p.i], point) * 0.22 +
            (p.role === 'DM' ? -advance * 2 : 0) +
            (p.goal.job === 'outlet' ? 1 : 0) +
            0.45 * familiar(p, w.owner ?? w.receiver) - 0.9 * (1 - fit(p));
          if (!option || score > option.score + 1e-6) option = { score, p, point };
        }
    }
    if (option) {
      const { p, point } = option;
      goals[p.i] = { ...point, pace: 0.91, job: 'outlet' };
      chosen.push(p);
    }
  }
}

// The ball-side winger checks toward the midfielder as the first presser closes.
// Keep the opposite wing high. Use the winger's own observations to pick a lane.
function checkShort(w, s, goals, limit) {
  const p = w.owner;
  if (!p || p.s !== s || !mid(p) || w.tactics[s].passing !== 'short' || p.role === 'DM' || depth(s, p.y) > 76)
    return;
  const rivals = known(w, p, 1 - s);
  const pressing = rivals.some((r) => r.age < 0.5 && dist(r, p) < 10);
  if (!pressing) return;
  const flank = p.x > 34 ? 1 : -1;
  const wide = best(
    w.teams[s].filter(
      (q) =>
        q.base.y > 72 &&
        (q.base.x - 34) * flank > 15 &&
        dist(p, q) < 26 &&
        ['support', 'outlet', 'check'].includes(goals[q.i].job),
    ),
    (q) => -dist(q, p),
  );
  if (!wide || (wide.goal.job !== 'check' && depth(s, wide.y) - depth(s, p.y) < 8)) return;
  const seen = known(w, wide, 1 - s);
  // Keep depth when the winger has a free path. Once committed, finish the check.
  if (wide.goal.job !== 'check') {
    const ahead = { x: wide.x, y: wide.y + sign(s) * 6 };
    const blocked = seen.some((r) => r.age < 0.5 && dist(r, ahead) < 4);
    const trapped = rivals.filter((r) => r.age < 0.5 && dist(r, p) < 8).length > 1;
    const weight = 0.12 + 0.002 * wide.a.posn + (blocked ? 0.36 : 0) + (trapped ? 0.32 : 0);
    if (w.supportRoll >= weight * 10000) return;
  }
  const options = [];
  for (const width of [9, 12, 15])
    for (const advance of [1, 4, 7]) {
      const x = p.x + flank * width,
        y = depth(s, p.y) + advance;
      if (x < 3 || x > 65 || y > limit) continue;
      const point = { x, y: depth(s, y) };
      if (clearance(p, point, seen) > 1.8) options.push(point);
    }
  const spot = best(
    options,
    (q) => runValue(p, wide, q, seen) - dist(wide, q) * 0.16 - dist(p, q) * 0.18 - dist(wide.goal, q) * 0.12,
  );
  if (spot) goals[wide.i] = { ...spot, job: 'check', pace: 0.98 };
}

// Attack separate posts before the delivery. Preserve committed combinations
// and the players covering a possible turnover.
function postRuns(w, s, goals, limit) {
  const b = w.ball, flank = Math.sign(b.x - 34);
  if (!w.owner || Math.abs(b.x - 34) < 16 || depth(s, b.y) < 85 || limit < 88) return;
  const options = w.teams[s].filter(p => p.base.y > 74 && depth(s, p.y) >= 67 &&
    ['run', 'support', 'decoy', 'wideOutlet', 'outlet'].includes(goals[p.i].job));
  const near = best(options.filter(p => Math.abs(p.x - 34) < 13),
    p => p.a.posn * 0.08 - dist(p, { x: 34 + flank * 4, y: depth(s, limit) }));
  if (!near) return;
  const far = best(options.filter(p => p !== near && (p.x - 34) * flank <= 0),
    p => p.a.posn * 0.08 - dist(p, { x: 34 - flank * 5, y: depth(s, limit) }));
  // A lone striker can peel away to either post, even without a second runner.
  for (const p of far ? [near, far] : [near]) {
    const side = p === near ? flank : -flank;
    const rivals = known(w, p, 1 - s).filter(q => !q.gk && q.age < 0.45);
    const target = best((far ? [4, 7, 3] : [4, 7, 3, -4, -6]).map(offset => ({
      x: 34 + side * offset, y: depth(s, Math.min(limit, (p === near && offset > 0 ? 98 : 96) - (offset === 7 ? 2 : 0))),
    })), point => {
      const room = Math.min(5, ...rivals.map(q => dist(point, { x: q.x + q.vx * 0.3, y: q.y + q.vy * 0.3 })));
      return room * p.a.posn / 100 - 0.24 * Math.abs(Math.abs(point.x - 34) - 4) -
        0.12 * dist(point, p);
    });
    goals[p.i] = { ...target, job: 'run', pace: 1 };
  }
}

// Leave the first runner high. A midfielder arrives behind the front line for a cutback.
function lateArrival(w, s, goals, limit) {
  const b = w.ball,
    d = depth(s, b.y);
  if (
    !w.owner ||
    Math.abs(b.x - 34) < 16 ||
    d < 83 ||
    limit < 88 ||
    !goals.some((g) => g.job === 'run' || g.job === 'oneTwo')
  )
    return;
  const runner = best(
    w.teams[s].filter(
      (p) =>
        ['CM', 'AM'].includes(p.role) &&
        ['support', 'outlet'].includes(goals[p.i].job) &&
        depth(s, p.y) > 64 &&
        depth(s, p.y) < d &&
        dist(p, b) < 29,
    ),
    (p) => p.a.posn * 0.04 - dist(p, { x: 34, y: depth(s, 89) }) * 0.25 + (p.goal.job === 'late' ? 2 : 0),
  );
  if (!runner) return;
  const targets = [];
  for (const x of [28, 34, 40])
    for (const y of [87, 90, 93]) {
      if (y > limit || y > d + 4) continue;
      const point = { x, y: depth(s, y) };
      if (goals.some((g) => ['run', 'oneTwo', 'thirdMan', 'carry'].includes(g.job) && dist(point, g) < 7))
        continue;
      targets.push(point);
    }
  const rivals = known(w, runner, 1 - s);
  const target = best(
    targets,
    (q) =>
      runValue(b, runner, q, rivals) +
      0.5 * Math.min(5, clearance(b, q, rivals)) -
      0.18 * dist(runner, q) -
      0.12 * dist(runner.goal, q),
  );
  if (target) goals[runner.i] = { ...target, job: 'late', pace: 0.95 };
}

function channelRun(w, s, front, runner, point, limit) {
  const b = w.ball;
  const seen = known(w, w.owner, 1 - s);
  if (!seen.some((r) => r.age < 0.55 && sign(s) * (b.y - r.y) > 1 && dist(b, r) < 16)) return;
  const options = [];
  for (const p of front) {
    if (p === runner || depth(s, p.y) > limit + 1) continue;
    const rivals = known(w, p, 1 - s).filter((r) => r.age < 0.65);
    if (!rivals.length) continue;
    const targetDepth = limit - 1 - (100 - p.a.posn) * 0.04;
    // An overlapping full-back already releases the near winger inside.
    // The remaining wide forward can stretch the back line in his own lane.
    const wide = w.tactics[s].direction === 'wings' && Math.abs(p.base.x - 34) > 17;
    // Avoid committing a second wide runner without central cover behind the ball.
    if (wide) {
      const cover = w.teams[s].filter((q) =>
        q !== p && q !== runner && !q.gk && sign(s) * (b.y - q.y) > 3 && Math.abs(q.x - 34) < 18
      );
      if (cover.length < 3) continue;
    }
    const lanes = wide ? (p.base.x < 34 ? [18, 26, 14, 7] : [50, 42, 54, 61]) : [18, 26, 42, 50];
    const start = options.length;
    for (const x of lanes) {
      // Keep a viable inside run. Use the touchline when the inside lanes are closed.
      if (wide && Math.abs(x - 34) > 17 && options.length > start) break;
      if (Math.abs(x - point.x) < 12 || Math.abs(x - p.x) > 13) continue;
      const target = { x, y: depth(s, targetDepth) };
      const time = arrival(p, target);
      if (time > 2.6 || rivals.some((r) => arrival(r, target) < time + 0.12)) continue;
      if (clearance(b, target, rivals) < 1.8) continue;
      options.push({ p, x, depth: targetDepth, value: runValue(b, p, target, rivals) - time });
    }
  }
  return best(options, (q) => q.value);
}

export function coordinate(w, s, goals, line, counter) {
  const b = w.ball,
    d = depth(s, b.y),
    t = w.tactics[s];
  const limit = Math.min(100, Math.max(d, line) - 1);
  buildShape(w, s, goals, limit);
  const free = w.teams[s].filter((p) => goals[p.i].job === 'support');
  // Release a high outlet as soon as the last line comes within passing range.
  const spaceBehind = line < 76 && line - d < 35;
  if (d < 44 && !counter && !spaceBehind) return goals;
  const flank = Math.sign(b.x - 34);
  const same = (p) => (p.base.x - 34) * flank > 0;
  const wing =
    t.direction === 'wings' || (flank * sign(s) > 0 ? t.direction === 'right' : t.direction === 'left');
  const fb = free.find((p) => same(p) && back(p));
  const wide = free.find((p) => same(p) && p.base.y > 74 && Math.abs(p.base.x - 34) > 17);
  const set = (p, x, y, job, pace) => {
    goals[p.i] = { x: clamp(x, 2, 66), y: depth(s, clamp(y, 3, limit)), job, pace };
  };
  if (fb && wing && Math.abs(b.x - 34) > 9 && d < 91 && d - depth(s, fb.y) < 24) {
    set(fb, 34 + flank * 30, d + 15, 'overlap', 1);
    if (wide) set(wide, 34 + flank * 16, d + 8, 'inside', 0.87);
    const anchor =
      free.find((p) => p.role === 'DM') ||
      best(
        free.filter((p) => p.role === 'CM'),
        (p) => -depth(s, p.y),
      );
    if (anchor) set(anchor, 34 + flank * 13, d - 10, 'balance', 0.82);
    const far = free.find((p) => back(p) && !same(p));
    if (far) set(far, 34 - flank * 13, d - 16, 'balance', 0.82);
  }
  const spare = () => free.filter((p) => goals[p.i].job === 'support');
  if ((spaceBehind || counter || d > 53) && line - d < (spaceBehind ? 35 : 29) && d < 97) {
    const front = spare().filter((p) => p.base.y > 74 && dist(p, b) < 42);
    const runner = best(
      front,
      (p) =>
        p.a.posn * 0.11 +
        p.a.pac * 0.04 -
        Math.abs(depth(s, p.y) - limit) * 0.32 -
        Math.abs(p.x - b.x) * 0.18 +
        (p.goal.job === 'run' ? 4 : 0),
    );
    if (runner) {
      const rivals = known(w, runner, 1 - s);
      const point = best(
        [-8, -4, 4, 8].map((dx) => ({ x: clamp(runner.base.x + dx, 5, 63), y: depth(s, limit) })),
        (q) =>
          runValue(b, runner, q, rivals) +
          Math.min(7, clearance(b, q, rivals)) * 0.62 -
          0.24 * dist(q, runner) -
          0.12 * dist(q, runner.goal) -
          0.13 * Math.abs(q.x - 34),
      );
      set(runner, point.x, limit - (100 - runner.a.posn) * 0.027, 'run', 1);
      // When the first wave is behind the ball, attack a second channel.
      // A free runner still needs to reach it before the nearest observed marker.
      const second = w.owner && d > 34 && d < 76 && line < 79 && limit - d < 25
        ? channelRun(w, s, front, runner, point, limit)
        : null;
      if (second) set(second.p, second.x, second.depth, 'run', 1);
      const decoy = !second && best(
        front.filter((p) => p !== runner && known(w, p, 1 - s).some((q) => dist(p, q) < 6)),
        (p) => p.a.posn,
      );
      if (decoy) {
        const side = decoy.x > point.x ? 1 : -1;
        set(decoy, point.x + side * 14, limit - 6, 'decoy', 0.9);
      }
    }
  }
  pairStrikers(w, s, goals, limit);
  if (w.owner) {
    outlets(w, s, goals, spare(), limit);
  } else if (
    t.line === 'low' && t.onWin === 'counter' && w.receiver && w.groundPassAt != null &&
    !w.shot && sign(s) * b.vy > 6 && d > 32 && d < 70
  ) {
    // Support the projected reception while the pass is still travelling.
    // The race target already accounts for reach and rolling friction.
    const meet = goals[w.receiver.i];
    if (meet?.job === 'race' && line < 79 && depth(s, meet.y) > Math.max(52.5, d + 2) && depth(s, meet.y) < line &&
        known(w, w.receiver, 1 - s).some((r) =>
          !r.gk && r.age < 0.55 && sign(s) * (b.y - r.y) > 1 && dist(b, r) < 16)) {
      outlets(w, s, goals, spare().filter((p) => p.role !== 'DM'), limit, meet);
    }
  }
  // When the wide player carries, make the inside midfielder an immediate diagonal outlet.
  if (wing && Math.abs(b.x - 34) > 18 && d < 90) {
    const link = best(
      free.filter((p) => p.role === 'CM' && same(p)),
      (p) => -dist(p, b),
    );
    if (link && goals[link.i].job !== 'balance') {
      const rivals = known(w, link, 1 - s);
      const point = best(
        [-9, -3, 4].map((dy) => ({ x: b.x - 11 * flank, y: depth(s, Math.min(limit, d + dy)) })),
        (q) =>
          runValue(b, link, q, rivals) +
          Math.min(5, clearance(b, q, rivals)) * 0.45 -
          dist(link, q) * 0.28 -
          dist(link.goal, q) * 0.14,
      );
      set(link, point.x, depth(s, point.y), 'outlet', 0.95);
    }
  }
  if (Math.abs(b.x - 34) > 11 && d < 88) {
    for (const p of spare()) {
      if (same(p) || p.base.y < 73 || Math.abs(p.base.x - 34) < 17) continue;
      goals[p.i] = farOutlet(b, p, goals[p.i], limit, known(w, p, 1 - s), [p, ...known(w, p, s)]);
    }
  }
  if (w.teams[s].length > w.teams[1 - s].length) stretch(w, s, goals, limit);
  checkShort(w, s, goals, limit);
  applyRuns(w, s, goals, limit);
  postRuns(w, s, goals, limit);
  lateArrival(w, s, goals, limit);
  // Reserve lanes in tactical priority order. Never displace a player racing for the ball.
  const fixed = [],
    priority = [
      'race',
      'carry',
      'overlap',
      'balance',
      'oneTwo',
      'thirdMan',
      'run',
      'late',
      'check',
      'inside',
      'outlet',
      'decoy',
      'wideOutlet',
      'support',
    ];
  for (const job of priority)
    for (const g of goals) {
      if (g.job !== job) continue;
      if (job !== 'race' && job !== 'carry' && fixed.some((q) => dist(q, g) < 6)) {
        const candidates = [];
        for (const dx of [0, -6, 6, -10, 10])
          for (const dy of job === 'decoy' ? [0, -6] : [0, -6, 6]) {
            const q = { x: g.x + dx, y: g.y + dy * sign(s) };
            if (q.x >= 2 && q.x <= 66 && depth(s, q.y) >= 3 && depth(s, q.y) <= limit) candidates.push(q);
          }
        const spot = best(candidates, (q) => Math.min(6, ...fixed.map((r) => dist(r, q))) * 10 - dist(q, g));
        if (spot) Object.assign(g, spot);
      }
      fixed.push(g);
    }
  return goals;
}
