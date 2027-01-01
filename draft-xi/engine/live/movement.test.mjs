import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, wideStart } from './squads.mjs';
import { start, play, step } from './play.mjs';
import { shape } from './intent.mjs';
import { scan } from './perception.mjs';
import { dist } from './physics.mjs';
import { coverFor, assignMarks } from './movement.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { FORMATIONS } from '../formations.mjs';
const [home, away] = fixture();
const setup = (plan = 'kanat') => wideStart(start({ home, away, tacticHome: planTaktik(plan) }));
test('same wing possession: outside lane, inside outlet and two balancing players', () => {
  const w = setup();
  const g = shape(w, 0);
  assert.equal(g[4].job, 'overlap');
  assert.ok(g[4].x > w.owner.x && g[4].y > w.ball.y);
  assert.equal(g[7].job, 'outlet');
  assert.ok(g[7].x < w.owner.x);
  for (const i of [1, 5]) {
    assert.equal(g[i].job, 'balance');
    assert.ok(g[i].y < w.ball.y);
  }
  assert.equal(shape(setup('dengeli'), 0)[4].job, 'support');
});
test('timed movement on the same flank produces a real overtake and not a teleport', () => {
  const balanced = play(setup('dengeli'), 3.5);
  const wide = play(setup(), 3.5);
  const rb = wide.players[4];
  assert.ok(rb.y > wide.ball.y);
  assert.ok(rb.y - balanced.players[4].y > 8);
  assert.ok(wide.players[5].y < rb.y - 8);
});
test('on loss, the overlap ends, with a distinct presser and inside cover', () => {
  const w = setup();
  step(w);
  assert.equal(w.players[4].goal.job, 'overlap');
  w.owner = w.teams[1][1];
  w.side = 1;
  w.turnover = w.tick;
  Object.assign(w.ball, { x: 56, y: 63 });
  const g = shape(w, 0);
  assert.ok(!g.some((q) => q.job === 'overlap'));
  const c = g.find((q) => q.job === 'cover');
  assert.equal(g.filter((q) => q.job === 'press').length, 1);
  assert.equal(g.filter((q) => q.job === 'cover').length, 1);
  assert.ok(c.x < w.ball.x && c.y < w.ball.y);
});
test('goal-side cover can beat a slightly closer defender facing recovery', () => {
  const w = setup();
  const [press, a, b] = w.teams[0].slice(1, 4);
  Object.assign(a, { x: 54, y: 68, vy: 5 });
  Object.assign(b, { x: 48, y: 59 });
  assert.ok(dist(a, w.ball) < dist(b, w.ball));
  assert.equal(coverFor(w, 0, press).p, b);
});
test('two markers cannot both be assigned the same runner or an unseen player', () => {
  const w = setup();
  const g = w.teams[1].map(() => ({ x: 36, y: 80, job: 'screen' }));
  const q = w.players[9];
  for (const p of w.teams[1].slice(2, 4)) {
    p.memory[q.id] = { id: q.id, s: 0, x: q.x, y: q.y, vx: 0, vy: 0, tick: 0, running: true };
  }
  assignMarks(w, 1, g);
  assert.deepEqual(
    g.filter((a) => a.mark != null).map((a) => a.mark),
    [q.id],
  );
});
test('a marked second forward peels away from the depth runner', () => {
  const w = setup();
  w.owner = w.players[7];
  Object.assign(w.ball, { x: 35, y: 67 });
  const winger = w.players[8],
    marker = w.players[14];
  Object.assign(marker, { x: winger.x + 1, y: winger.y });
  scan(w, winger);
  const g = shape(w, 0);
  const runner = g.find((q) => q.job === 'run'),
    decoy = g.find((q) => q.job === 'decoy');
  assert.ok(runner && decoy);
  assert.ok(dist(runner, decoy) > 8);
  assert.ok(decoy.y < runner.y);
});
test('all formation templates produce finite planning targets on both sides', () => {
  for (const [formation, rows] of Object.entries(FORMATIONS)) {
    const players = Object.fromEntries(rows.map(([slot], i) => [slot, Object.values(home.players)[i]]));
    const team = { formation, players };
    const w = start({
      home: team,
      away: team,
      tacticHome: planTaktik('kanat'),
      tacticAway: planTaktik('kanat'),
    });
    for (const s of [0, 1]) {
      w.side = s;
      w.owner = w.teams[s][9];
      Object.assign(w.ball, { x: s ? 13 : 55, y: s ? 37 : 68 });
      for (const p of w.players) scan(w, p);
      for (const g of [...shape(w, 0), ...shape(w, 1)])
        assert.ok(g.x >= 0 && g.x <= 68 && g.y >= 0 && g.y <= 105, formation);
    }
  }
});

