import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLANLAR } from '../../ui/ortak.mjs';
import { duration } from './draft.mjs';
import { HZ } from './physics.mjs';
const first = Number(process.argv[2] ?? 1);
const last = Number(process.argv[3] ?? 60);
assert.ok(Number.isSafeInteger(first) && first >= 1 && Number.isSafeInteger(last) && last >= first);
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
  const key = [+seed, a, b].join('/');
  assert.ok(
    !records.has(key) &&
      table.has(a) && table.has(b) && Number(seed) >= first &&
      Number(seed) <= last &&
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
  // Mirror matches count towards scoring rates, never towards a plan's advantage.
  if (a === b) continue;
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
assert.equal(records.size, (last - first + 1) * PLANLAR.length ** 2);
console.log({ matches: records.size, goals, shotsExcludingHeaders: shots, zero });
console.table(
  Object.fromEntries(
    Array.from(table, ([id, [wins, draws, losses, scored, conceded]]) => [
      id,
      {
        wins, draws, losses, scored, conceded,
        aheadOf: Object.values(matrix[id]).filter(([w, , l]) => w > l).length,
        behind: Object.values(matrix[id]).filter(([w, , l]) => w < l).length,
      },
    ]),
  ),
);
console.log('W/D/L | ' + [...table.keys()].join(' | '));
for (const [id, row] of Object.entries(matrix))
  console.log(
    [id, ...Object.entries(row).map(([other, record]) => (id === other ? '—' : record.join('/')))].join(
      ' | ',
    ),
  );
