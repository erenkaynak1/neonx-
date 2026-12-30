import { fixture, foulStart } from './squads.mjs';
import { start, play } from './play.mjs';
const [home, away] = fixture();
for (const tackling of ['careful', 'normal', 'hard']) {
  const stats = {};
  for (let seed = 1; seed <= 96; seed++) {
    const w = foulStart(start({ home, away, seed }));
    w.tactics[1].tackling = tackling;
    play(w, 1);
    for (const e of w.events) stats[e.kind] = (stats[e.kind] ?? 0) + 1;
  }
  console.log(tackling, stats);
}
