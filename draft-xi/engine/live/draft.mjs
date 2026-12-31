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
  // Only the opening frame starts set. After goals everyone must run back.
  Object.assign(w.ball, w.restart.spot);
  for (const p of w.active) {
    p.x = p.goal.x;
    p.y = p.goal.y;
    if (p !== w.restart.taker) p.face = Math.atan2(w.ball.y - p.y, w.ball.x - p.x);
  }
  w.lastTouch = w.restart.taker;
  return w;
}
