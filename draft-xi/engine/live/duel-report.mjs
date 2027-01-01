import { fixture, duelStart } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const game = (seed = 1) =>
  duelStart(
    start({ home, away, seed, tacticHome: planTaktik('dengeli'), tacticAway: planTaktik('dengeli') }),
  );
// Vary initial offset, depth and seed independently of both ratings.
for (const dri of [55, 72, 95])
  for (const tac of [50, 75, 95]) {
    const counts = { beat: 0, duelLost: 0, contained: 0, other: 0, pending: 0 };
    for (let seed = 1; seed <= 12; seed++)
      for (const x of [53.4, 54, 54.6])
        for (const y of [72, 72.5, 73, 74]) {
          const w = game(seed);
          w.owner.a.dri = dri;
          Object.assign(w.players[12], { x, y });
          w.players[12].a.tac = tac;
          for (let i = 0; i < 104 && !w.ended; i++) step(w);
          const result =
            w.events.find((e) => e.player === 10 && e.past !== undefined)?.kind ??
            (w.duel?.attacker === 10 ? 'pending' : 'other');
          counts[result]++;
        }
    console.log(dri, tac, counts);
  }
