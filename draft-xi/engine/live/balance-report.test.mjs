import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLANLAR } from '../../ui/ortak.mjs';
import { duration } from './draft.mjs';
import { HZ } from './physics.mjs';

const plans = PLANLAR.map(([id]) => id);
const report = fileURLToPath(new URL('./balance-report.mjs', import.meta.url));
function run(lines) {
  return spawnSync(process.execPath, [report, '7', '7'], {
    input: lines.join('\n'), encoding: 'utf8',
  });
}
// Each plan beats its successor, loses to its predecessor and draws otherwise.
// Same-plan games deliberately have a large score to make leakage visible.
const lines = plans.flatMap((a, i) => plans.map((b, j) => {
  const home = i === j ? 5 : Number((i + 1) % plans.length === j);
  const away = Number((j + 1) % plans.length === i);
  return [7, a, b, home, away, 0, duration * HZ].join(',');
}));

test('opposite matchup edges remain visible even if every plan has the same totals', () => {
  const result = run(lines);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /goals: 42/);
  assert.match(result.stdout, /dengeli \| — \| 2\/0\/0 \| 0\/2\/0 \| 0\/2\/0 \| 0\/2\/0 \| 0\/0\/2/);
  const row = result.stdout.split('\n').find((line) => line.includes('│ dengeli'));
  assert.deepEqual(row.match(/\d+/g).map(Number), [2, 6, 2, 2, 2, 1, 1]);
});

test('missing or repeated matchups invalidate the comparison', () => {
  assert.notEqual(run(lines.slice(1)).status, 0);
  assert.notEqual(run([...lines.slice(1), lines[1]]).status, 0);
});
