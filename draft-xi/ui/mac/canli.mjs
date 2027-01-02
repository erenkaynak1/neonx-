import { session } from '../../engine/live/session.mjs';
import { HZ } from '../../engine/live/physics.mjs';
import { createRenderer } from './cizim.mjs?v=20270102-1d34';
import { kisaAdlar } from '../ortak.mjs?v=9';
import { playCrowdReaction, playMatchSound } from './ses.mjs?v=20270102-1d34';

const words = {
  kickoff: 'Başlama vuruşu',
  shot: 'Şut',
  header: 'Kafa vuruşu',
  beat: 'Rakibini geçti',
  keeper: 'Kurtarış',
  parry: 'Topu çeldi',
  goal: 'Gol!',
  post: 'Direk',
  bar: 'Üst direk',
  corner: 'Korner',
  foul: 'Faul',
  offside: 'Ofsayt',
  red: 'Kırmızı kart',
  yellow: 'Sarı kart',
  penalty: 'Penaltı',
  intercept: 'Pas arası',
  tackle: 'Topu kazandı',
};
export function liveMatch(options, ui) {
  const sim = session(options);
  const { W, w, T } = sim;
  const squads = [options.home, options.away];
  const players = w.players.map((p) => squads[p.s].players[p.slot]);
  const names = kisaAdlar(players);
  const short = (i) => names.get(players[i].id) || players[i].name;
  const M = {
    sim,
    W,
    seed: options.seed,
    short,
    names: squads.map((s) => s.name),
    stats: { T },
    score: [0, 0],
    playing: true,
    speed: 1,
    last: performance.now(),
    acc: 0,
  };
  const $ = (id) => document.getElementById(id);
  const narrow = matchMedia('(max-width:899px) and (orientation:landscape)');
  const renderer = (M.render = createRenderer($('saha'), W, {
    score: w.score,
    dim: 0,
    number: (s, i) => String(ui.numbers[w.players[s * 11 + i].slot] ?? ''),
    name: ([s, i]) => short(s * 11 + i),
    get focus() {
      return { x: W.ball.x, y: W.ball.y, z: narrow.matches ? 1.85 : 1.2 };
    },
    get ctl() {
      return { windup: !!w.action };
    },
  }));
  const goals = (M.goals = []);
  function event(e, p, t, save) {
    if (e.kind === 'keeper' && !save) return;
    const label = words[e.kind];
    if (!label || !p) return;
    const team = e.kind === 'goal' ? e.side : p.s;
    const own = team !== p.s;
    const ev = { p: p.id, team, t, own, type: ['keeper', 'parry'].includes(e.kind) ? 'save' : e.kind };
    if (e.kind === 'goal') goals.push(ev);
    if (M.skipping) return;
    if (e.kind === 'goal') {
      ui.score(ev);
      renderer.react(team, true);
      ui.toast('GOL! · ' + short(p.id));
    }
    if (e.kind === 'red') $(team ? 'krB' : 'krA').textContent += ' 🟥';
    ui.line(ev, { kind: ev.type, text: short(p.id) + ' · ' + label + (own ? ' (K.K.)' : '') });
    playMatchSound(ev);
    playCrowdReaction(ev);
  }
  let lastStats = -1;
  function frame(now) {
    if (M.finished || $('mac').hidden) return;
    const dt = Math.max(0, Math.min(0.1, (now - M.last) / 1000));
    M.last = now;
    if (M.playing && !M.skipping && !document.hidden) {
      M.acc += dt * HZ * M.speed * ui.fast;
      const n = Math.floor(M.acc);
      M.acc -= n;
      if (n) {
        const done = sim.advance(n, event);
        if (W.minute !== M.minute) {
          M.minute = W.minute;
          $('dk').textContent = W.minute + "'";
        }
        if (w.tick - lastStats >= HZ) {
          lastStats = w.tick;
          ui.stats();
        }
        renderer.draw(1);
        if (done) return ui.finish();
      }
    }
    requestAnimationFrame(frame);
  }
  M.run = () => {
    sim.advance(0);
    renderer.resize();
    renderer.draw(1);
    requestAnimationFrame(frame);
  };
  // Bound each skip slice so slower devices still process navigation and paint.
  M.skip = () => {
    if (M.skipping) return;
    M.skipping = true;
    M.playing = false;
    $('oynat').disabled = $('hiz').disabled = $('atla').disabled = true;
    $('atla').textContent = 'HESAPLANIYOR…';
    function chunk() {
      if (M.finished || $('mac').hidden) return;
      const end = performance.now() + 9;
      do {
        if (sim.advance(48, event)) return ui.finish();
      } while (performance.now() < end);
      setTimeout(chunk, 0);
    }
    chunk();
  };
  return M;
}
