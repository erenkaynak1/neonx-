import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, comboStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { applyRuns, combination } from './combinations.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

const [home, away] = fixture();
const game = (plan = 'tikitaka') =>
  start({ home, away, seed: 1, tacticHome: planTaktik(plan), tacticAway: planTaktik('dengeli') });
function advance(w, tick) {
  while (!w.ended && w.tick < tick) step(w);
  return w;
}

test('one marker changes the actual second reception, without changing the first pass', () => {
  const open = comboStart(game(), false),
    closed = comboStart(game(), true);
  assert.deepEqual(
    open.players
      .filter((p, i) => p.x !== closed.players[i].x || p.y !== closed.players[i].y)
      .map((p) => p.id),
    [17],
  );
  for (const w of [open, closed]) {
    advance(w, 270);
    assert.deepEqual(
      w.events.slice(0, 2).map((e) => [e.kind, e.player]),
      [
        ['pass', 6],
        ['receive', 7],
      ],
    );
    assert.equal(w.events[3].kind, 'receive');
  }
  assert.equal(open.events[2].pattern, 'oneTwo');
  assert.equal(open.events[3].player, 6);
  assert.equal(closed.events[3].player, 8);
  assert.notEqual(closed.events[2].pattern, 'oneTwo');
  advance(closed, 330);
  assert.equal(closed.events[4].pattern, 'thirdMan');
  assert.equal(closed.events[5].kind, 'receive');
  assert.equal(closed.events[5].player, 9);
});

test('a static return, stale view or closing lane earns no combination bonus in either direction', () => {
  for (const s of [0, 1]) {
    const sign = s ? -1 : 1;
    const w = {
      tick: 60,
      link: { pivot: 1, start: 10, runs: [{ id: 2, job: 'oneTwo', origin: { y: 50 } }] },
    };
    const p = { id: 1, s, y: 50 },
      q = { id: 2, job: 'oneTwo', y: 50 + sign * 3, vy: sign * 4, age: 0.1 };
    const space = { window: 0.25, gap: 0.2, risk: 0 };
    assert.equal(combination(w, p, q, space), 'oneTwo');
    for (const change of [{ age: 0.6 }, { vy: 0 }, { y: 50 }, { job: 'support' }])
      assert.equal(combination(w, p, { ...q, ...change }, space), undefined);
    for (const change of [{ window: -0.1 }, { risk: 0.6 }, { gap: -0.1 }])
      assert.equal(combination(w, p, q, { ...space, ...change }), undefined);
  }
});

test('late runner waits, respects line and cannot displace defensive balance', () => {
  const w = comboStart(game(), false);
  w.link = { start: 0, runs: [{ id: 8, point: { x: 16, y: 81 }, job: 'thirdMan' }] };
  const goals = w.teams[0].map(() => ({ job: 'support' }));
  applyRuns(w, 0, goals, 74);
  assert.equal(goals[8].job, 'support');
  w.tick = 12;
  applyRuns(w, 0, goals, 74);
  assert.equal(goals[8].job, 'thirdMan');
  assert.equal(goals[8].y, 74);
  goals[8] = { job: 'balance' };
  applyRuns(w, 0, goals, 74);
  assert.equal(goals[8].job, 'balance');
});
test('a short link ends on expiry or a successful tackle', () => {
  for (const tackle of [false, true]) {
    const w = advance(comboStart(game(), false), 86);
    assert.equal(w.link.pivot, 7);
    if (tackle) {
      Object.assign(w.players[16], { x: w.ball.x, y: w.ball.y });
      w.players[16].a.tac = 100;
      w.owner.a.dri = 1;
    } else w.link.until = w.tick;
    step(w);
    if (tackle) assert.equal(w.events.at(-1).kind, 'tackle');
    assert.equal(w.link, null);
  }
});
test('a pressured carrier can recycle through a visible lower-risk outlet', () => {
  const w = advance(game('dengeli'), 670);
  const e = w.events.find((e) => e.pattern === 'reset');
  assert.ok(e.pressure > 0.32 && e.gap > 0 && e.space.window > 0.15 && e.seenAgo < 0.55);
  assert.equal(e.to, 5);
});
