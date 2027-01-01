import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './squads.mjs';
import { start, play, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { boundary, contact, roll, move, arrival, dist, top } from './physics.mjs';
import { margin, shape, beyond } from './intent.mjs';
const [home, away] = fixture();
const setup = (seed = 1, plan = 'dengeli') => start({ home, away, seed, tacticHome: planTaktik(plan) });
test('identical inputs replay the same events and final coordinates', () => {
  const a = play(setup()),
    b = play(setup());
  assert.deepEqual(a.events, b.events);
  assert.deepEqual(a.players, b.players);
  assert.notDeepEqual(a.events, play(setup(7)).events);
});
test('whole sphere over the line and under the bar', () => {
  const a = { x: 34, y: 104, z: 0 };
  assert.equal(boundary(a, { ...a, y: 105.09 }), null);
  assert.equal(boundary(a, { ...a, y: 105.2 }).kind, 'goal');
  assert.equal(boundary({ ...a, z: 3 }, { ...a, y: 106, z: 3 }).kind, 'out');
  assert.equal(boundary({ ...a, x: 38 }, { ...a, x: 38, y: 106 }).kind, 'out');
});
test('a fast shot cannot skip a body, a high ball clears it', () => {
  const p = { prevX: 4, prevY: 0, x: 4, y: 0 };
  const cross = (z) => contact(p, { x: 5, y: 0, z }, { x: 3, y: 0, z }, 0.5, 1);
  assert.equal(cross(0), 0.25);
  assert.equal(cross(2), Infinity);
});
test('a bouncing ball settles and rolling drag never reverses velocity', () => {
  const b = { x: 0, y: 0, z: 1, vx: 5, vy: 0, vz: 4 };
  let bounce = false;
  for (let i = 0; i < 600; i++) {
    roll(b);
    assert.ok(b.vx >= 0 && b.z >= 0);
    if (!b.z && b.vz > 0) bounce = true;
  }
  assert.ok(bounce);
  assert.equal(b.vx + b.vz + b.z, 0);
});
test('pace alters a race through acceleration and maximum speed', () => {
  function sprint(pac) {
    const p = { ...setup().owner, x: 10, y: 10, a: { pac }, goal: { x: 50, y: 10, pace: 1 } };
    for (let i = 0; i < 180; i++) move(p);
    assert.ok(p.vx <= top(p.a) + 1e-9);
    return p.x - 10;
  }
  console.log('3 s sprint (m), PAC 60/95', sprint(60), sprint(95));
  assert.ok(sprint(95) > sprint(60) + 4);
});
test('an opponent moving away needs time to reverse and close the lane', () => {
  const r = { ...setup().owner, x: 10, y: 4, vy: -4 },
    q = { x: 10, y: 0 };
  assert.ok(arrival(r, q) < arrival({ ...r, vy: 4 }, q));
  const gap = (y) => margin({ x: 0, y: 0 }, { x: 20, y: 0 }, [{ ...r, y }], 15);
  assert.ok(gap(2) < 0 && gap(18) > 0);
});
test('offside depends on the ball, second last defender and own half', () => {
  const q = { s: 0, y: 81 };
  assert.ok(beyond(q, { y: 75 }, 80));
  assert.ok(!beyond(q, { y: 82 }, 80));
  assert.ok(!beyond({ ...q, y: 50 }, { y: 40 }, 52.5));
});
test('high press commits one hunter and one cover, low line stays deeper', () => {
  const w = setup();
  w.ball.y = 24;
  w.tactics[1] = planTaktik('pres');
  const high = shape(w, 1);
  w.tactics[1] = planTaktik('kontra');
  const low = shape(w, 1);
  for (const job of ['cover', 'press']) {
    assert.equal(high.filter((g) => g.job === job).length, 1);
    assert.equal(low.filter((g) => g.job === job).length, 0);
  }
  assert.ok(high[2].y < low[2].y);
});
test('same starting geometry, only passing skill changes angular error', () => {
  function error(skill) {
    let total = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const w = setup(seed);
      w.owner.a.sp = w.owner.a.lp = skill;
      const first = play(w, 1).events[0];
      assert.equal(first.kind, 'pass');
      total += Math.abs(first.error);
    }
    return ((total / 32) * 180) / Math.PI;
  }
  const low = error(60),
    high = error(95);
  console.log('mean absolute launch error in degrees, 60/95', low, high);
  assert.ok(high < low);
});
test('paired 11v11 trials: wide receivers, physical contacts and bounded motion', () => {
  const ratios = [];
  for (const plan of ['dengeli', 'kanat']) {
    let wide = 0,
      total = 0;
    for (let seed = 1; seed <= 32; seed++) {
      const w = setup(seed, plan);
      for (let t = 0; t < 1800 && !w.ended; t++) {
        const b = { ...w.ball };
        step(w);
        assert.ok(dist(w.ball, b) < 0.6);
        for (const p of w.players) {
          assert.ok(Number.isFinite(p.x + p.y) && p.x >= 0 && p.x <= 68 && p.y >= 0 && p.y <= 105);
          assert.ok(Math.hypot(p.x - p.prevX, p.y - p.prevY) < 0.4);
        }
      }
      let last = -1;
      for (const e of w.events) {
        if (['intercept', 'receive', 'keeper', 'tackle'].includes(e.kind)) {
          assert.ok(e.tick > last);
          last = e.tick;
          assert.ok(e.distance <= 1.95);
        }
        if (e.kind === 'pass' && e.player < 11) {
          total++;
          if (Math.abs(w.players[e.to].base.x - 34) > 19) wide++;
        }
      }
    }
    console.log(plan, 'wide-role pass targets', wide, total);
    ratios.push(wide / total);
  }
  assert.ok(ratios[1] > ratios[0]);
});

