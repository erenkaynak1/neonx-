import { composure, kickTiming, beatsWait } from './matchup.mjs';
import { tackleEdge, challengeRecovery, delivery } from './technique.mjs';
import { restartAt } from './restarts.mjs';
import { challenge, whistle, prepare } from './referee.mjs';
import { readCross, aerialRuns, headContact, redirect, jumpHeight } from './aerial.mjs';
import {
  frameHit,
  rebound,
  shotSpread,
  launchHeight,
  watchShot,
  respond,
  saveContact,
  save,
  inArea,
} from './finishing.mjs';
import { beginDuel, duelGoals, finishDuel } from './duel.mjs';
import { linkPlay } from './combinations.mjs';
import { FORMATIONS, zonePoint } from '../formations.mjs';
import { makeRng } from '../core.mjs';
import { shape, decide, offsideLine, beyond } from './intent.mjs';
import { move, exert, roll, contact, boundary, separate, dist, clamp, HZ } from './physics.mjs';

import { scan } from './perception.mjs';
import { firstTouch, carryTouch, tackleTouch } from './touch.mjs';
const point = (zone) => {
  const p = zonePoint(zone);
  return { x: p.x / 10, y: p.y / 10 };
};
const record = (w, kind, p, detail = {}) => w.events.push({ tick: w.tick, kind, player: p?.id, ...detail });
const jitter = (w) => (w.rng.roll() + w.rng.roll() - 9999) / 10000;

