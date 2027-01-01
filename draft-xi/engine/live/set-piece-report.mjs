import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { whistle } from './referee.mjs';
const [home, away] = fixture();
const rows = [];
for (const penalty of [false, true]) for (const skill of [60, 90]) {
  const row = { penalty, skill, attempts: 0, goals: 0, saved: 0, blocked: 0, other: 0 };
  for (const s of [0, 1]) for (let seed = 1; seed <= 48; seed++) {
    const w = start({ home, away, seed });
    const p = w.owner = w.teams[s][9], q = w.teams[1-s][5];
    w.side = s;
    const d = penalty ? 11 : 19 + seed % 9;
    const spot = { x: penalty ? 34 : 34 + (seed % 3 - 1) * 7, y: s ? d : 105-d };
    Object.assign(p, spot);
    Object.assign(w.ball, spot);
    whistle(w, p, q, { card: 'yellow' });
    const r = w.restart;
    r.taker.a[penalty ? 'fin' : 'lon'] = skill;
    while (w.restart && w.tick < 900) step(w);
    assert.equal(w.events.at(-1).style, penalty ? 'penalty' : 'freeKick');
    const end = w.tick + 150;
    while (!w.ended && w.events.at(-1).kind === 'shot' && w.tick < end) step(w);
    const e = w.events.at(-1);
    row.attempts++;
    if (e.kind === 'goal') row.goals++;
    else if (['parry','keeper'].includes(e.kind)) row.saved++;
    else if (r.wall.some(a => a.id === e.player)) row.blocked++;
    else row.other++;
  }
  rows.push(row);
}
console.table(rows);
