import { clamp } from './physics.mjs';

// Only observed defenders count. This changes pass selection, never accuracy or the result.
export function outlet(t, rivals, pressure, line, forward, len, through, x, y, side) {
  if (!rivals.length || forward < -4) return 0;
  let nearest = Infinity;
  for (const r of rivals) nearest = Math.min(nearest, (r.x - x) ** 2 + (r.y - y) ** 2);
  const free = clamp((Math.sqrt(nearest) - 2) / 5, 0, 1);
  const relief = t.passing === 'short' && len < 14 ? pressure * 1.5 : 0;
  const flank =
    t.direction === 'wings' && len < 28 && forward > 0 ? clamp((Math.abs(x - 34) - 17) / 10, 0, 1) : 0;
  const behind =
    t.onWin === 'counter' && through && (side ? 105 - y : y) > line ? 1.8 * clamp((90 - line) / 22, 0, 1) : 0;
  return free * Math.max(relief, flank, behind);
}
