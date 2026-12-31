import assert from 'node:assert/strict';
import { fixture, restartStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { HZ } from './physics.mjs';
const [home, away] = fixture();
for (const mar of [60, 90]) {
  const row = { mar, corners: 0, headers: 0, clearances: 0, recovered: 0, defended: 0, goals: 0 };
  for (let seed = 1; seed <= 48; seed++) for (const mirror of [false, true]) {
    const w = restartStart(start({ home, away, seed, continuous: true }));
    for (const p of w.teams[1]) if (!p.gk) p.a.mar = mar;
    if (mirror) for (const p of [...w.players, w.ball]) {
      p.x = 68 - p.x;
      p.vx *= -1;
      if (p !== w.ball) p.face = Math.PI - p.face;
    }
    while (w.tick < 16 * HZ && !w.events.some(e => e.restart === 'corner')) step(w);
    assert.equal(w.events.at(-1)?.restart, 'corner');
    row.corners++;
    const end = w.tick + 6 * HZ;
    const index = w.events.length;
    while (!w.restart && w.tick < end && !w.owner) step(w);
    const first = w.events[index]?.kind;
    if (first === 'header') row.headers++;
    if (first === 'clearance') {
      row.clearances++;
      if (w.owner) row[w.owner.s ? 'defended' : 'recovered']++;
    }
    row.goals += w.score[0];
  }
  console.log(row);
}
