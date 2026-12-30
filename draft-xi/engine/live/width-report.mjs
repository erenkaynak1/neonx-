// One row per wing side, including both sides when both teams play wide.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';

const [home, away] = fixture();
const shard = Number(process.argv[2] ?? 0);
const workers = process.argv[2] == null ? 1 : 8;
assert.ok(Number.isInteger(shard) && shard >= 0 && shard < workers);
for (let seed = 1 + shard; seed <= 16; seed += workers) {
  for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
    if (a !== 'kanat' && b !== 'kanat') continue;
    const w = draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) });
    const samples = [0, 0], wide = [0, 0], narrow = [0, 0];
    while (w.tick < duration * HZ && !w.ended) {
      step(w);
      if (w.tick % 12 || !w.owner || w.restart) continue;
      const s = w.owner.s;
      const d = s ? 105 - w.ball.y : w.ball.y;
      if (d < 34 || d > 76) continue;
      samples[s]++;
      const wings = w.teams[s].filter((p) => p.base.y > 74 && Math.abs(p.base.x - 34) > 17);
      if (wings.some((p) => p !== w.owner && Math.abs(p.x - 34) > 17)) wide[s]++;
      if (wings.some((p) => p.goal.job === 'run' && Math.abs(p.goal.x - 34) < 17)) narrow[s]++;
    }
    assert.equal(w.tick, duration * HZ);
    for (const s of [0, 1]) {
      if ([a, b][s] !== 'kanat') continue;
      const events = w.events.filter((e) => w.players[e.player]?.s === s);
      const crosses = events.filter((e) => e.cross && !e.restart).length;
      const shots = events.filter((e) => e.kind === 'shot' || e.kind === 'header').length;
      console.log([seed, a, b, s, ...w.score, samples[s], wide[s], narrow[s], crosses, shots].join(','));
    }
  }
}
