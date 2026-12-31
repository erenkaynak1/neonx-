import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const totals = {};
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  for (const [key, row] of Object.entries(JSON.parse(line))) {
    const sum = totals[key] ??= { attempts: 0, received: 0, out: 0, late: 0 };
    for (const field of Object.keys(sum)) {
      assert.ok(Number.isSafeInteger(row[field]) && row[field] >= 0);
      sum[field] += row[field];
    }
    assert.ok(row.received + row.out <= row.attempts && row.late <= row.attempts);
  }
}
for (const row of Object.values(totals))
  row.completionPct = +(100 * row.received / row.attempts).toFixed(2);
console.table(totals);
