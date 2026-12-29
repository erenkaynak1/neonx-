import { draftWorld, duration } from './draft.mjs';
import { HZ } from './physics.mjs';
import { step } from './play.mjs';
import { project } from './view.mjs';

const fields = {
  pass: 'passes',
  shot: 'shots',
  header: 'shots',
  beat: 'dribbles',
  tackle: 'wins',
  intercept: 'wins',
  corner: 'corners',
  offside: 'offsides',
  foul: 'fouls',
  yellow: 'yellows',
  red: 'reds',
};
function stats() {
  return {
    saves: 0,
    possession: 0,
    passesOk: 0,
    onTarget: 0,
    ...Object.fromEntries(Object.values(fields).map((k) => [k, 0])),
  };
}
export function session(options) {
  const w = draftWorld(options);
  const T = [stats(), stats()],
    W = { bodies: [[], []], ball: { trail: [] }, minute: 0 };
  const end = duration * HZ;
  let cursor = 0,
    pass,
    shot;
  const clock = () => Math.min(53999, Math.floor((54000 * w.tick) / end));
  function consume(e, notify) {
    const p = w.players[e.player],
      s = e.side ?? p?.s;
    const field = fields[e.kind];
    // Take-ons use 'side' for the direction of the feint.
    if (field) T[e.kind === 'corner' ? e.side : p.s][field]++;
    if (e.kind === 'receive' && pass === e.from && p.s === w.players[pass]?.s) T[p.s].passesOk++;
    if (e.kind === 'shot' || e.kind === 'header') shot = p.s;
    const save = (e.kind === 'parry' || e.kind === 'keeper') && shot != null && shot !== p.s;
    if (save) T[p.s].saves++;
    if (['goal', 'parry', 'keeper'].includes(e.kind) && shot != null) {
      if (e.kind === 'goal' ? shot === s : shot !== p.s) T[shot].onTarget++;
      shot = null;
    }
    if (
      [
        'receive',
        'intercept',
        'heavy',
        'out',
        'deflect',
        'offside',
        'tackle',
        'pass',
        'foul',
        'clearance',
        'nod',
        'goal',
        'loose',
      ].includes(e.kind)
    ) {
      pass = null;
      shot = null;
    }
    if (e.kind === 'pass') pass = e.player;
    else if (['shot', 'header', 'keeper', 'parry'].includes(e.kind)) pass = null;
    notify?.(e, p, clock(), save);
  }
  function advance(ticks, notify) {
    const until = Math.min(end, w.tick + ticks);
    while (!w.ended && w.tick < until) {
      if (w.owner) T[w.owner.s].possession++;
      step(w);
      while (cursor < w.events.length) consume(w.events[cursor++], notify);
    }
    project(w, W);
    W.minute = Math.floor(clock() / 600) + 1;
    return !!w.ended || w.tick >= end;
  }
  return { w, W, T, advance, clock, end };
}
