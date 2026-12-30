import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start, play, step } from './play.mjs';
import { known, scan, pressureAt } from './perception.mjs';
import { decide } from './intent.mjs';
import { firstTouch } from './touch.mjs';
import { dist, HZ } from './physics.mjs';
const [home, away] = fixture();
const setup = (seed = 1) => start({ home, away, seed });

test('a blind-side opponent cannot alter a decision without observation', () => {
  const w = setup(),
    p = w.owner,
    q = w.teams[1][3];
  q.x = p.x;
  q.y = p.y - 3;
  scan(w, p);
  const options = decide(w, p);
  assert.equal(pressureAt(p, known(w, p, 1)), 0);
  q.x = p.x + 0.5;
  q.y = p.y + 2;
  assert.deepEqual(decide(w, p), options);
  scan(w, p);
  assert.ok(decide(w, p).pressure > 0.5);
});
test('motion extrapolation is bounded, stale sightings expire and never reference live positions', () => {
  const w = setup(),
    p = w.owner,
    q = w.teams[1][1];
  q.x = p.x;
  q.y = p.y + 10;
  q.vx = 4;
  scan(w, p);
  const x = q.x;
  q.x = 0;
  q.vx = 0;
  const remembered = () => known(w, p, 1).find((r) => r.id === q.id);
  w.tick = HZ / 2;
  assert.equal(remembered().x, x + 2);
  w.tick = HZ;
  assert.equal(remembered().x, x + 2.2);
  w.tick = 2 * HZ;
  assert.equal(remembered(), undefined);
});
test('off-ball glance sees a shoulder runner, close control suppresses the glance', () => {
  const w = setup(),
    p = w.players[0],
    q = w.players[13];
  p.face = 0;
  q.x = p.x - 6;
  q.y = p.y + 6;
  scan(w, p);
  assert.ok(p.memory[q.id]);
  p.memory = [];
  w.ball.x = p.x;
  w.ball.y = p.y;
  scan(w, p);
  assert.equal(p.memory[q.id], undefined);
});
test('vision changes the reachable field of view without mutating the squad', () => {
  const w = setup(),
    p = w.owner,
    q = w.players[10];
  q.x = p.x;
  q.y = p.y + 50;
  p.a.vis = 45;
  scan(w, p);
  assert.equal(p.memory[q.id], undefined);
  p.a.vis = 95;
  scan(w, p);
  assert.ok(p.memory[q.id]);
  assert.notEqual(p.a, home.players[p.slot].attrs);
});
test('the same ball is harder to trap behind the body or under observed pressure', () => {
  const w = setup(),
    p = w.owner,
    r = w.players[13];
  w.ball.vy = -13;
  const clean = firstTouch(w, p);
  p.face *= -1;
  assert.ok(firstTouch(w, p).load > clean.load);
  p.face *= -1;
  r.x = p.x;
  r.y = p.y + 2;
  scan(w, p);
  assert.ok(firstTouch(w, p).ticks > clean.ticks);
});
test('keeper in possession cannot be tackled while holding the ball', () => {
  const w = setup(),
    p = w.players[11],
    r = w.players[9];
  Object.assign(w.ball, { x: p.x, y: p.y - 0.4, vy: 1 });
  w.owner = null;
  r.x = p.x + 3;
  r.y = p.y;
  step(w);
  assert.ok(w.held);
  r.x = p.x;
  r.y = p.y - 0.83;
  for (let i = 0; i < 5; i++) step(w);
  assert.equal(w.owner, p);
  assert.ok(!w.events.some((e) => e.kind === 'tackle' || e.kind === 'evade'));
});
test('matched passes isolate the first touch, the free ball travels before recovery', () => {
  const stats = [];
  for (const ft of [40, 92]) {
    let heavy = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const w = setup(seed);
      w.players[6].a.ft = ft;
      play(w, 4);
      const e = w.events[1];
      assert.equal(e.player, 6);
      assert.equal(e.touch.skill, ft);
      if (e.kind === 'heavy') heavy++;
      if (seed === 1) {
        console.log(
          ft,
          w.events.slice(0, 4).map((e) => [e.kind, e.tick]),
        );
        assert.equal(e.kind, ft === 40 ? 'heavy' : 'receive');
      }
    }
    stats.push(heavy);
  }
  console.log('heavy touches, 40/92', stats);
  assert.ok(stats[0] > stats[1]);
});
test('ball rolls between touches, losing control cancels a pending kick', () => {
  const w = setup(),
    p = w.owner;
  step(w);
  const next = p.nextTouch;
  const speed = () => Math.hypot(w.ball.vx, w.ball.vy);
  const v = speed();
  step(w);
  assert.equal(p.nextTouch, next);
  assert.ok(speed() < v);
  w.ball.x = p.x + 1.6;
  w.action = { kind: 'pass', x: p.x, y: p.y + 5, at: 30 };
  step(w);
  assert.equal(w.owner, null);
  assert.equal(w.action, null);
  assert.ok(dist(w.ball, p) > 1.3);
});
test('no guaranteed outcome from rating alone across speeds and body angles', () => {
  const w = setup(),
    p = w.owner;
  const counts = [];
  for (const ft of [40, 65, 92]) {
    p.a.ft = ft;
    let heavy = 0;
    for (let v = 5; v <= 26; v++)
      for (let i = 0; i < 9; i++) {
        p.face = -Math.PI / 2 + (i * Math.PI) / 8;
        w.ball.vy = -v;
        if (firstTouch(w, p).heavy) heavy++;
      }
    counts.push(heavy);
  }
  console.log('heavy by FT over 198 different situations', counts);
  assert.ok(counts[0] < 198 && counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > 0);
});
