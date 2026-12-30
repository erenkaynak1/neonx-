import { start } from './play.mjs';
import { restartAt } from './restarts.mjs';
import { kimya, KIMYA_BINDE } from '../../ui/ortak.mjs';

export const duration = 180;
export function draftWorld(options) {
  const w = start({ ...options, continuous: true });
  for (const [s, squad] of [options.home, options.away].entries()) {
    const links = kimya(squad.formation, squad.players);
    for (const p of w.teams[s]) {
      const factor = 1000 + links[p.slot] * KIMYA_BINDE;
      for (const k of Object.keys(p.a)) p.a[k] = Math.round((p.a[k] * factor) / 100) / 10;
    }
  }
  restartAt(w, { kind: 'goal', side: 1 }, 1);
  return w;
}
