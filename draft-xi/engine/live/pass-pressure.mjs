// Identical fixtures and sides. Only the outfield passing attributes change.
import { fixture } from './squads.mjs';
import { draftWorld, duration } from './draft.mjs';
import { HZ } from './physics.mjs';
import { play } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import assert from 'node:assert/strict';
const [home, away] = fixture();
const first = Number(process.argv[2] ?? 1), last = Number(process.argv[3] ?? 24);
assert.ok(Number.isSafeInteger(first) && Number.isSafeInteger(last) && first > 0 && last >= first);
const totals = {};
for (let seed = first; seed <= last; seed++) for (const s of [0, 1]) for (const rating of [65, 90]) {
  const plans = [planTaktik('pres'), planTaktik('pres')];
  plans[s] = planTaktik('kontra');
  const w = draftWorld({ home, away, seed, tacticHome: plans[0], tacticAway: plans[1] });
  for (const p of w.teams[s]) if (!p.gk) p.a.sp = p.a.lp = rating;
  play(w, duration);
  assert.equal(w.tick, duration * HZ);
  let attempts = 0, received = 0, heavy = 0, shots = 0, error = 0;
  for (const [i, e] of w.events.entries()) {
    if (w.players[e.player]?.s !== s) continue;
    if (e.kind === 'shot' || e.kind === 'header') shots++;
    if (e.kind !== 'pass' || e.restart || e.cross || !(e.pressure > 0.25)) continue;
    attempts++;
    error += Math.abs(e.error);
    const next = w.events[i + 1];
    if (next?.player !== e.to) continue;
    if (next.kind === 'receive') received++;
    if (next.kind === 'heavy') heavy++;
  }
  const row = totals[rating] ??= { games: 0, attempts: 0, received: 0, heavy: 0, error: 0, shots: 0, gf: 0, ga: 0 };
  row.games++;
  row.attempts += attempts;
  row.received += received;
  row.heavy += heavy;
  row.error += error;
  row.shots += shots;
  row.gf += w.score[s];
  row.ga += w.score[1 - s];
}
for (const row of Object.values(totals)) {
  row.receivedPct = row.attempts ? 100 * row.received / row.attempts : null;
  row.meanErrorDeg = row.attempts ? 180 * row.error / (Math.PI * row.attempts) : null;
  delete row.error;
}
console.table(totals);
