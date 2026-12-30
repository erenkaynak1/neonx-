import { fixture } from './squads.mjs';
import { start, step } from './play.mjs';
import { planTaktik } from '../../ui/ortak.mjs';
import { dist } from './physics.mjs';
const [home, away] = fixture();
for (const plan of ['dengeli', 'kanat', 'tikitaka', 'kontra']) {
  let frames = 0,
    close = 0,
    allRun = 0,
    tri = 0,
    press = 0,
    cover = 0,
    overlap = 0,
    events = {},
    shots = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const w = start({ home, away, seed, tacticHome: planTaktik(plan) });
    for (let i = 0; i < 1800 && !w.ended; i++) {
      step(w);
      if (w.tick % 10 || w.owner?.s !== 0 || w.ball.y < 45) continue;
      frames++;
      const ps = w.teams[0].filter((p) => p !== w.owner && !p.gk);
      if (ps.some((p, i) => ps.slice(i + 1).some((q) => dist(p.goal, q.goal) < 5))) close++;
      if (ps.filter((p) => p.goal.job === 'run').length >= 3) allRun++;
      const near = ps.filter((p) => dist(p, w.ball) < 19 && dist(p, w.ball) > 4);
      if (
        near.some((p, i) =>
          near
            .slice(i + 1)
            .some(
              (q) =>
                Math.abs((p.x - w.ball.x) * (q.y - w.ball.y) - (p.y - w.ball.y) * (q.x - w.ball.x)) >
                dist(p, w.ball) * dist(q, w.ball) * 0.6,
            ),
        )
      )
        tri++;
      if (ps.some((p) => p.goal.job === 'overlap')) overlap++;
      if (w.teams[1].some((p) => p.goal.job === 'press')) {
        press++;
        if (w.teams[1].some((p) => p.goal.job === 'cover' && p.y > w.ball.y && dist(p, w.ball) < 11))
          cover++;
      }
    }
    for (let e of w.events) {
      events[e.kind] = (events[e.kind] || 0) + 1;
      if (e.kind === 'shot' && e.player < 11) shots++;
    }
  }
  console.log(plan, {
    frames,
    close,
    allRun,
    tri,
    overlap,
    cover,
    press,
    shots,
    offsides: events.offside || 0,
  });
}
