// Paired decisions from the same observed defender movement.
import { fixture, duelStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { takeOn, beginDuel } from './duel.mjs';
import { scan, known } from './perception.mjs';
const [home, away] = fixture();
const rows = {};
for (const dri of [60, 90]) for (const side of [-1, 1]) for (let seed = 1; seed <= 60; seed++) {
  for (const mode of ['fake', 'read']) {
    const w = duelStart(start({ home, away, seed }));
    const p = w.owner, q = w.players[12];
    p.a.dri = dri;
    Object.assign(q, { x: p.x + side * (seed % 4) * 0.2, y: p.y + 1.8 + (seed % 10) / 4, vx: -side * (1.6 + seed % 5 * 0.4), vy: -(seed % 7) });
    scan(w, p);
    const a = takeOn(w, p, known(w, p, 1), {});
    if (!a?.quick) continue;
    if (mode === 'fake') a.quick = false;
    beginDuel(w, p, a);
    while (w.duel && !w.restart && !w.ended && w.tick < 100) step(w);
    const row = rows[[dri, mode]] ??= { attempts: 0, beat: 0, contained: 0, duelLost: 0, other: 0 };
    row.attempts++;
    row[w.events.find((e) => e.past !== undefined)?.kind ?? 'other']++;
  }
}
console.table(rows);
