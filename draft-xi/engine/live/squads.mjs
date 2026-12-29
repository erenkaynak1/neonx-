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
