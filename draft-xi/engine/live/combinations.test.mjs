import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, comboStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { applyRuns, combination } from './combinations.mjs';
import { planTaktik } from '../../ui/ortak.mjs';

const [home, away] = fixture();
const game = (plan = 'tikitaka', seed = 1) =>
  start({ home, away, seed, tacticHome: planTaktik(plan), tacticAway: planTaktik('dengeli') });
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
  assert.equal(closed.events[3].player, 10);
  assert.notEqual(closed.events[2].pattern, 'oneTwo');
  // The newly open flank can recycle instead of forcing a preselected third man.
  advance(closed, 330);
  assert.equal(closed.events[4].kind, 'pass');
  assert.equal(closed.events[4].player, 10);
});

test('a third-man run can still be completed with correctly oriented defenders', () => {
  const w = comboStart(game('tikitaka', 2), true);
  Object.assign(w.players[17], { x: 18, y: 70 });
  advance(w, 450);
  const i = w.events.findIndex(e => e.pattern === 'thirdMan');
  assert.ok(i >= 0);
  assert.equal(w.events[i].to, 9);
  assert.equal(w.events[i+1].kind, 'receive');
  assert.equal(w.events[i+1].player, 9);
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
  // Isolate this choice from changes in the preceding attack.
  const w = game('dengeli');
  w.owner = w.players[7];
  for (const p of w.players) {
    p.x = p.i * 5 + 5;
    p.y = p.s ? 96 : 12;
  }
  Object.assign(w.owner, { x: 34, y: 56, face: 0 });
  Object.assign(w.ball, { x: 34, y: 56.4 });
  Object.assign(w.players[5], { x: 43, y: 49 });
  Object.assign(w.players[16], { x: 35, y: 58 });
  w.next = 1;
  advance(w, 105);
  assert.equal(w.events[1].kind, 'receive');
  assert.equal(w.events[1].player, 5);
  const e = w.events.find((e) => e.pattern === 'reset');
  assert.ok(e.pressure > 0.32 && e.gap > 0 && e.space.window > 0.15 && e.seenAgo < 0.55);
  assert.equal(e.to, 5);
});

test('standard start: the near winger drops as an option without forcing the next pass', () => {
  const match = game('tikitaka', 2);
  advance(match, 146);
  const wing = match.players[10];
  assert.equal(wing.goal.job, 'check');
  assert.ok(wing.goal.y < wing.y);
  assert.notEqual(match.players[8].goal.job, 'check');
  advance(match, 355);
  const passes = match.events.filter((e) => e.kind === 'pass');
  assert.equal(passes[1].to, 6);
  assert.ok(passes[1].length < 16);
  assert.equal(match.events[3].kind, 'receive');
  assert.equal(match.events[3].player, 6);
});

test('a wide delivery can now produce a shot after the inside lane changes', () => {
  const w = advance(game('dengeli', 19), 730);
  assert.ok(w.events.some((e) => e.kind === 'shot' && e.player === 9));
});

test('the same press can leave depth intact, with no extra draw from the kick stream', () => {
  const a = game('tikitaka', 2),
    b = game('tikitaka', 2);
  b.supportRoll = 9999;
  advance(a, 146);
  advance(b, 146);
  assert.equal(a.players[10].goal.job, 'check');
  assert.notEqual(b.players[10].goal.job, 'check');
  assert.equal(a.rng.roll(), b.rng.roll());
});
