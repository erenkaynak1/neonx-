// Stable test squads from the same attributes and slots used in Draft XI.
import { HAVUZ } from '../../data/havuz-neon.mjs';
import { FORMATIONS } from '../formations.mjs';
export function fixture() {
  const used = new Set();
  return ['Lime', 'Mavi'].map((name) => {
    const formation = '4-3-3',
      players = {};
    for (const [slot, , role] of FORMATIONS[formation]) {
      const p = HAVUZ.find((p) => !used.has(p.id) && p.positions.includes(role));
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
