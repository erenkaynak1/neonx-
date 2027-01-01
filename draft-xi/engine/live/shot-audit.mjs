// One complete tactic matrix per seed. Separate the first outcome from later rebounds.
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
  const shots = [];
  while (!w.ended && w.tick < duration * HZ) {
    const i = w.events.length;
    step(w);
    for (let j = i; j < w.events.length; j++) {
      const e = w.events[j];
      if (e.kind !== 'shot') continue;
      const p = w.players[e.player];
      const distance = Math.hypot(w.ball.x - 34, w.ball.y - (p.s ? 0 : 105));
      shots.push({ j, distance });
    }
  }
  for (const {j, distance} of shots) {
    const e = w.events[j];
    console.error([seed,a,b,distance.toFixed(2),e.style,e.skill,e.pressure,w.events[j+1]?.kind ?? 'end'].join(','));
  }
  assert.equal(w.score[0]+w.score[1], w.events.filter(e => e.kind === 'goal').length);
  console.log([seed,a,b,...w.score,shots.length,w.tick].join(','));
}
