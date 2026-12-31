import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, foulStart } from './squads.mjs';
import { start, step, play } from './play.mjs';
import { challenge, whistle } from './referee.mjs';
import { restartAt } from './restarts.mjs';
import { dist } from './physics.mjs';
const [home, away] = fixture();
const setup = (inside = false, seed = 5) => foulStart(start({ home, away, seed }), inside);
test('whistle is immediate and cancels the outstanding attack', () => {
  const w = setup();
  for (let n = 0; n < 31; n++) step(w);
  w.action = { kind: 'shot', at: 95, x: 34, y: 105 };
  play(w, 1);
  assert.deepEqual(
    w.events.map((e) => e.kind),
    ['foul', 'yellow', 'freeKick'],
  );
  assert.equal(new Set(w.events.map((e) => e.tick)).size, 1);
  assert.equal(w.action, null);
  assert.equal(w.owner, null);
  assert.equal(w.ball.vx, 0);
  assert.equal(w.ball.vy, 0);
  assert.equal(w.players[14].yellows, 1);
});
test('matched contact outside and inside, real wall and penalty exclusion', () => {
  for (const inside of [false, true]) {
    const w = setup(inside);
    play(w, 1);
    const r = w.restart;
    assert.equal(r.kind, inside ? 'penalty' : 'freeKick');
    assert.equal(r.wall.length, inside ? 0 : 3);
    while (w.restart && w.tick < 540) step(w);
    assert.equal(w.restart, null);
    assert.equal(w.events.at(-1).kind, 'shot');
    assert.ok(dist(w.ball, r.spot) < 0.001);
    for (const p of w.active) {
      if (p === r.keeper || p === r.taker) continue;
      if (inside || p.s !== r.taker.s) assert.ok(dist(p, w.ball) >= 9.15);
      if (inside) assert.ok(p.y < 88.5);
    }
    if (inside) assert.equal(r.keeper.y, 105);
    play(w, 1);
    assert.equal(w.events.at(-1).kind, inside ? 'goal' : 'deflect');
  }
});
test('second yellow removes the player from physics, scanning and selection', () => {
  const w = setup();
  const q = w.players[14];
  q.yellows = 1;
  play(w, 1);
  assert.deepEqual(
    w.events.map((e) => e.kind),
    ['foul', 'yellow', 'red', 'freeKick'],
  );
  assert.ok(w.events[2].secondYellow);
  assert.equal(w.active.length, 21);
  assert.ok(!w.teams[1].includes(q));
  assert.equal(w.restart.wall.includes(q), false);
  play(w, 12);
  assert.ok(!w.restart);
  assert.ok(w.active.every((p) => !p.memory[q.id]));
  assert.ok(!w.events.slice(4).some((e) => e.player === q.id || e.to === q.id));
});
test('a dangerous collision can cause direct red, a distant marker cannot foul', () => {
  const w = setup(),
    p = w.owner,
    q = w.players[14];
  w.referee = { roll: () => 0 };
  Object.assign(p, { inX: 0, inY: 6, face: Math.PI / 2 });
  Object.assign(q, { inX: 0, inY: -6 });
  assert.equal(challenge(w, p, q, false), null);
  Object.assign(q, { x: p.x, y: p.y + 0.8 });
  const verdict = challenge(w, p, q, false);
  assert.equal(verdict.card, 'red');
  whistle(w, p, q, verdict);
  assert.deepEqual(
    w.events.map((e) => e.kind),
    ['foul', 'red', 'freeKick'],
  );
});
test('clean tackle remains possible', () => {
  const w = play(setup(false, 12), 1);
  assert.equal(w.events[0].kind, 'tackle');
  assert.equal(w.restart, null);
});
test('both directions, including bylines and crowded spots, release a restart', () => {
  for (const s of [0, 1])
    for (const x of [0.1, 14, 17.5, 23, 34, 46, 54.2, 67.9])
      for (const y of [0.1, 10, 20, 50, 77, 88, 90, 104.9]) {
        const w = start({ home, away }),
          p = w.teams[s][9],
          q = w.teams[1 - s][5];
        Object.assign(p, { x, y });
        Object.assign(q, { x: x + 0.2, y });
        w.side = s;
        w.owner = p;
        Object.assign(w.ball, { x, y });
        whistle(w, p, q, { card: 'yellow' });
        const r = w.restart;
        for (let n = 0; n < 900 && w.restart; n++) step(w);
        assert.equal(w.restart, null, JSON.stringify({ s, x, y }));
        assert.equal(w.events.at(-1).kind, r.direct ? 'shot' : 'pass');
        if (r.kind === 'penalty') assert.equal(w.ball.y, s ? 11 : 94);
      }
});
test('a dismissed keeper is replaced by an active outfielder for the penalty', () => {
  const w = setup(true),
    q = w.players[11];
  whistle(w, w.owner, q, { card: 'red' });
  assert.ok(q.sentOff && w.restart.keeper !== q);
  assert.equal(w.teams[1].filter((p) => p.gk).length, 1);
  play(w, 12);
  assert.equal(w.restart, null);
  assert.ok(w.events.some((e) => e.style === 'penalty'));
});

test('an emergency keeper stays central after a goal on either side', () => {
  for (const s of [0, 1]) {
    const w = start({ home, away, continuous: true });
    const [keeper, back] = w.teams[s];
    Object.assign(back, { x: keeper.x + 1, y: keeper.y });
    whistle(w, w.teams[1 - s][7], keeper, { card: 'red' });
    assert.ok(back.gk);
    assert.equal(w.active.length, 21);
    for (const scoring of [0, 1]) {
      restartAt(w, { kind: 'goal', side: scoring }, scoring);
      assert.equal(back.goal.x, 34);
      assert.equal(back.goal.y, s ? 102 : 3);
      assert.ok(!w.restart.options.includes(back));
      assert.ok(!w.active.includes(keeper));
    }
  }
});

test('a wall block leaves the ball live, another delivery reaches the keeper', () => {
  for (const seed of [5, 3]) {
    const w = setup(false, seed);
    play(w, 1);
    const wall = w.restart.wall;
    while (w.restart && w.tick < 540) step(w);
    while (w.events.at(-1).kind === 'shot' && w.tick < 700) step(w);
    const e = w.events.at(-1);
    if (seed === 3) assert.equal(e.kind, 'keeper');
    else {
      assert.equal(e.kind, 'deflect');
      assert.ok(e.wall && wall.includes(w.players[e.player]));
      assert.equal(w.owner, null);
      assert.equal(w.reboundAt, w.tick);
      assert.equal(w.shot, null);
      assert.ok(Math.hypot(w.ball.vx, w.ball.vy) > 0);
    }
  }
});

test('keeper commitment changes the dive without changing the penalty trajectory', () => {
  const trials = [0, 9999].map(roll => {
    const w = setup(true);
    w.keeperRng = { roll: () => roll };
    play(w, 1);
    while (w.restart && w.tick < 540) step(w);
    const launch = { ...w.ball };
    const react = w.shot.react;
    while (w.tick <= react) step(w);
    return { launch, x: w.shot.target.x };
  });
  assert.deepEqual(trials[0].launch, trials[1].launch);
  assert.ok(trials[0].x < 34 && trials[1].x > 34);
});
