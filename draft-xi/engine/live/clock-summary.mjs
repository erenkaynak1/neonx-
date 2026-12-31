import { readFileSync } from 'node:fs';
import { duration } from './draft.mjs';
import { PLANLAR } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
import assert from 'node:assert/strict';
const groups = readFileSync(0, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
const totals = {};
for (const group of groups) {
  assert.equal(Object.values(group).reduce((s, r) => s + r.ticks, 0), PLANLAR.length ** 2 * duration * HZ);
  for (const [key, row] of Object.entries(group)) {
    const t = totals[key] ??= { ticks: 0, starts: 0, max: 0 };
    t.ticks += row.ticks;
    t.starts += row.starts;
    t.max = Math.max(t.max, row.max);
  }
}
const games = groups.length * PLANLAR.length ** 2;
let stopped = 0;
for (const [key, row] of Object.entries(totals)) {
  if (row.starts) stopped += row.ticks;
  console.log(key, (row.ticks / HZ / games).toFixed(2), row.starts, (row.max / HZ).toFixed(2));
}
console.log({ games, stoppedSecondsPerMatch: stopped / HZ / games });
