// Count controlled entries, not crosses passing through the area.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const seed = Number(process.argv[2] ?? 7);
assert.ok(Number.isSafeInteger(seed) && seed > 0);
for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
  const w = draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) });
  let inside, clear = false, entries = 0, isolated = 0, through = 0, met = 0, shots = 0;
  while (!w.ended && w.tick < duration * HZ) {
    const i = w.events.length;
    step(w);
    const p = w.owner;
    const depth = q => p.s ? q.y : 105 - q.y;
    if (w.restart || (p && (depth(p) > 16.5 || Math.abs(p.x - 34) > 20.16 || inside !== p.s))) {
      inside = undefined;
      clear = false;
    }
    if (p && !w.restart && depth(p) <= 16.5 && Math.abs(p.x - 34) <= 20.16) {
      if (inside === undefined) entries++;
      inside = p.s;
      const rivals = w.teams[1 - p.s];
      if (!clear && Math.abs(p.x - 34) < 12 && rivals.some(q => q.gk && depth(q) < depth(p)) &&
          !rivals.some(q => !q.gk && depth(q) <= depth(p) + 1 && Math.abs(q.x - p.x) < 5)) {
        isolated++;
        clear = true;
      }
    }
    for (let j = i; j < w.events.length; j++) {
      const e = w.events[j], prev = w.events[j-1];
      if (e.kind === 'shot') shots++;
      if (e.kind === 'pass' && e.through) through++;
      if (e.kind === 'receive' && prev?.kind === 'pass' && prev.through && prev.to === e.player) met++;
    }
  }
  console.log([seed,a,b,...w.score,shots,w.tick].join(','));
  console.error([seed,a,b,entries,isolated,through,met].join(','));
}