test('chasing a moving pass preserves stride, an incoming or stopped ball still requires braking', () => {
  for (const s of [0, 1]) {
    const w = setup();
    const dir = s ? -1 : 1;
    const p = w.teams[s][9];
    w.side = s;
    w.owner = null;
    w.receiver = p;
    w.groundPassAt = 0;
    Object.assign(p, { x: 34, y: 52.5, vx: 0, vy: dir * 6 });
    const race = (speed, z = 0) => {
      Object.assign(w.ball, { x: 34, y: 52.5 + dir * 1.5, vx: 0, vy: dir * speed, z });
      return shape(w, s)[p.i];
    };
    const moving = race(7);
    assert.ok(moving.arrivalSpeed > 6 && moving.arrivalSpeed < 7);
    const still = race(0);
    assert.equal(still.arrivalSpeed, undefined);
    assert.equal(race(-7).arrivalSpeed, undefined);
    assert.equal(race(7, 1).arrivalSpeed, undefined);
    const stride = (goal) => {
      const copy = { ...p, goal };
      move(copy);
      return dir * copy.vy;
    };
    assert.ok(stride(moving) > 6);
    assert.ok(stride(still) < 6);
    assert.ok(stride(race(18)) <= top(p.a));
  }
});

test('a faster player catches the same rolling ball sooner without bypassing acceleration', () => {
  const chase = (pac) => {
    const w = setup();
    const p = w.teams[0][9];
    w.owner = null;
    w.receiver = p;
    w.groundPassAt = 0;
    p.a.pac = pac;
    Object.assign(p, { x: 34, y: 54, vx: 0, vy: 0 });
    Object.assign(w.ball, { x: 34, y: 58, vx: 0, vy: 7 });
    for (let tick = 0; tick < 300; tick++) {
      if (tick % 10 === 0) p.goal = shape(w, 0)[p.i];
      move(p);
      roll(w.ball);
      if (!tick) assert.ok(p.vy > 0 && p.vy < 0.13);
      assert.ok(p.vy <= top(p.a) + 1e-8);
      if (dist(p, w.ball) < 0.75) return tick + 1;
    }
    assert.fail('runner did not reach the ball');
  };
  assert.ok(chase(95) < chase(60));
});

test('a missed rolling pass releases a closer onside teammate without assigning possession', () => {
  for (const s of [0, 1]) {
    const w = setup();
    const dir = s ? -1 : 1;
    w.side = s;
    w.owner = null;
    w.tick = 60;
    w.groundPassAt = 0;
    const target = w.receiver = w.teams[s][9];
    const spare = w.teams[s][8];
    for (const p of w.teams[s]) Object.assign(p, { x: 5, y: 52, vx: 0, vy: 0 });
    Object.assign(target, { x: 34, y: 52 - dir * 6 });
    Object.assign(spare, { x: 35, y: 52 + dir * 5 });
    Object.assign(w.ball, { x: 34, y: 52, vx: 0, vy: dir * 6 });
    const racers = () => shape(w, s).flatMap((g, i) => g.job === 'race' ? [i] : []);
    assert.deepEqual(racers(), [spare.i]);
    assert.equal(w.receiver, target);
    assert.equal(w.owner, null);
    w.offside = [spare];
    assert.deepEqual(racers(), [target.i]);
    w.offside = [];
    w.ball.vy *= -1;
    assert.deepEqual(racers(), [target.i]);
    w.ball.vy *= -1;
    w.groundPassAt = 50;
    assert.deepEqual(racers(), [target.i]);
  }
});

test('a teammate actually collects an overhit pass, but an earlier defender contact still wins', () => {
  for (const cover of [false, true]) {
    const w = setup();
    w.tick = 60;
    w.groundPassAt = 0;
    w.side = 0;
    w.previous = w.lastTouch = w.players[6];
    w.owner = null;
    w.receiver = w.players[9];
    for (const p of w.players) Object.assign(p, { x: 3 + p.i * 2, y: p.s ? 90 : 10 });
    Object.assign(w.receiver, { x: 34, y: 46 });
    Object.assign(w.players[8], { x: 35, y: 57 });
    if (cover) Object.assign(w.players[14], { x: 34, y: 54 });
    Object.assign(w.ball, { x: 34, y: 52, vx: 0, vy: 6 });
    while (!w.events.length && w.tick < 150) step(w);
    assert.equal(w.events[0]?.player, cover ? 14 : 8);
    assert.equal(w.events[0]?.kind, cover ? 'intercept' : 'receive');
  }
});
