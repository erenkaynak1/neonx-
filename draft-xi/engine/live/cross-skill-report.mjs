import { fixture, aerialStart } from './squads.mjs';
import { start, step } from './play.mjs';
const [home, away] = fixture();
const rows = {};
for (const [id,key] of [[10,'cro'],[9,'posn'],[9,'hed'],[14,'mar']]) for (const rating of [60,90]) {
  const r = rows[key + rating] = { crosses:0, headers:0, cleared:0, goals:0 };
  for (let seed=1; seed<=12; seed++) for (const x of [34,36,38,40,42]) for (const y of [84,89,94]) {
    const w = aerialStart(start({home,away,seed}), x);
    w.ball.y = w.owner.y = y;
    w.players[id].a[key] = rating;
    if (key === 'cro') w.action.skill = rating;
    while (!w.ended && w.tick < 240 && w.events.length < 3) step(w);
    if (!w.events[0]?.cross) throw Error('missing delivery');
    r.crosses++;
    if (w.events[1]?.kind === 'clearance') r.cleared++;
    if (w.events[1]?.kind !== 'header') continue;
    r.headers++;
    if (w.events[2]?.kind === 'goal') r.goals++;
  }
}
console.table(rows);
