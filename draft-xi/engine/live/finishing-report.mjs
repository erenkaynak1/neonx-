import { fixture, finishStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
function game(seed, ref, fin, x = 36, y = 89, d = 3) {
  const w = finishStart(
    start({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
    x,
    y,
    d,
  );
  w.players[11].a.ref = ref;
  w.owner.a.fin = fin;
  return w;
}
// First shot only. Treat a frame strike as a separate outcome even if it later goes in.
for (const fin of [55, 75, 95])
  for (const ref of [45, 75, 95]) {
    const totals = { goal: 0, parry: 0, keeper: 0, post: 0, bar: 0, out: 0, other: 0 };
    for (const x of [28, 34, 40])
      for (const y of [88, 91, 94])
        for (let seed = 1; seed <= 16; seed++) {
          const w = game(seed, ref, fin, x, y);
          while (!w.ended && w.tick < 150 && w.events.length < 2) step(w);
          const kind = w.events[0]?.kind === 'shot' ? w.events[1]?.kind : null;
          totals[Object.hasOwn(totals, kind) ? kind : 'other']++;
        }
    console.log({ fin, ref, ...totals });
  }
