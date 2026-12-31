// Stable test squads with the attributes and slots of Draft XI. Reports pass the real pool.
import { TEST_SQUAD } from './frozen-squad.mjs';
import { FORMATIONS } from '../formations.mjs';
export function fixture(pool = TEST_SQUAD) {
  const used = new Set();
  return ['Lime', 'Mavi'].map((name) => {
    const formation = '4-3-3',
      players = {};
    for (const [slot, , role] of FORMATIONS[formation]) {
      const p = pool.find((p) => !used.has(p.id) && p.positions.includes(role));
      if (!p) throw Error(role);
      players[slot] = p;
      used.add(p.id);
    }
    return { name, formation, players };
  });
}

// A reproducible wide possession for the movement lab. No prescribed pass or finish.
export function wideStart(w) {
  const positions = [
    [34, 9],
    [14, 45],
    [26, 40],
    [42, 42],
    [60, 62],
    [36, 51],
    [22, 60],
    [45, 58],
    [10, 73],
    [36, 79],
    [54, 65],
  ];
  for (const p of w.teams[0]) [p.x, p.y] = positions[p.i];
  const p = w.teams[0][10];
  w.owner = p;
  w.ball.x = p.x;
  w.ball.y = p.y + 0.48;
  return w;
}

// Equal pass distances. The only difference is the position of the central marker.
export function spaceStart(w, closed) {
  const home = [
    [34, 8],
    [9, 43],
    [24, 39],
    [40, 40],
    [61, 47],
    [44, 69],
    [18, 58],
    [40, 54],
    [9, 75],
    [34, 86],
    [54, 86],
  ];
  const away = [
    [34, 103],
    [63, 67],
    [7, 97],
    closed ? [34, 88] : [13, 90],
    [6, 80],
    [24, 62],
    [30, 56],
    [53, 52],
    [16, 46],
    [34, 43],
    [57, 40],
  ];
  for (const p of w.players) [p.x, p.y] = (p.s ? away : home)[p.i];
  w.ball.x = w.owner.x;
  w.ball.y = w.owner.y + 0.48;
  return w;
}

// Identical attacking positions, either a compact press or a covered far wing.
export function switchStart(w, covered) {
  const home = [
    [34, 9],
    [11, 35],
    [25, 38],
    [40, 38],
    [61, 46],
    [51, 56],
    [24, 48],
    [42, 65],
    [12, 68],
    [34, 78],
    [59, 73],
  ];
  const away = [
    [34, 99],
    [60, 79],
    [39, 85],
    [25, 82],
    covered ? [13, 71] : [53, 67],
    [47, 66],
    [52, 60],
    [57, 63],
    [44, 48],
    [34, 39],
    [16, 43],
  ];
  for (const p of w.players) [p.x, p.y] = (p.s ? away : home)[p.i];
  w.ball.x = w.owner.x;
  w.ball.y = w.owner.y + 0.48;
  w.owner.face = 2.08;
  return w;
}

export function comboStart(w, closed) {
  const home = [
    [34, 9],
    [8, 42],
    [27, 37],
    [43, 39],
    [60, 44],
    [34, 51],
    [24, 63],
    [38, 61],
    [9, 64],
    [41, 75],
    [59, 67],
  ];
  const away = [
    [34, 100],
    [57, 76],
    [41, 82],
    [36, 91],
    [10, 77],
    [47, 72],
    closed ? [24, 74] : [17, 67],
    [13, 56],
    [46, 49],
    [34, 44],
    [13, 47],
  ];
  for (const p of w.players) [p.x, p.y] = (p.s ? away : home)[p.i];
  w.owner = w.players[6];
  w.owner.face = 0.55;
  w.ball.x = w.owner.x;
  w.ball.y = w.owner.y + 0.48;
  return w;
}

// Isolated right winger and a retreating full-back. Only starting geometry is set.
export function duelStart(w) {
  const home = [
    [34, 8],
    [8, 38],
    [24, 35],
    [39, 34],
    [56, 48],
    [30, 48],
    [20, 57],
    [40, 52],
    [12, 64],
    [34, 72],
    [54, 68],
  ];
  const away = [
    [34, 100],
    [54, 72.5],
    [38, 81],
    [29, 80],
    [15, 75],
    [35, 66],
    [42, 62],
    [18, 58],
    [44, 40],
    [34, 38],
    [15, 44],
  ];
  for (const p of w.players) [p.x, p.y] = (p.s ? away : home)[p.i];
  w.owner = w.players[10];
  w.owner.vy = 3;
  w.ball.x = w.owner.x;
  w.ball.y = w.owner.y + 0.48;
  return w;
}

