import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { step } from './play.mjs';
import { HZ, top, accel } from './physics.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const first = Number(process.argv[2] ?? 1), last = Number(process.argv[3] ?? 12);
assert.ok(Number.isSafeInteger(first) && first > 0 && Number.isSafeInteger(last) && last >= first);
for (let seed = first; seed <= last; seed++) for (const side of [0, 1]) for (const press of ['normal','high']) {
  const plans = [planTaktik('kontra'), planTaktik('kontra')];
  plans[side] = planTaktik('dengeli');
  if (press === 'high') plans[side].press = 'high';
  const w = draftWorld({ home, away, seed, tacticHome: plans[0], tacticAway: plans[1] });
  const rows = [0,1].map(half => ({seed, side, press, half, n:0, speed:0, accel:0, counters:0, shots:0}));
  while (w.tick < HZ * duration && !w.ended) {
    const row = rows[Number(w.tick >= HZ * duration / 2)];
    const i = w.events.length;
    step(w);
    if (w.tick % HZ === 0) for (const p of w.teams[side]) if (!p.gk) {
      row.n++;
      row.speed += 1 - top(p.a,p.fatigue)/top(p.a);
      row.accel += 1 - accel(p.a,p.fatigue)/accel(p.a);
    }
    for (const e of w.events.slice(i)) {
      if (w.players[e.player]?.s === side || !['shot','header'].includes(e.kind)) continue;
      row.shots++;
      if (!e.restart && !['freeKick','penalty'].includes(e.style) && e.tick - w.turnover <= 5 * HZ) row.counters++;
    }
  }
  assert.equal(w.tick, HZ * duration);
  for (const row of rows) console.log(JSON.stringify(row));
}
