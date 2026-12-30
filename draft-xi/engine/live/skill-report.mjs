// Identical geometry and seeds at both ratings. Isolate execution from
// selection by committing the kick, except in the perception trial.
import { fixture, aerialStart, finishStart, spaceStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { shotPlan } from './finishing.mjs';
import { passSkill, shotSkill } from './technique.mjs';
import { scan } from './perception.mjs';
import { decide } from './intent.mjs';
import { dist } from './physics.mjs';
import assert from 'node:assert/strict';

const [home, away] = fixture();
for (const key of ['sp', 'lp', 'vis', 'cro', 'hed', 'fin', 'lon']) {
  for (const rating of [55, 90]) {
    const outcomes = {};
    let seen = 0, chosen = 0, received = 0, headers = 0, goals = 0, error = 0;
    for (let i = 0; i < 96; i++) {
      const w = start({ home, away, seed: 1 + Math.floor(i / 3) });
      if (key === 'vis') {
        spaceStart(w, false);
        const p = w.owner;
        p.a.vis = rating;
        p.face = Math.atan2(17, -10) - (0.9 + i / 96);
        scan(w, p);
        if (p.memory[9]) seen++;
        if (decide(w, p).to === 9) chosen++;
        continue;
      }
      if (key === 'cro' || key === 'hed') {
        aerialStart(w, [34, 37, 40][i % 3]);
        if (key === 'cro') w.owner.a.cro = w.action.skill = rating;
        else w.players[9].a.hed = rating;
      } else if (key === 'fin' || key === 'lon') {
        finishStart(w, [30, 34, 38][i % 3], key === 'fin' ? 92 : 81);
        const p = w.owner;
        p.a[key] = rating;
        const skill = shotSkill(p.a, Math.hypot(34 - p.x, 105 - p.y));
        w.action = { kind: 'shot', ...shotPlan(p, w.teams[1].map((q) => ({ ...q, age: 0 })), skill, 0), skill, pressure: 0, at: 1 };
      } else {
        spaceStart(w, false);
        const p = w.owner, q = w.players[9];
        if (key === 'lp') { p.y = 55; w.ball.y = 55.48; }
        p.a[key] = rating;
        q.x = [38, 44, 50][i % 3];
        q.y = p.y + (key === 'sp' ? 14 : 30);
        const len = dist(p, q);
        w.action = { kind: 'pass', to: 9, x: q.x, y: q.y, runLead: 0,
          speed: 10 + len * 0.32, skill: passSkill(p.a, len), pressure: 0, at: 1 };
      }
      while (!w.ended && w.tick < 240 && w.events.length < 3) step(w);
      const [kick, contact, finish] = w.events;
      const result = contact?.kind ?? "none";
      outcomes[result] = (outcomes[result] ?? 0) + 1;
      assert.ok(kick?.kind === 'pass' || kick?.kind === 'shot');
      error += Math.abs(kick.error) * 180 / Math.PI;
      if (contact?.kind === 'receive' && contact.player === kick.to) received++;
      if (contact?.kind === 'header' && contact.player === kick.to) headers++;
      if (kick.kind === 'shot' ? contact?.kind === 'goal' :
        contact?.kind === 'header' && contact.player === kick.to && finish?.kind === 'goal') goals++;
    }
    console.log(key, rating, JSON.stringify({ seen, chosen, received, headers, goals, degrees: +(error / 96).toFixed(2), outcomes }));
  }
}
