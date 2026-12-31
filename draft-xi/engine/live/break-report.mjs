// Observe completed passes and the next eight seconds without modifying play.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { HZ } from './physics.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import assert from 'node:assert/strict';

const [home, away] = fixture();
const count = Number(process.argv[2] ?? 6);
assert.ok(Number.isSafeInteger(count) && count > 0);
for (const opponent of ['pres', 'dengeli']) {
  const stats = { opponent, passes: 0, received: 0, breaks: 0, shots: 0 };
  for (let seed = 1; seed <= count; seed++) for (const s of [0, 1]) {
    const plans = [opponent, opponent];
    plans[s] = 'kontra';
    const w = draftWorld({ home, away, seed, tacticHome: planTaktik(plans[0]), tacticAway: planTaktik(plans[1]) });
    const dir = s ? -1 : 1;
    let pending = null, until = -1, index = 0;
    while (!w.ended && w.tick < duration * HZ) {
      step(w);
      while (index < w.events.length) {
        const e = w.events[index++];
        const p = w.players[e.player];
        if (pending && e.kind === 'receive' && pending.to === e.player && p?.s === s) {
          stats.received++;
          const beaten = pending.ahead.filter((q) => (p.y - q.y) * dir > 1 && w.teams[1 - s].includes(q));
          if (beaten.length >= 3 && (p.y - pending.y) * dir >= 8) {
            stats.breaks++;
            until = e.tick + 8 * HZ;
          }
        }
        pending = null;
        if (p?.s === s && e.kind === 'pass' && !e.restart && (p.y - 52.5) * dir <= 0) {
          stats.passes++;
          pending = { to: e.to, y: p.y, ahead: w.teams[1 - s].filter((q) => !q.gk && (q.y - p.y) * dir > 1) };
        }
        if (e.restart || e.kind === 'kickoff' || e.kind === 'goal' || (w.owner && w.owner.s !== s)) until = -1;
        if (p?.s === s && e.tick <= until && ['shot', 'header'].includes(e.kind)) {
          stats.shots++;
          until = -1;
        }
      }
      if (w.owner && w.owner.s !== s) until = -1;
    }
    assert.equal(w.tick, duration * HZ);
  }
  console.log({ ...stats, games: count * 2 });
}
