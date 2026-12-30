import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANLAR } from '../../ui/ortak.mjs';
import { duration } from './draft.mjs';
import { HZ } from './physics.mjs';
const matrix = Object.fromEntries(
  PLANLAR.map(([a]) => [a, Object.fromEntries(PLANLAR.map(([b]) => [b, [0, 0, 0]]))]),
);
const records = new Set(),
  table = new Map(PLANLAR.map(([id]) => [id, [0, 0, 0, 0, 0]]));
let goals = 0,
  shots = 0,
  zero = 0;
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const [seed, a, b, x, y, z, ticks] = line.split(',');
  const key = [seed, a, b].join('/');
  assert.ok(
    !records.has(key) &&
      Number(seed) >= 1 &&
      Number(seed) <= 60 &&
      Number.isInteger(+seed) &&
      +ticks === duration * HZ,
    key,
  );
  assert.ok(
    [x, y, z].every((v) => /^\d+$/.test(v)),
    key,
  );
  records.add(key);
  if (a !== b) {
    matrix[a][b][+x > +y ? 0 : +x === +y ? 1 : 2]++;
    matrix[b][a][+y > +x ? 0 : +x === +y ? 1 : 2]++;
  }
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
console.table(
  Object.fromEntries(
    Array.from(table, ([id, [wins, draws, losses, scored, conceded]]) => [
      id,
      { wins, draws, losses, scored, conceded },
    ]),
  ),
);
console.log('W/D/L');
for (const [id, row] of Object.entries(matrix))
  console.log(
    [id, ...Object.entries(row).map(([other, record]) => (id === other ? '—' : record.join('/')))].join(
      ' | ',
    ),
  );