// Central breakaway. No scripted action or result.
export function finishStart(w, x = 36, y = 89, keeperDepth = 3) {
  const home = [
    [34, 9],
    [12, 44],
    [25, 41],
    [42, 42],
    [58, 45],
    [34, 55],
    [21, 63],
    [42, 67],
    [9, 71],
    [x, y],
    [57, 71],
  ];
  const away = [
    [34, 105 - keeperDepth],
    [57, 79],
    [39, 76],
    [28, 77],
    [13, 78],
    [34, 60],
    [45, 61],
    [19, 59],
    [53, 44],
    [31, 42],
    [14, 43],
  ];
  for (const p of w.players) {
    [p.x, p.y] = (p.s ? away : home)[p.i];
    p.goal = { ...p.goal, x: p.x, y: p.y };
  }
  w.owner = w.players[9];
  w.owner.vy = 3;
  Object.assign(w.ball, { x, y: y + 0.48 });
  return w;
}

// Same shot and keeper. Only the covering defender's starting width changes.
export function reboundStart(w, wide = false) {
  finishStart(w, 34);
  w.owner.a.fin = 85;
  w.players[11].a.ref = 95;
  Object.assign(w.players[8], { x: 24, y: 88, vy: 4 });
  Object.assign(w.players[14], { x: wide ? 23 : 26, y: 91, vy: 3 });
  return w;
}

// Controlled delivery. Everything from the kick onwards is simulated.
export function aerialStart(w, markerX = 36) {
  finishStart(w, 34, 94);
  Object.assign(w.players[10], { x: 61, y: 89, face: Math.PI });
  Object.assign(w.players[9], { vy: 0 });
  Object.assign(w.players[14], { x: markerX, y: 95, face: 0 });
  Object.assign(w.players[13], { x: 28, y: 97 });
  w.owner = w.players[10];
  Object.assign(w.ball, { x: 60.5, y: 89 });
  w.action = {
    kind: 'pass',
    cross: true,
    to: 9,
    x: 34,
    y: 94,
    runLead: 0,
    speed: 18,
    skill: w.owner.a.cro,
    pressure: 0,
    at: 1,
  };
  return w;
}

// A closing defender reaches the carrier near the edge of the box.
export function foulStart(w, inside = false) {
  const y = inside ? 89.5 : 85.5;
  finishStart(w, 34, y);
  const q = w.players[14];
  Object.assign(q, { x: 37, y: y + 3.25, vx: -6.9, vy: 0, face: Math.PI });
  q.a.tac = 48;
  w.owner.a.dri = 90;
  w.owner.vy = 1.8;
  w.ball.y = y + 0.2;
  w.next = 90;
  w.tactics[1] = { ...w.tactics[1], tackling: 'hard' };
  return w;
}

// Same ball travelling over the goal line, only the last touch differs.
export function restartStart(w, attackLast = false) {
  finishStart(w, 34, 94);
  Object.assign(w.players[10], { x: 60, y: 95 });
  Object.assign(w.players[12], { x: 57, y: 94 });
  Object.assign(w.players[8], { x: 26, y: 88 });
  Object.assign(w.players[7], { x: 38, y: 88 });
  Object.assign(w.players[13], { x: 37, y: 95 });
  Object.assign(w.players[14], { x: 31, y: 94 });
  w.owner = null;
  w.previous = w.players[10];
  w.lastTouch = w.players[attackLast ? 10 : 12];
  Object.assign(w.ball, { x: 59, y: 96, z: 0.7, vx: 5, vy: 16, vz: 2 });
  return w;
}

// The winger chooses the action. Only the delivery rating differs across panels.
export function wingTrial(w, seed, rating) {
  aerialStart(w, 34 + (seed % 10));
  w.action = null;
  w.next = 1;
  w.owner.y = w.ball.y = 83 + (seed % 12);
  w.owner.a.cro = rating;
  return w;
}
