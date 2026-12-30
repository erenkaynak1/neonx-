import test from 'node:test';
import assert from 'node:assert/strict';
import { outlet } from './matchup.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

test('Wide outlet disappears when a marker comes across', () => {
  const wide = (x) => outlet(planTaktik('kanat'), [{ x, y: 68 }], 0, 76, 10, 20, false, 6, 68, 0);
  assert.ok(wide(30) > wide(6));
});
test('Pressure favours nearby support, deep defenders remove space behind', () => {
  const relief = (p) => outlet(planTaktik('tikitaka'), [{ x: 30, y: 50 }], p, 70, 2, 9, false, 20, 52, 0);
  assert.ok(relief(1) > relief(0));
  const run = (line, s) =>
    outlet(planTaktik('kontra'), [{ x: 22, y: 60 }], 0, line, 18, 22, true, 34, s ? 28 : 77, s);
  assert.ok(run(67, 0) > run(90, 0));
  assert.equal(run(67, 0), run(67, 1));
});
