import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { play } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const plans = PLANLAR.map(([id]) => id);
const seconds = duration;
for (let seed = 1 + Number(process.argv[2] || 0); seed <= 60; seed += Number(process.argv[3] || 1)) {
  for (const a of plans)
    for (const b of plans) {
      const w = play(
        draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) }),
        seconds,
      );
      assert.ok(w.tick === seconds * HZ || w.ended);
      assert.ok(w.players.every((p) => Number.isFinite(p.x + p.y)));
      assert.equal(w.events.filter((e) => e.kind === 'goal').length, w.score[0] + w.score[1]);
      console.log(
        [seed, a, b, ...w.score, w.events.filter((e) => e.kind === 'shot').length, w.tick].join(','),
      );
    }
}
