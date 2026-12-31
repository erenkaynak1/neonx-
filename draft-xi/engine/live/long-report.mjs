import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { PLANLAR, planTaktik } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const seed = Number(process.argv[2] ?? 7);
assert.ok(Number.isSafeInteger(seed) && seed > 0);
const data = {};
for (const [a] of PLANLAR) for (const [b] of PLANLAR) {
  const w = draftWorld({ home, away, seed, tacticHome: planTaktik(a), tacticAway: planTaktik(b) });
  let pending = null;
  while (!w.ended && w.tick < duration * HZ) {
    const i = w.events.length;
    step(w);
    for (let j = i; j < w.events.length; j++) {
      const e = w.events[j];
      if (pending) {
        if (e.kind === 'receive') pending.received++;
        if (e.kind === 'out') pending.out++;
        pending = null;
      }
      if (e.kind !== 'pass' || e.restart || e.cross || !e.space) continue;
      const q = w.players[e.to];
      const length = Math.hypot(q.x - w.ball.x, q.y - w.ball.y);
      const key = (length >= 25 ? 'long' : 'short') + (e.through ? 'Through' : 'Normal');
      pending = data[key] ??= { attempts: 0, received: 0, out: 0, late: 0 };
      pending.attempts++;
      if (e.space.ready > e.space.flight + 0.18) pending.late++;
    }
  }
  assert.equal(w.tick, duration * HZ);
  console.log([seed,a,b,...w.score,w.events.filter(e => e.kind === 'shot').length,w.tick].join(','));
}
console.error(JSON.stringify(data));
