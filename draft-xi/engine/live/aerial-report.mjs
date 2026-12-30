import { fixture, aerialStart, wideStart } from './squads.mjs';
import { start, play } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
const [home, away] = fixture();
// Remove the scripted delivery and vary the marker and winger starting points.
const counts = {};
for (let seed = 1; seed <= 96; seed++) {
  const w = aerialStart(
    start({ home, away, seed, tacticHome: planTaktik('kanat'), tacticAway: planTaktik('dengeli') }),
  );
  w.action = null;
  w.next = 1;
  w.players[14].x = 34 + (seed % 10);
  w.owner.y = w.ball.y = 83 + (seed % 12);
  play(w, 6);
  for (const e of w.events) {
    const k = e.cross ? 'cross' : e.kind;
    counts[k] = (counts[k] || 0) + 1;
  }
}
console.log({ trials: 96, counts });

const firstTouches = {};
for (let seed = 1; seed <= 96; seed++) {
  const w = wideStart(
    start({ home, away, seed, tacticHome: planTaktik('kanat'), tacticAway: planTaktik('dengeli') }),
  );
  play(w, 8);
  const key = w.events[1]?.kind ?? 'none';
  firstTouches[key] = (firstTouches[key] ?? 0) + 1;
}
console.log({ wideTrials: 96, firstTouches });
