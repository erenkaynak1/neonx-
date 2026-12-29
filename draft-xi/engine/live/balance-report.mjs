import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANLAR } from '../../ui/ortak.mjs';
const records = new Set(),
  table = new Map(PLANLAR.map(([id]) => [id, [0, 0, 0, 0, 0]]));
let goals = 0,
  shots = 0,
  zero = 0;
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const [seed, a, b, x, y, z, ticks] = line.split(',');
  const key = [seed, a, b].join('/');
  assert.ok(!records.has(key) && Number(seed) >= 1 && Number(seed) <= 60 && +ticks === 10800, key);
  records.add(key);
  goals += +x + +y;
  zero += Number(+x + +y === 0);
  shots += +z;
  for (const [id, f, c] of [
    [a, +x, +y],
    [b, +y, +x],
  ]) {
    const row = table.get(id);
    row[f > c ? 0 : f === c ? 1 : 2]++;
    row[3] += f;
    row[4] += c;
  }
}
assert.equal(records.size, 2160);
console.log({ matches: records.size, goals, shotsExcludingHeaders: shots, zero });
console.table(Object.fromEntries(table));
