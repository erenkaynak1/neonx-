import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const totals = {}, seen = new Set(), seeds = new Set();
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const row = JSON.parse(line);
  const { seed, side, press, half } = row;
  assert.ok(['normal','high'].includes(press) && [0,1].includes(half) && [0,1].includes(side));
  const key = [seed,side,press,half].join('/');
  assert.ok(!seen.has(key) && row.n > 0);
  seen.add(key);
  seeds.add(seed);
  const t = totals[press + ' ' + (half+1)] ??= { games:0, speed:0, accel:0, counters:0, shots:0 };
  t.games++;
  t.speed += row.speed / row.n;
  t.accel += row.accel / row.n;
  t.shots += row.shots;
  t.counters += row.counters;
}
assert.equal(seen.size, seeds.size * 8);
for (const t of Object.values(totals)) {
  for (const field of ['speed','accel']) t[field] = +(100 * t[field] / t.games).toFixed(2);
}
console.table(totals);
