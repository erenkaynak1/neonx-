import { decide } from './intent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, wingTrial, spaceStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { drivenSpeed, delivery, tackleEdge, crossTarget, shotSkill, passSkill } from './technique.mjs';
import { roll, separate } from './physics.mjs';
import { duels, deliveries, tactic } from './technique-report.mjs';
const [home, away] = fixture();
test('strength changes the contact split without pushing either player through the other', () => {
  const w = start({ home, away }),
    p = w.players[9],
    q = w.players[14];
  Object.assign(p, { x: 34, y: 90 });
  Object.assign(q, { x: 34.6, y: 90 });
  p.a.str = 90;
  q.a.str = 60;
  separate([p, q], null, p);
  assert.ok(p.x > 33.9);
  assert.ok(Math.abs(q.x - p.x - 0.8) < 1e-8);
  assert.ok(tackleEdge(p, q, { x: p.x - 0.5, y: p.y }) < tackleEdge(p, q, { x: p.x + 0.5, y: p.y }));
});
test('crossing changes flight and touch without changing who chose to cross', () => {
  const trials = [60, 90].map((v) =>
    wingTrial(
      start({ home, away, seed: 122, tacticHome: planTaktik('kanat'), tacticAway: planTaktik('dengeli') }),
      122,
      v,
    ),
  );
  for (const w of trials) {
    while (!w.ended && w.tick < 200 && !w.events.length) step(w);
    assert.ok(w.events[0].cross && w.ball.curve);
    while (!w.ended && w.tick < 200 && w.events.length < 2) step(w);
    assert.equal(w.ball.curve, 0);
  }
  const [a, b] = trials.map((w) => w.events);
  assert.equal(a[0].tick, b[0].tick);
  assert.equal(a[0].to, b[0].to);
  assert.notEqual(a[0].speed, b[0].speed);
  assert.notEqual(a[0].vz, b[0].vz);
  assert.equal(a[1].kind, 'clearance');
  assert.equal(b[1].kind, 'header');
});
test('spin bends opposite ways and stops at the first bounce', () => {
  const balls = [-1, 1].map((sign) => ({ x: 34, y: 60, vx: 0, vy: 16, z: 1, vz: 1, curve: sign * 0.015 }));
  for (const b of balls) for (let i = 0; i < 15; i++) roll(b);
  assert.ok(balls[0].x > 34 && balls[1].x < 34);
  assert.ok(Math.abs(balls[0].x + balls[1].x - 68) < 1e-8);
  for (const b of balls) {
    for (let i = 0; i < 60; i++) roll(b);
    assert.equal(b.curve, 0);
  }
});
test('a stale marker is ignored and good crossing reduces execution scatter', () => {
  const w = start({ home, away }),
    p = w.owner,
    a = { to: 9, speed: 18, skill: 90, pressure: 0 };
  p.memory[9] = { x: 34, y: 94, vx: 0, vy: 0, tick: 0 };
  const q = { x: 36, y: 94, vx: 0, vy: 0, age: 1 };
  crossTarget(w, p, a, [q]);
  assert.equal(a.offsetX, 0);
  crossTarget(w, p, a, [{ ...q, age: 0 }]);
  assert.ok(a.offsetX < 0);
  const spread = (skill) =>
    delivery(25, { ...a, skill }, 1, 1).speed - delivery(25, { ...a, skill }, -1, -1).speed;
  assert.ok(spread(90) < spread(60));
});
test('paired trials reward relevant skills without guaranteeing an outcome', () => {
  const weak = duels('a_str', 60, 96),
    strong = duels('a_str', 90, 96);
  assert.ok(strong.tackled < weak.tackled && strong.tackled > 0);
  assert.ok(duels('d_mar', 90, 96).beat < duels('d_mar', 60, 96).beat);
  assert.ok(deliveries(90, 8).headers > deliveries(60, 8).headers);
  assert.ok(tactic('tikitaka', 90, 36).twoPasses > tactic('tikitaka', 60, 36).twoPasses);
});
test('through-ball instructions adapt the lead to the observed runner without changing the tactic', () => {
  function lead(plan, pac) {
    const w = spaceStart(start({ home, away, tacticHome: planTaktik(plan) }), false);
    const p = w.owner;
    p.memory[9] = {
      id: 9,
      s: 0,
      x: 34,
      y: p.y + 12,
      vx: 0,
      vy: 3,
      a: { pac, ft: 75 },
      running: true,
      tick: 0,
    };
    const choice = decide(w, p);
    assert.equal(choice.to, 9);
    assert.ok(choice.through);
    return choice.runLead;
  }
  assert.ok(lead('kontra', 90) > lead('kontra', 60));
  assert.equal(lead('dengeli', 90), lead('dengeli', 60));
});
test('wing plan keeps the same number of first crosses and the better winger creates more headers', () => {
  const low = tactic('kanat', 60);
  const high = tactic('kanat', 90);
  assert.ok(low.crosses > 0 && low.crosses < low.trials);
  assert.equal(low.crosses, high.crosses);
  assert.ok(high.headers > low.headers && high.headers < high.crosses);
});

