// Run replayCheck() in both the browser and Node and compare the serialized arrays.
import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';

export function replayCheck(count = 8) {
  const [home, away] = fixture(),
    results = [];
  for (const [plan] of PLANLAR)
    for (let seed = 1; seed <= count; seed++) {
      const w = start({ home, away, tacticHome: planTaktik(plan), seed });
      const frames = [];
      for (let n = 0; n < 1800 && !w.ended; n++) {
        step(w);
        if (w.tick % 10 === 0 || w.ended) {
          const entities = [...w.players, w.ball];
          frames.push([
            w.tick,
            w.owner?.id ?? -1,
            Math.round(w.ball.z * 100),
            ...entities.flatMap((p) => [Math.round(p.x * 100), Math.round(p.y * 100)]),
          ]);
        }
      }
      results.push({ plan, seed, frames, events: w.events.map((e) => [e.tick, e.kind, e.player, e.to]) });
    }
  return results;
}
