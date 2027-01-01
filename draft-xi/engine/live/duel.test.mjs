import { fixture, duelStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const game = (seed = 1) =>
  duelStart(
    start({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
  );
import test from 'node:test';
import assert from 'node:assert/strict';
import { takeOn, beginDuel, duelGoals, finishDuel } from './duel.mjs';
import { dist } from './physics.mjs';

test('paired 11v11: the same challenge can win the ball or leave the full-back behind', () => {
  for (const skill of [72, 95]) {
    const w = game(),
      wing = w.owner,
      back = w.players[12];
    wing.a.dri = skill;
    let recovered = false;
    while (w.tick < 104 && !w.ended) {
      step(w);
      assert.ok(dist(wing, { x: wing.prevX, y: wing.prevY }) < 0.2);
      if (back.goal.job === 'recover') recovered = true;
    }
    assert.equal(w.events[0].kind, 'takeOn');
    const result = w.events.find((e) => e.past !== undefined);
    assert.equal(result.opponent, back.id);
    assert.equal(w.duel, null);
    if (skill === 72) {
      assert.equal(result.kind, 'duelLost');
      assert.equal(w.events[1].kind, 'tackle');
    } else {
      assert.equal(result.kind, 'beat');
      assert.equal(w.owner, wing);
      assert.ok(recovered && wing.y > back.y + 1 && dist(back, wing) > 1.5);
    }
  }
});
test('the attacker rejects stale or retreating opposition and avoids the extra marker on either flank', () => {
  const w = game(),
    p = w.owner;
  const front = { id: 12, x: 54, y: 72, vx: 0, vy: 0, age: 0 };
  const choose = (...rivals) => takeOn(w, p, rivals, {});
  assert.equal(choose({ ...front, age: 0.5 }), undefined);
  assert.equal(choose({ ...front, vy: 4 }), undefined);
  const left = { ...front, id: 13, x: 51, y: 73 },
    right = { ...front, id: 14, x: 57, y: 73 };
  assert.equal(choose(front, left).side, 1);
  assert.equal(choose(front, right).side, -1);
  assert.equal(choose(front, left, right), undefined);
  assert.equal(choose(front).score + 2, takeOn(w, p, [front], { finishing: 'dribble' }).score);
});
test('a disciplined marker reacts less to the same cue and holds off under a careful instruction', () => {
  const w = game(),
    p = w.owner,
    q = w.players[12];
  beginDuel(w, p, { side: -1, opponent: q.id });
  q.goal.job = 'press';
  q.memory[p.id] = { id: p.id, s: 0, x: p.x, y: p.y, vx: 0, vy: 0, tick: 0, lean: 1 };
  q.a.mar = 40;
  w.tactics[1].tackling = 'hard';
  duelGoals(w);
  const rush = q.goal;
  q.a.mar = 90;
  w.tactics[1].tackling = 'careful';
  duelGoals(w);
  assert.ok(q.goal.x < rush.x && q.goal.y > rush.y);
  w.tick = 20;
  const before = q.goal;
  duelGoals(w);
  assert.equal(q.goal, before);
});
test('possession loss cancels the duel and holding the ball alone does not count as beating the defender', () => {
  for (const lost of [true, false]) {
    const w = game();
    beginDuel(w, w.owner, { side: 1, opponent: 12 });
    if (lost) w.owner = null;
    else w.tick = w.duel.end;
    finishDuel(w);
    finishDuel(w);
    assert.equal(w.events.length, 1);
    assert.equal(w.events[0].kind, lost ? 'duelLost' : 'contained');
    assert.equal(w.duel, null);
  }
});

test('the same clean contact can be trapped or rebound into a live race', () => {
  for (const ft of [55, 90]) {
    const w = game(1);
    const attacker = w.owner, defender = w.players[12];
    Object.assign(defender, { x: attacker.x, y: attacker.y + 1.29, vy: -2 });
    Object.assign(attacker.a, { str: 75, dri: 75, pac: 75 });
    Object.assign(defender.a, { str: 75, tac: 75, ft });
    w.ball.vy = 9;
    const y = w.ball.y;
    step(w);
    assert.equal(w.lastTouch, defender);
    assert.equal(w.ball.y, y);
    if (ft === 90) {
      assert.equal(w.events[0].kind, 'tackle');
      assert.equal(w.owner, defender);
      assert.equal(w.reboundAt, null);
      continue;
    }
    assert.equal(w.events[0].kind, 'deflect');
    assert.equal(w.owner, null);
    assert.equal(w.reboundAt, w.tick);
    assert.ok(w.ball.vy < 0);
    assert.equal(w.receiver, null);
    step(w);
    assert.ok(w.ball.y < y);
    for (const team of w.teams) assert.ok(team.some((p) => p.goal.job === 'race'));
    for (let i = 0; i < 180 && !w.owner; i++) step(w);
    assert.equal(w.owner, attacker);
    assert.equal(w.reboundAt, null);
    assert.ok(!w.events.some((e) => e.kind === 'tackle'));
  }
});

test('an open cut uses the observed lateral commitment, with no false lean or guaranteed win', () => {
  for (const side of [-1, 1]) {
    const w = game(), p = w.owner;
    const front = { id: 12, x: p.x, y: p.y + 3, vx: -side * 3, vy: 0, age: 0 };
    const choose = (q, ...others) => takeOn(w, p, [q, ...others], {});
    const a = choose(front);
    assert.equal(a.side, side);
    assert.equal(a.quick, true);
    assert.equal(choose({ ...front, age: 0.2 }).quick, false);
    assert.equal(choose({ ...front, vx: 0 }).quick, false);
    const cover = { ...front, id: 13, x: p.x + side * 3, vx: 0 };
    assert.equal(choose(front, cover).quick, false);
    const x = p.x;
    beginDuel(w, p, a);
    duelGoals(w);
    assert.equal(w.duel.cut, w.tick);
    assert.ok((p.goal.x - x) * side > 0);
    assert.equal(p.x, x);
    w.owner = w.players[12];
    finishDuel(w);
    assert.equal(w.events.at(-1).kind, 'duelLost');
  }
});