// Controlled open-play fixture, not a kickoff or a replacement for tournament results.
export function start({ home, away, seed = 1, continuous = false, tacticHome = {}, tacticAway = {} }) {
  const teams = [home, away].map((squad, s) =>
    FORMATIONS[squad.formation].map(([slot, , role, pos, def], i) => {
      const player = squad.players[slot],
        base = point(pos),
        block = point(def),
        gk = role === 'GK';
      // Store lateral anchors in world coordinates for BOTH phases. Depth stays team-relative.
      if (s) { base.x = 68 - base.x; block.x = 68 - block.x; }
      const x = s ? block.x : base.x;
      const y = gk ? (s ? 99 : 8) : s ? 105 - (block.y * 0.78 + 1) : base.y * 0.73 + 2;
      return {
        id: s * 11 + i,
        i,
        s,
        slot,
        role,
        name: player.name,
        a: { ...player.attrs },
        base,
        def: block,
        gk,
        x,
        y,
        vx: 0,
        vy: 0,
        face: s ? -Math.PI / 2 : Math.PI / 2,
        stride: 0,
        fatigue: 0,
        strain: 0,
        exertion: 0,
        memory: [],
        ready: 0,
        kick: 0,
        nextTouch: 0,
        goal: { x, y, pace: 0, job: 'hold' },
      };
    }),
  );
  const players = teams.flat();
  const owner = teams[0].find((p) => p.role === 'DM') || teams[0].find((p) => p.role === 'CM') || teams[0][5];
  const ball = { x: owner.x, y: owner.y + 0.48, z: 0, vx: 0, vy: 0, vz: 0 };
  // One stable preference per possession. Keep movement choices independent of kick error.
  const supportRng = makeRng(seed ^ 0x9e3779b9);
  return {
    continuous,
    score: [0, 0],
    lastTouch: owner,
    referee: makeRng(seed ^ 0x31adc542),
    active: players,
    restart: null,
    supportRng,
    supportRoll: supportRng.roll(),
    teams,
    formations: [home.formation, away.formation],
    players,
    ball,
    owner,
    tactics: [tacticHome, tacticAway],
    tick: 0,
    side: 0,
    rng: makeRng(seed),
    keeperRng: makeRng(seed ^ 0x43ac510d),
    events: [],
    turnover: -1000,
    next: 18,
    action: null,
    receiver: null,
    groundPassAt: null,
    ended: null,
    previous: null,
    link: null,
    shot: null,
    crossRuns: null,
    reboundAt: null,
    held: false,
    duel: null,
    offside: [],
  };
}
function gain(w, p, kind, touch = null) {
  if (kind !== 'receive' || w.link?.pivot !== p.id) w.link = null;
  if (w.side !== p.s) {
    w.turnover = w.tick;
    w.supportRoll = w.supportRng.roll();
  }
  w.side = p.s;
  w.shot = null;
  w.reboundAt = null;
  w.lastTouch = p;
  w.owner = p;
  w.held = kind === 'keeper';
  p.nextTouch = w.tick;
  w.receiver = null;
  w.action = null;
  w.offside = [];
  w.carrySince = null;
  w.next = w.tick + (touch?.ticks ?? Math.round(9 + (100 - p.a.ft) * 0.4));
  // A receiver who has scanned an outlet can play off the first touch.
  if (
    kind === 'receive' &&
    touch?.pressure > 0.25 &&
    (p.s ? 105 - p.y : p.y) < 60 &&
    p.memory.some((q) => q && q.s === p.s && w.tick - q.tick <= 18 && dist(p, q) < 22)
  ) {
    w.next -= Math.round(9 * touch.pressure * composure(p, p.a.sp));
  }
  w.next += Math.round(3 * p.fatigue);
  w.cushion = touch ? Math.min(7, touch.ticks) : 0;
  record(w, kind, p, { from: w.previous?.id, distance: dist(p, w.ball), touch });
}
function release(w, p, a) {
  const b = w.ball;
  // The passing choice is committed. Refine aim only with a fresh sighting.
  if (a.kind === 'pass') {
    const seen = p.memory[a.to];
    if (seen && w.tick - seen.tick <= 6) {
      const lead = Math.min(1.2, dist(p, seen) / a.speed);
      a.x = clamp(seen.x + seen.vx * lead, 2.3, 65.7);
      a.y = clamp(seen.y + seen.vy * lead + a.runLead, 1, 104);
    }
  }
  // Keep a cross in the runner's path, clear of the keeper's immediate reach.
  if (a.cross) {
    a.x = clamp(a.x + (a.offsetX ?? 0), 1, 67);
    a.y = clamp(a.y + (a.offsetY ?? 0), 1, 104);
  }
  if (a.cross) a.y = p.s ? Math.max(9, a.y) : Math.min(96, a.y);
  const length = dist(b, a);
  const error =
    jitter(w) *
    (a.kind === 'shot'
      ? shotSpread(p, a)
      : 0.008 +
        (100 - a.skill) * 0.0024 +
        a.pressure * 0.078 * (1 - 0.65 * (a.quick ?? 0) * clamp((a.pressure - 0.25) * 3, 0, 1)));
  const heading = Math.atan2(a.y - b.y, a.x - b.x) + error;
  const flight = a.cross ? delivery(length, a, jitter(w), jitter(w)) : null;
  const bend = flight ? (p.s ? -1 : 1) * Math.sign(p.x - 34) * flight.bend : 0;
  const angle = heading - bend / 2;
  b.curve = bend / (flight?.arc || 1);
  const speed = flight?.speed ?? a.speed;
  b.vx = speed * Math.cos(angle);
  b.vy = speed * Math.sin(angle);
  b.vz = a.cross ? flight.vz : a.kind === 'shot' ? launchHeight(length, a, w.rng.roll() / 5000 - 1) : 0;
  w.shot = a.kind === 'shot' ? watchShot(w, p) : null;
  if (w.shot && a.guess) {
    w.shot.guess = a.guess;
    w.shot.react = w.tick + Math.round(16 - 0.09 * (w.players[w.shot.id].a.ref ?? 50));
  }
  if (w.shot && a.wall) {
    w.shot.wall = a.wall;
    w.shot.kickedAt = w.tick;
  }
  p.ready = w.tick + 15;
  p.kick = p.ready;
  w.previous = w.lastTouch = p;
  w.directRestart = a.restart;
  if (a.restart === 'throwIn') {
    b.z = 1.85;
    const flight = Math.expm1(0.012 * length) / (0.012 * a.speed);
    b.vz = 4.905 * flight - 1.45 / flight;
    p.kick = 0;
  }
  w.owner = null;
  w.held = false;
  w.action = null;
  w.receiver = w.players[a.to] || null;
  w.groundPassAt = a.kind === 'pass' && !a.cross && a.restart !== 'throwIn' ? w.tick : null;
  const line = offsideLine(w.teams[1 - p.s], p.s);
  w.offside = w.teams[p.s].filter((q) => q !== p && beyond(q, b, line));
  if (['throwIn', 'corner', 'goalKick'].includes(a.restart)) w.offside = [];
  w.crossRuns = a.cross ? readCross(w) : null;
  w.link = linkPlay(w, p, a, length);
  record(w, a.kind, p, {
    ...(w.shot
      ? { style: a.style, aimX: a.x, vz: b.vz, react: w.shot.react, screened: w.shot.screened }
      : {}),
    restart: a.restart,
    pattern: a.pattern,
    to: a.to,
    gap: a.gap,
    space: a.space,
    room: a.room,
    switchBonus: a.switchBonus,
    seenAgo: a.seenAgo,
    skill: a.skill,
    pressure: a.pressure,
    error,
    through: a.through,
    cross: a.cross,
    ...(flight ? { speed, vz: b.vz, aimX: a.x, aimY: a.y } : {}),
    length,
  });
}
function finish(w, e) {
  w.link = null;
  w.shot = null;
  w.reboundAt = null;
  w.crossRuns = null;
  const last = w.owner ?? w.lastTouch ?? w.previous;
  if (
    e.kind === 'goal' &&
    (['throwIn', 'indirect'].includes(w.directRestart) || (w.directRestart && last.s !== e.side))
  )
    e = { kind: 'out', line: 'y' };
  if (e.kind === 'goal') w.score[e.side]++;
  record(w, e.kind, last, { side: e.side });
  if (w.continuous) return restartAt(w, e, last.s);
  w.ended = e.kind;
}
function free(w, old) {
  const b = w.ball;
  roll(b);
  const exit = boundary(old, b);
  let first = exit?.t ?? Infinity,
    winner = null,
    header = false;
  const frame = frameHit(old, b);
  if (frame && frame.t < first) first = frame.t;
  for (const p of w.active) {
    if (w.tick < p.ready) continue;
    const hands = p.gk && inArea(p, old);
    const wallTime = w.shot?.wall?.includes(p.id) ? (w.tick - w.shot.kickedAt) / HZ : Infinity;
    const wall = wallTime <= 0.6;
    const lift = wall ? Math.max(0, (wallTime - 0.11) * (0.6 - wallTime) * 4.905) : 0;
    let t =
      hands && w.shot?.id === p.id
        ? saveContact(w, p, b, old)
        : contact(
            p,
            b,
            old,
            hands ? 1 + (p.a.ref ?? 50) * 0.009 : 0.46 + p.a.ft * 0.004,
            hands ? 2.55 : wall ? 1.66 + lift : 1.02,
          );
    if (hands && t <= 1 && !inArea(p, { x: old.x + (b.x - old.x) * t, y: old.y + (b.y - old.y) * t }))
      t = contact(p, b, old, 0.46 + p.a.ft * 0.004, 1.02);
    if (p.jump) t = Infinity;
    const head = headContact(w, p, old);
    if (Math.min(t, head) < first) {
      header = head < t;
      t = Math.min(t, head);
      first = t;
      winner = p;
    }
  }
  if (first === Infinity) return;
  for (const k of ['x', 'y', 'z']) b[k] = old[k] + (b[k] - old[k]) * first;
  if (!winner && frame && first === frame.t) {
    w.crossRuns = null;
    b.curve = 0;
    rebound(b, frame);
    w.reboundAt = w.tick;
    if (w.shot && b.vy * (w.players[w.shot.id].s ? 1 : -1) <= 0) w.shot = null;
    if (w.shot) {
      w.shot.react = w.tick + 7;
      w.shot.guess = null;
      w.shot.target = null;
      w.shot.hold = { ...w.players[w.shot.id].goal };
    }
    w.receiver = null;
    w.link = null;
    record(w, frame.axis === 'x' ? 'post' : 'bar', w.previous);
    return;
  }
  if (!winner) return finish(w, exit);
  if (w.directRestart && winner === w.lastTouch) return finish(w, { kind: 'doubleTouch' });
  if (w.offside.includes(winner)) return finish(w, { kind: 'offside' });
  b.curve = 0;
  const p = winner;
  w.lastTouch = p;
  w.directRestart = null;
  if (w.shot?.wall?.includes(p.id) && w.tick - w.shot.kickedAt <= 0.6 * HZ) {
    // Deflect off the wall without granting control at chest height.
    const nx = b.x - p.x, ny = b.y - p.y;
    const dot = Math.min(0, b.vx * nx + b.vy * ny) / Math.max(0.01, nx * nx + ny * ny);
    b.vx = (b.vx - 1.55 * dot * nx) * 0.52;
    b.vy = (b.vy - 1.55 * dot * ny) * 0.52;
    b.vz *= 0.35;
    p.ready = w.tick + 10;
    w.shot = null;
    w.reboundAt = w.tick;
    record(w, 'deflect', p, { wall: true, from: w.previous.id });
    return;
  }
  if (header) {
    const { kind, ...detail } = redirect(w, p);
    record(w, kind, p, { from: w.previous.id, ...detail });
    w.previous = p;
    if (kind === 'clearance') w.reboundAt = w.tick;
    if (p.s !== w.side) {
      w.turnover = w.tick;
      w.supportRoll = w.supportRng.roll();
    }
    w.side = p.s;
    w.crossRuns = w.link = w.receiver = null;
    const line = offsideLine(w.teams[1 - p.s], p.s);
    w.offside = w.teams[p.s].filter((q) => q !== p && beyond(q, b, line));
    return;
  }
  w.crossRuns = null;
  if (p.gk && inArea(p, b)) {
    if (w.shot?.id === p.id && save(w, p) === 'parry') {
      w.shot = null;
      w.reboundAt = w.tick;
      record(w, 'parry', p, { from: w.previous.id, distance: dist(p, b) });
      return;
    }
    b.vx = b.vy = b.vz = 0;
    gain(w, p, 'keeper');
    return;
  }
  w.shot = null;
  const touch = firstTouch(w, p);
  b.vx = touch.vx;
  b.vy = touch.vy;
  b.vz = 0;
  if (touch.heavy) {
    w.link = null;
    p.ready = w.tick + Math.min(16, touch.ticks);
    w.receiver = null;
    record(w, p.s === w.side ? 'heavy' : 'deflect', p, { touch });
    return;
  }
  gain(w, p, p.s === w.side ? 'receive' : 'intercept', touch);
}
function control(w, p) {
  const b = w.ball;
  const defender =
    !w.held &&
    w.teams[1 - p.s]
      .filter((q) => !q.jump && q.ready <= w.tick && dist(q, b) < 0.61 + q.a.tac * 0.004)
      .sort((a, c) => dist(a, b) - dist(c, b))[0];
  if (defender) {
    const t = w.tactics[defender.s];
    const edge = tackleEdge(p, defender, b);
    const success =
      edge + 45 * jitter(w) + (t.tackling === 'hard' ? 8 : t.tackling === 'careful' ? -8 : 0) > 0;
    defender.poseKind = success ? 'lunge' : 'slide';
    defender.poseUntil = w.tick + 27;
    const foul = challenge(w, p, defender, success);
    if (foul) return whistle(w, p, defender, foul);
    if (success) {
      p.ready = w.tick + 24;
      const spill = tackleTouch(w, defender);
      if (!spill) return gain(w, defender, 'tackle');
      defender.ready = w.tick + spill.ticks;
      b.vx = spill.vx;
      b.vy = spill.vy;
      b.vz = b.z = b.curve = 0;
      w.owner = w.action = w.receiver = w.link = w.groundPassAt = null;
      w.offside = [];
      w.cushion = 0;
      w.lastTouch = w.previous = defender;
      w.reboundAt = w.tick;
      record(w, 'deflect', defender, { from: p.id, challenge: true });
      return;
    }
    defender.ready =
      w.tick + challengeRecovery(defender, w.duel?.opponent === defender.id);
    record(w, 'evade', p, { opponent: defender.id });
  }
  if (w.cushion > 0) {
    w.cushion--;
    roll(b);
    if (dist(p, b) > 1.12) {
      w.owner = null;
      w.cushion = 0;
      p.ready = w.tick + 5;
      w.link = null;
      record(w, 'loose', p);
    }
    return;
  }
  let early;
  // During patient build-up a newly observed run can break the usual carry rhythm.
  // Preserve the scheduled full decision if the runner still isn't the best option.
  if (
    !w.duel &&
    !w.action &&
    w.tick < w.next &&
    w.link?.pivot === p.id &&
    w.tactics[p.s].passing === 'short' &&
    w.link.lookAt <= w.tick
  ) {
    w.link.lookAt = w.tick + Math.round(25 - 0.13 * p.a.vis);
    if (
      p.memory.some(
        (q) =>
          q &&
          q.s === p.s &&
          w.tick - q.tick <= 10 &&
          q.tick >= w.link.start &&
          (q.job === 'oneTwo' || q.job === 'thirdMan'),
      )
    ) {
      const option = decide(w, p);
      if (option.pattern === 'oneTwo' || option.pattern === 'thirdMan') early = option;
    }
  }
  // Reconsider a carry only after a new scan. Never interrupt touch or kick preparation.
  if (!early && !w.action && !w.duel && !w.held && w.carrySince != null &&
      w.tick < w.next && w.tick - w.carrySince >= Math.round(17 - p.a.vis * 0.12) &&
      p.memory.some(q => q && q.s === p.s && q.running && q.tick === w.tick - 1)) {
    const pass = decide(w, p);
    if (beatsWait(p, pass, w.next - w.tick)) early = pass;
  }
  if (!w.action && (early || w.tick >= w.next)) {
    const a = early ?? decide(w, p),
      tempo = w.tactics[p.s].tempo;
    w.carrySince = a.kind === 'carry' ? w.tick : null;
    w.next = w.tick + (tempo === 'patient' ? 39 : tempo === 'fast' ? 15 : 24);
    if (w.link) w.link.lookAt = w.tick + Math.round(25 - 0.13 * p.a.vis);
    if (a.kind === 'takeOn') {
      beginDuel(w, p, a);
      record(w, 'takeOn', p, { opponent: a.opponent, side: a.side, room: a.room, quick: a.quick });
    } else if (a.kind !== 'carry') {
      const { quick, ticks } = kickTiming(p, a);
      w.action = { ...a, quick, at: w.tick + ticks };
    }
  }
  if (w.action && w.tick >= w.action.at && dist(p, b) < 1 && b.z < 0.1) return release(w, p, w.action);
  if (w.held) {
    const k = Math.min(1, 0.14 / (dist(p, b) || 1));
    b.x += (p.x - b.x) * k;
    b.y += (p.y - b.y) * k;
    b.z = Math.max(0, b.z - 0.09);
    return;
  }
  if (w.tick >= p.nextTouch && dist(p, b) < 1.15 && b.z < 0.4) carryTouch(w, p);
  roll(b);
  if (dist(p, b) > 1.32) {
    w.owner = null;
    w.action = null;
    w.receiver = null;
    p.ready = w.tick + 4;
    w.link = null;
    record(w, 'loose', p);
  }
}
export function step(w) {
  if (w.ended) return;
  if (w.restart) {
    const { taker } = w.restart;
    const action = prepare(w);
    if (action) release(w, taker, action);
    return;
  }
  if (w.link && w.tick >= w.link.until) w.link = null;
  for (const p of w.active) if (!w.tick || (w.tick + p.id) % 5 === 0) scan(w, p);
  if (w.tick % 10 === 0 || w.reboundAt === w.tick) {
    const targets = [...shape(w, 0), ...shape(w, 1)];
    w.active.forEach((p, i) => (p.goal = targets[i]));
  }
  duelGoals(w);
  respond(w);
  aerialRuns(w);
  const old = { ...w.ball };
  w.tick++;
  for (const p of w.active) {
    if (p.jump && !jumpHeight(p, w.tick)) p.jump = null;
    p.prevX = p.x;
    p.prevY = p.y;
    if (w.shot?.wall?.includes(p.id) && w.tick - w.shot.kickedAt <= 0.6 * HZ) {
      p.vx = p.vy = 0;
    } else if (p.jump) {
      // No steering in mid-air. Keep take-off momentum until landing.
      p.x = clamp(p.x + p.vx / HZ, 0, 68);
      p.y = clamp(p.y + p.vy / HZ, 0, 105);
    } else {
      const vx = p.vx, vy = p.vy;
      move(p);
      exert(p, vx, vy);
    }
    const focus = p.jump
      ? w.ball
      : p === w.owner
        ? w.action || p.goal
        : Math.hypot(p.vx, p.vy) > 4
          ? p.goal
          : w.ball;
    const delta = Math.atan2(focus.y - p.y, focus.x - p.x) - p.face;
    p.face += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -0.13, 0.13);
  }
  for (const p of w.active) {
    p.inX = p.vx;
    p.inY = p.vy;
  }
  separate(w.active, w.crossRuns, w.owner);
  if (w.owner) {
    control(w, w.owner);
    if (w.restart || w.ended) return;
    const exit = boundary(old, w.ball);
    if (exit) finish(w, exit);
  } else free(w, old);
  finishDuel(w);
}
export function play(w, seconds = 30) {
  for (let i = 0; i < seconds * HZ && !w.ended; i++) step(w);
  return w;
}