test('a wide carrier near the box gets a trailing option separate from the front runner', () => {
  const w = setup();
  Object.assign(w.owner, { x: 56, y: 88 });
  Object.assign(w.ball, { x: 56, y: 88 });
  Object.assign(w.players[7], { x: 45, y: 76 });
  w.players[13].y = 98;
  w.players[9].y = 91;
  const g = shape(w, 0);
  const late = g.filter((a) => a.job === 'late');
  assert.equal(late.length, 1);
  const run = g.find((a) => a.job === 'run');
  assert.ok(late[0].y < run.y && dist(late[0], run) >= 7);
  assert.notEqual(g[5].job, 'late');
  w.ball.y = w.owner.y = 79;
  assert.ok(!shape(w, 0).some((a) => a.job === 'late'));
});

test('cover shifts toward a visible inside run and ignores stale sightings', () => {
  const w = setup();
  Object.assign(w.ball, { x: 54, y: 89 });
  const press = w.teams[1][1];
  const { p, target } = coverFor(w, 1, press);
  p.a.mar = 90;
  p.memory[7] = { id: 7, s: 0, x: 41, y: 91, vx: 0, vy: 4, tick: 0 };
  const tracking = coverFor(w, 1, press);
  assert.equal(tracking.p, p);
  assert.ok(tracking.target.x < target.x);
  assert.equal(tracking.target.y, target.y);
  w.tick = 30;
  assert.deepEqual(coverFor(w, 1, press).target, target);
});

test('a prepared winger can cushion the switch before the touchline', () => {
  const w = play(wideStart(start({ home, away, seed: 9, tacticHome: planTaktik('kanat') })), 5.6);
  assert.equal(w.events[0].to, 8);
  assert.equal(w.events[1].kind, 'receive');
  assert.equal(w.owner?.id, 8);
});

function race(pac, defender) {
  const w = start({ home, away });
  w.previous = w.owner;
  w.owner = null;
  w.groundPassAt = 0;
  w.offside = [];
  w.receiver = w.players[9];
  for (const q of w.players) if (!q.gk) Object.assign(q, { x: 3 + q.i * 5, y: q.s ? 46 : 35 });
  Object.assign(w.receiver, { x: 29, y: 69, vy: 5, face: Math.PI / 2 });
  w.receiver.a.pac = pac;
  Object.assign(w.players[13], { x: 25, y: 66, vy: -1, face: 0 });
  Object.assign(w.players[14], { x: 38, y: 72, vy: 2, face: Math.PI });
  w.players[14].a.pac = defender;
  Object.assign(w.ball, { x: 34, y: 57, vy: 12 });
  for (let i = 0; i < 230 && !w.events.length; i++) step(w);
  return [w.events[0].kind, w.events[0].player];
}

test('the same rolling pass can be reached by the striker or cut out by the centre-back', () => {
  assert.deepEqual(race(60, 60), ['intercept', 14]);
  assert.deepEqual(race(95, 60), ['receive', 9]);
  assert.deepEqual(race(95, 95), ['intercept', 14]);
});

test('cover reads the runner only after reacting to a threatening pass at either end', () => {
  for (const s of [0, 1]) {
    const w = setup();
    const y = (d) => s ? 105 - d : d;
    const vy = s ? 5 : -5;
    w.owner = null;
    w.side = 1 - s;
    w.groundPassAt = 0;
    w.tick = 12;
    Object.assign(w.ball, { x: 34, y: y(34), vx: 0, vy: vy * 3 });
    const press = w.teams[s][2], cb = w.teams[s][3];
    for (const q of w.teams[s]) Object.assign(q, { x: 6, y: y(60) });
    Object.assign(cb, { x: 34, y: y(26) });
    cb.a.mar = 95;
    const target = () => y(coverFor(w, s, press).target.y);
    const ordinary = target();
    assert.equal(ordinary, 28.5);
    const runner = w.teams[1 - s][9];
    cb.memory[runner.id] = { ...runner, x: 34, y: y(26), vx: 0, vy, tick: 12 };
    assert.ok(target() < 21);
    cb.a.mar = 45;
    assert.equal(target(), ordinary);
    w.tick = 22;
    assert.ok(target() < ordinary);
    w.tick = 45;
    assert.equal(target(), ordinary);
    cb.memory[runner.id].tick = 45;
    w.reboundAt = 44;
    assert.equal(target(), ordinary);
  }
});

