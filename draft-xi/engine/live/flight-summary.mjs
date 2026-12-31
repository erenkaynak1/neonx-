import { readFileSync } from 'node:fs';
import { PLANLAR } from '../../ui/ortak.mjs';
import { HZ } from './physics.mjs';
const groups = readFileSync(0, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line));
const games = groups.length * PLANLAR.length ** 2;
const totals = {};
for (const group of groups) for (const [key, row] of Object.entries(group)) {
  const t = totals[key] ??= { count: 0, ticks: 0, late: 0, max: 0, received: 0 };
  for (const field of ['count', 'ticks', 'late', 'received']) t[field] += row[field];
  t.max = Math.max(t.max, row.max);
}
const seconds = ticks => +(ticks / HZ / games).toFixed(2);
console.table(Object.fromEntries(Object.entries(totals).map(([key,t]) => [key, {
  count: t.count, received: t.received, secondsPerMatch: seconds(t.ticks),
  afterTwoSeconds: seconds(t.late), longest: +(t.max / HZ).toFixed(2),
}])));
console.log({ games, freeSecondsPerMatch: seconds(Object.values(totals).reduce((v,t) => v + t.ticks, 0)) });
