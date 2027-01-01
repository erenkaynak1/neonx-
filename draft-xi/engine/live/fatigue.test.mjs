import { shape } from './intent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { HZ, top, accel, exert, move, arrival } from './physics.mjs';
import { scan, known } from './perception.mjs';
import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { whistle } from './referee.mjs';

const runner = () => ({ a: { pac: 80 }, x: 15, y: 10, vx: 0, vy: 0, stride: 0 });
function interval(p, ratio, seconds, stopped = false) {
  p.vx = ratio * top(p.a);
  for (let i = 0; i < seconds * HZ; i++) exert(p, p.vx, p.vy, stopped);
}

test('short bursts recover, sustained work persists and has bounded effects', () => {
  const p = runner();
  interval(p, 1, 3);
  assert.equal(p.fatigue, 0);
  interval(p, 1, 4);
  assert.ok(p.fatigue > 0);
  interval(p, 0, 8);
  assert.equal(p.fatigue, 0);
  interval(p, 1, 65);
  assert.equal(p.fatigue, 1);
  const work = p.exertion;
  interval(p, 0.9, 25, true);
  assert.equal(p.exertion, work);
  assert.equal(p.fatigue, 1);
  interval(p, 0, 25, true);
  assert.equal(p.fatigue, 0.45);
  assert.deepEqual(p.a, { pac: 80 });
});

test('repeated accelerations cost more than steady jogging and reduce the next sprint', () => {
  const fresh = runner(), tired = runner();
  interval(fresh, 0.45, 24);
  for (let i = 0; i < 12; i++) {
    for (let tick = 0; tick < HZ; tick++) {
      const before = tired.vx;
      tired.vx += accel(tired.a) / HZ;
      exert(tired, before, 0);
    }
    interval(tired, 0.4, 1);
    tired.vx = 0;
  }
  assert.ok(tired.exertion > fresh.exertion && tired.fatigue > fresh.fatigue);
  const target = { x: 60, y: 10, pace: 1 };
  for (const p of [fresh, tired]) { p.vx = 0; p.goal = target; }
  assert.ok(arrival(tired, target) > arrival(fresh, target));
  for (let tick = 0; tick < 3 * HZ; tick++) { move(fresh); move(tired); }
  assert.ok(fresh.x > tired.x && fresh.vx > tired.vx);
});

test('a sighting freezes movement estimates and dismissed players stop accumulating work', () => {
  const [home, away] = fixture();
  const w = start({ home, away });
  const p = w.owner, q = w.teams[1][3];
  Object.assign(q, { x: p.x, y: p.y + 1, fatigue: 0.3 });
  scan(w, p);
  q.fatigue = 0.8;
  assert.equal(known(w, p, 1).find((r) => r.id === q.id).fatigue, 0.3);
  whistle(w, p, q, { card: 'red' });
  for (let i = 0; i < HZ * 4; i++) step(w);
  assert.equal(q.fatigue, 0.8);
  assert.equal(q.exertion, 0);
});

test('a change of direction at speed costs more than coasting at the same speed', () => {
  const turn = runner(), straight = runner();
  turn.vx = straight.vx = 6;
  exert(turn, 6 * Math.cos(0.02), 6 * Math.sin(0.02));
  exert(straight, 6, 0);
  assert.ok(turn.exertion > straight.exertion);
});

test('restart recovery depends on movement without adding forced workload', () => {
  const group = [0, 0.35, 0.85].map(ratio => {
    const p = runner();
    interval(p, 1, 10);
    const load = p.exertion;
    interval(p, ratio, 6, true);
    assert.equal(p.exertion, load);
    return p;
  });
  const [still, jog, run] = group;
  assert.ok(still.fatigue < jog.fatigue && jog.fatigue < run.fatigue);
  assert.ok(arrival(still, { x: 15, y: 25 }) < arrival(run, { x: 15, y: 25 }));
});
function scene(s, tired, gap = 7.5) {
  const [home, away] = fixture();
  const w = start({ home, away, tacticHome: { press: 'high' }, tacticAway: { press: 'high' } });
  const y = d => s ? 105 - d : d;
  w.side = 1 - s;
  w.owner = w.teams[1 - s][9];
  Object.assign(w.ball, { x: 34, y: y(55) });
  Object.assign(w.owner, { x: 34, y: y(55) });
  const team = w.teams[s];
  for (const p of team) Object.assign(p, { x: 5, y: y(25) });
  Object.assign(team[5], { x: 34, y: y(46) });
  Object.assign(team[6], { x: 28, y: y(55), fatigue: tired });
  Object.assign(team[7], { x: 34 + gap, y: y(55) });
  team[6].a.pac = team[7].a.pac = 80;
  return w;
}

test('a fresh midfielder relieves a tired presser only when close enough and cover stays put', () => {
  for (const s of [0, 1]) {
    const fresh = shape(scene(s, 0), s);
    const w = scene(s, 0.95);
    const tired = shape(w, s);
    assert.equal(fresh[6].job, 'press');
    assert.equal(tired[7].job, 'press');
    assert.equal(tired[6].job, 'screen');
    assert.equal(fresh[5].job, 'cover');
    assert.deepEqual(tired[5], fresh[5]);
    assert.equal(tired.filter(g => g.job === 'press').length, 1);
    assert.equal(shape(scene(s, 0.95, 11), s)[6].job, 'press');
    w.duel = { attacker: w.owner.id, opponent: w.teams[s][6].id };
    assert.equal(shape(w, s)[6].job, 'press');
  }
});

test('a midfielder caught beyond the ball recovers after reading the turnover and slows back in shape', () => {
  for (const s of [0, 1]) {
    const w = scene(s, 0);
    const p = w.teams[s][8];
    p.y = s ? 33 : 72;
    const goal = shape(w, s)[8];
    assert.equal(goal.job, 'screen');
    assert.ok(goal.pace > 0.84);
    p.fatigue = 0.9;
    assert.ok(shape(w, s)[8].pace < goal.pace);
    w.turnover = w.tick;
    assert.equal(shape(w, s)[8].pace, 0.84);
    w.turnover -= HZ;
    p.y = w.ball.y;
    assert.equal(shape(w, s)[8].pace, 0.84);
  }
});
