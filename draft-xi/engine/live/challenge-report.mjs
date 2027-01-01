import { fixture, duelStart } from './squads.mjs';
import { start, step } from './play.mjs';
const [home, away] = fixture();
for (const [role, key] of [['attack','str'], ['attack','dri'], ['defence','tac'], ['defence','ft']]) {
  for (const rating of [55, 90]) {
    const counts = { tackle: 0, spill: 0, evade: 0, foul: 0, noContact: 0 };
    for (let seed = 1; seed <= 100; seed++) {
      for (const speed of [3, 6, 9, 10]) {
        const w = duelStart(start({ home, away, seed }));
        const p = w.owner, q = w.players[12];
        Object.assign(q, { x: p.x, y: p.y + 1.29, vy: -2 });
        Object.assign(p.a, { str: 75, dri: 75, pac: 75 });
        Object.assign(q.a, { str: 75, tac: 75, ft: 75 });
        (role === 'attack' ? p : q).a[key] = rating;
        w.ball.vy = speed;
        step(w);
        const event = w.events[0]?.kind;
        if (event === 'deflect') counts.spill++;
        else if (event in counts) counts[event]++;
        else if (!event) counts.noContact++;
        else throw Error(event);
      }
    }
    console.log(role, key, rating, counts);
  }
}