test('wide centre-back cover leaves one spare inside and hands a fresh run to one marker', () => {
  for (const s of [0, 1]) for (const flank of [-1, 1]) {
    const w = setup(), team = w.teams[s], rivals = w.teams[1 - s];
    const y = (d) => s ? 105 - d : d;
    const x = (d) => 34 + flank * d;
    w.tick = 60;
    w.owner = rivals[8];
    Object.assign(w.ball, { x: x(26), y: y(25) });
    const cb = team[3], dm = team[5], runner = rivals[9];
    team[2].x = x(17);
    for (const p of [cb, dm]) {
      Object.assign(p, { x: x(2), y: y(18) });
      p.memory = [];
    }
    const plan = (wide = true) => {
      const g = team.map(() => ({ job: 'wait', x: 34, y: y(15) }));
      g[2] = { job: 'cover', x: x(wide ? 19 : 6), y: y(20) };
      g[3] = { job: 'screen', x: x(10), y: y(15) };
      g[5] = { job: 'screen', x: x(11), y: y(15) };
      return assignMarks(w, s, g);
    };
    assert.equal(plan()[3].x, x(5));
    assert.equal(plan(false)[3].x, x(10));
    team[2].x = x(6);
    assert.equal(plan()[3].x, x(10));
    team[2].x = x(17);
    for (const p of [cb, dm]) {
      p.memory[runner.id] = { id: runner.id, s: 1 - s, x: x(-5), y: y(15),
        vx: 0, vy: s ? 3 : -3, tick: w.tick };
    }
    const goals = plan();
    assert.equal(goals.filter((g) => g.mark === runner.id).length, 1);
    assert.equal(goals[2].x, x(19));
    assert.ok(!plan(false).some((g) => g.mark === runner.id));
    w.tick += 30;
    assert.ok(!plan().some((g) => g.mark === runner.id));
  }
});

function postScene(flank, marked, line = 99, age = 0, lone = false) {
  const w = setup();
  Object.assign(w.owner, { x: 34 + flank * 22, y: 91 });
  Object.assign(w.ball, { x: w.owner.x, y: 91 });
  const p = w.players[9];
  Object.assign(p, { x: 34, y: 88, face: Math.PI / 2 });
  Object.assign(w.players[8], { x: 34 - flank * 14, y: lone ? 52 : 83 });
  Object.assign(w.players[7], { x: 34 + flank * 7, y: 79 });
  for (const q of w.teams[1]) q.y = q.gk ? 103 : 81;
  Object.assign(w.players[12], { x: marked ? 34 + 4 * flank : 54, y: line });
  w.tick = 20;
  scan(w, p);
  w.tick += age;
  return shape(w, 0);
}

test('wide possession separates both posts and leaves a deeper cutback option', () => {
  for (const flank of [-1, 1]) {
    const g = postScene(flank, false);
    assert.equal(g[9].job, 'run');
    assert.equal(g[8].job, 'run');
    assert.ok((g[9].x - 34) * flank > 0 && (g[8].x - 34) * flank < 0);
    assert.ok(dist(g[8], g[9]) >= 6);
    assert.equal(g[7].job, 'late');
    assert.ok(g[7].y < Math.min(g[8].y, g[9].y));
    const high = postScene(flank, false, 93);
    for (const i of [8, 9]) assert.ok(high[i].y <= 92);
  }
});

test('a fresh near-post marker draws the striker wider without dragging the far runner', () => {
  for (const flank of [-1, 1]) {
    const open = postScene(flank, false);
    const marked = postScene(flank, true);
    assert.ok((marked[9].x - open[9].x) * flank > 0);
    assert.deepEqual(marked[8], open[8]);
    assert.deepEqual(postScene(flank, true, 99, 30)[9], open[9]);
  }
});

test('a lone striker can escape a near-post marker without pulling up the trailing winger', () => {
  for (const flank of [-1, 1]) {
    const g = postScene(flank, true, 99, 0, true);
    assert.equal(g[9].job, 'run');
    assert.ok((g[9].x - 34) * flank < 0);
    assert.ok(g[9].y <= 98);
    assert.notEqual(g[8].job, 'run');
    const high = postScene(flank, true, 93, 0, true);
    assert.ok(high[9].y <= 92);
  }
});
