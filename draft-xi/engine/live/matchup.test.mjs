import test from 'node:test';
import assert from 'node:assert/strict';
import { outlet, escapeValue, releaseWindow, kickTiming, closingCost } from './matchup.mjs';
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

const safe = { window: 0.75, gap: 0.4, risk: 0 };
const receiver = { age: 0.1 };
test('a safe pass beyond two closing markers needs a fresh read and accurate service', () => {
  for (const s of [0, 1]) {
    const y = (d) => s ? 105 - d : d;
    const p = { x: 34, y: y(35), s, a: { vis: 88 } };
    const first = { x: 28, y: y(36), vx: 4, vy: 0, age: 0 };
    const second = { x: 41, y: y(40), vx: 0, vy: 0, age: 0 };
    const rivals = [first, second];
    const rate = (seen, space = safe, skill = 90, q = receiver) =>
      escapeValue(p, q, { x: 39, y: y(60) }, seen, space, skill);
    assert.ok(rate(rivals) > rate(rivals, safe, 55));
    assert.equal(rate([first]), 0);
    assert.equal(rate([{ ...first, vx: -4 }, second]), 0);
    assert.equal(rate([first, { ...second, age: 1 }]), 0);
    assert.equal(rate(rivals, safe, 90, { age: 1 }), 0);
    assert.equal(rate(rivals, { ...safe, window: -0.2 }), 0);
    assert.equal(rate(rivals, { ...safe, window: 0.45 }), 0);
    assert.ok(rate(rivals, { ...safe, window: 0.45 }, 90, { ...receiver, running: true }) > 0);
    assert.equal(rate(rivals, { ...safe, risk: 1 }), 0);
  }
});

test('a central block invites a switch only when the outside player has room', () => {
  const p = { x: 33, y: 70, s: 0, a: { vis: 88 } };
  const rivals = [25, 34, 42].map((x) => ({ x, y: x === 34 ? 77 : 82, vx: 0, vy: 0, age: 0 }));
  const rate = (x, seen, space = safe) => escapeValue(p, receiver, { x, y: 72 }, seen, space, 85);
  assert.ok(rate(9, rivals) > rate(34, rivals));
  assert.equal(rate(9, rivals.slice(1)), 0);
  assert.equal(rate(9, rivals.map((r) => ({ ...r, y: 82 }))), 0);
  assert.equal(rate(9, rivals, { ...safe, gap: -0.2 }), 0);
});

test('a fresh onside run can shorten preparation but an unsafe pass cannot', () => {
  for (const s of [0, 1]) {
    const p = { s, a: { vis: 85, ft: 85 } };
    const q = { y: s ? 41 : 64, vy: s ? -6 : 6, age: 0, running: true };
    const read = (runner = q, line = 65, space = safe, pass = 90) =>
      releaseWindow(p, runner, line, space, pass);
    assert.ok(read() > read(q, 65, safe, 55));
    assert.ok(read() > read(q, 67));
    assert.equal(read(q, 63), 0);
    assert.equal(read(q, 85), 0);
    assert.equal(read({ ...q, age: 0.5 }), 0);
    assert.equal(read({ ...q, vy: -q.vy }), 0);
    assert.equal(read(q, 65, { ...safe, risk: 0.3 }), 0);
    assert.equal(read(q, 65, { ...safe, gap: -0.2 }), 0);
  }
});

test('a narrow pass can close during the turn, while a quick release preserves it', () => {
  const p = { x: 34, y: 32, s: 0, face: Math.PI / 2, a: { vis: 92, ft: 95 } };
  const pass = { kind: 'pass', x: 34, y: 47, seenAgo: 0, pressure: 0.8, skill: 92 };
  const turn = { ...pass, y: 17 };
  const space = { gap: 0.4, window: 0.18 };
  assert.equal(closingCost(p, pass, space), 0);
  assert.ok(closingCost(p, turn, space) > 0);
  assert.equal(closingCost(p, turn, safe), 0);
  assert.equal(closingCost(p, { ...turn, cross: true }, space), 0);
  assert.equal(closingCost(p, { ...turn, pressure: 0 }, space), 0);
  assert.ok(kickTiming(p, pass).ticks < kickTiming(p, turn).ticks);
  assert.ok(kickTiming(p, pass).ticks < kickTiming(p, { ...pass, skill: 55 }).ticks);
  assert.ok(closingCost(p, turn, { gap: -0.1, window: 0.18 }) >= closingCost(p, turn, space));
});

test('a lone presser exposes a forward run only when the next lane is clear', () => {
  for (const s of [0, 1]) {
    const dir = s ? -1 : 1;
    const y = (d) => s ? 105 - d : d;
    const p = { x: 34, y: y(35), s, a: { vis: 88 } };
    const marker = { x: 34, y: y(40), vx: 0, vy: -4 * dir, age: 0 };
    const cover = { x: 45, y: y(61), vx: 0, vy: 0, age: 0 };
    const rate = (speed, rivals = [marker], service = 90, age = 0, space = safe) =>
      escapeValue(p, { running: true, vy: speed * dir, age }, { x: 45, y: y(55) }, rivals, space, service);
    assert.ok(rate(6) > rate(3));
    assert.ok(rate(6) > rate(6, [marker], 55));
    assert.equal(rate(6, [marker, cover]), 0);
    assert.equal(rate(6, [{ ...marker, vy: 0 }]), 0);
    assert.equal(rate(-6), 0);
    assert.equal(rate(6, [marker], 90, 0.5), 0);
    assert.equal(rate(6, [marker], 90, 0, { ...safe, gap: -0.1 }), 0);
  }
});