test('distance blends short and long technique without a sudden change at the old boundary', () => {
  const a = { fin: 92, lon: 52, sp: 52, lp: 92 };
  for (const [skill, centre, width, near, far] of [
    [shotSkill, 18, 3, a.fin, a.lon],
    [passSkill, 23, 4, a.sp, a.lp],
  ]) {
    assert.equal(skill(a, centre - width), near);
    assert.equal(skill(a, centre + width), far);
    assert.equal(skill(a, centre), 72);
    assert.ok(Math.abs(skill(a, centre - 0.01) - skill(a, centre + 0.01)) < 0.21);
    assert.equal(skill(a, 0), near);
    assert.equal(skill(a, 45), far);
  }
});

test('a driven ball respects the relative speed of the first touch in either direction', () => {
  for (const dir of [-1, 1]) {
    const from = { x: 34, y: 52 };
    const target = { x: 34, y: 52 + dir * 18 };
    const speed = (along, across = 0, ft = 70, service = 92, pressure = 1) =>
      drivenSpeed(from, { vx: across, vy: dir * along, a: { ft } }, target, 16, service, pressure);
    assert.equal(speed(-5), 16);
    assert.ok(speed(-2) < speed(0));
    assert.ok(speed(0, 7) < speed(0));
    assert.ok(speed(-3, 0, 90) > speed(-3, 0, 60));
    assert.equal(speed(4), 19);
    assert.equal(speed(4, 0, 90, 60), 16);
    assert.equal(speed(4, 0, 90, 92, 0), 16);
    assert.ok(speed(4, 0, 90, 65) < speed(4, 0, 90, 90));
  }
});

test('late tackles depend on reach, relative motion and control on either side', () => {
  for (const dir of [-1, 1]) {
    const w = start({ home, away });
    const p = w.players[9], q = w.players[14];
    Object.assign(p, { x: 34 + dir, y: 50 });
    Object.assign(q, { x: 34, y: 50, vx: 2 * dir, vy: 0 });
    Object.assign(p.a, { ft: 90, dri: 90 });
    Object.assign(q.a, { tac: 80, mar: 60 });
    const edge = (speed, reach = 0.88) =>
      tackleEdge(p, q, { x: 34 + dir * reach, y: 50, vx: speed * dir, vy: 0 });
    const loss = () => edge(2) - edge(7);
    const late = loss();
    assert.ok(late > 0);
    assert.equal(edge(-3), edge(2));
    assert.equal(edge(7, 0.4), edge(2, 0.4));
    q.a.mar = 95;
    assert.ok(loss() < late);
    q.a.mar = 60;
    p.a.ft = 55;
    assert.ok(loss() < late);
    const moving = edge(7);
    q.vx = 0;
    assert.equal(edge(5), moving);
  }
});
