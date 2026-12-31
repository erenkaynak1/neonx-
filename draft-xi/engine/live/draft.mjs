import { start } from './play.mjs';
import { restartAt } from './restarts.mjs';
import { installCoordination } from './chemistry.mjs';

export const duration = 180;
export function draftWorld(options) {
  const w = start({ ...options, continuous: true });
  installCoordination(w, [options.home, options.away]);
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
