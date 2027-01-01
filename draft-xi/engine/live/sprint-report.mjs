// Same rolling pass, both ends. Keep the striker onside at release.
import { start, step } from './play.mjs';
import { fixture } from './squads.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const rows = {};
for (const origin of [51, 55, 57]) for (const side of [0, 1]) for (const pace of [60, 95]) for (const cb of [60, 95])
for (const head of [1, 4, 7]) for (const width of [3, 5, 7]) for (const speed of [10, 11, 12, 13]) {
  const w = start({ home, away });
  const dir = side ? -1 : 1, y = (d) => side ? 105 - d : d;
  const runner = w.teams[side][9], marker = w.teams[1-side][3];
  w.side = side;
  w.previous = w.teams[side][6];
  w.owner = null;
  w.groundPassAt = 0;
  w.offside = [];
  w.receiver = runner;
  for (const p of w.players) if (!p.gk) Object.assign(p, { x: 3 + p.i * 5, y: y(p.s === side ? 35 : 46) });
  Object.assign(runner, { x: 31, y: y(63), vy: dir * 5, face: dir * Math.PI / 2 });
  Object.assign(marker, { x: 34 + width, y: y(63 + head), vy: dir * 2, face: Math.PI });
  runner.a.pac = pace;
  marker.a.pac = cb;
  Object.assign(w.ball, { x: 34, y: y(origin), vy: dir * speed });
  while (w.tick < 7 * HZ && !w.events.length) step(w);
  const e = w.events[0];
  const row = rows[[pace, cb, head]] ??= { runs: 0, receive: 0, intercept: 0, missed: 0, other: 0, seconds: 0 };
  row.runs++;
  if (e?.kind === 'receive' && e.player === runner.id) {
    row.receive++;
    row.seconds += e.tick / HZ;
  } else if (e?.kind === 'intercept' && e.player === marker.id) row.intercept++;
  else if (!e) row.missed++; else row.other++;
}
for (const row of Object.values(rows)) {
  assert.equal(row.runs, 72);
  row.seconds = row.receive ? +(row.seconds / row.receive).toFixed(3) : null;
}
console.table(rows);
