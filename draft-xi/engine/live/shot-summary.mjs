// Read the shot CSV from one or more complete shot-audit runs.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const rows = {};
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const [seed, home, away, distance, , , , result] = line.split(',');
  assert.ok(+seed > 0 && home && away && +distance >= 0 && result, line);
  const band = +distance < 12 ? '<12' : +distance < 16 ? '12–16' : +distance < 20 ? '16–20' : '20+';
  for (const key of [band, 'total']) {
    const row = rows[key] ??= { shots: 0, goal: 0, keeper: 0, parry: 0, deflect: 0, out: 0, frame: 0, other: 0 };
    row.shots++;
    const event = ['post', 'bar'].includes(result) ? 'frame' : result;
    row[['goal','keeper','parry','deflect','out','frame'].includes(event) ? event : 'other']++;
  }
}
console.table(rows);
