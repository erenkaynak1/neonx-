import {
  fixture,
  wingTrial,
  restartStart,
  finishStart,
  reboundStart,
  aerialStart,
  foulStart,
  duelStart,
  comboStart,
  wideStart,
  spaceStart,
  switchStart,
} from './squads.mjs';
import { start, step } from './play.mjs';
import { HZ } from './physics.mjs';
import { createRenderer } from '../../ui/mac/cizim.mjs';
import { PLANLAR, planTaktik, kisaAd } from '../../ui/ortak.mjs';
const [home, away] = fixture();
const query = new URLSearchParams(location.search);
const skillLab = query.get('test') === 'crossing';
if (skillLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Orta kalitesi';
  document.querySelector('header small').textContent = 'Kanat oyunu　 /　 Aynı pozisyon　 /　 ½ hız';
}
const restartLab = query.get('test') === 'restart';
const continuous = restartLab || (!query.has('test') && !query.has('touch') && !query.has('overlap'));
const duration = continuous ? 180 : 30;
if (restartLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Son temas';
  document.querySelector('header small').textContent = 'Aynı top　 /　 Farklı karar';
}
const foulLab = query.get('test') === 'foul';
if (foulLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Hakem kararı';
  document.querySelector('header small').textContent = 'Aynı müdahale　 /　 4 metre fark';
}
const aerialLab = query.get('test') === 'aerial';
if (aerialLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Hava topu';
  document.querySelector('header small').textContent = 'Sarı · Forvet　 Beyaz · Stoper　 /　 ½ hız';
}
const reboundLab = query.get('test') === 'rebound';
if (reboundLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 İkinci top';
  document.querySelector('header small').textContent = 'Sarı · Kanat oyuncusu　 Beyaz · Stoper　 /　 ½ hız';
}
const keeperLab = query.get('test') === 'keeper';
if (keeperLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Karşı karşıya';
  document.querySelector('header small').textContent = 'Aynı vuruş　 /　 Bitiricilik 85　 /　 ⅕ hız';
}
const duel = query.get('test') === 'duel';
if (duel) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Bire bir';
  document.querySelector('header small').textContent = 'Sarı · Hücumcu　 Beyaz · Savunmacı　 /　 ⅓ hız';
}
const combo = query.get('test') === 'combo';
if (combo) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Verkaç';
  document.querySelector('header small').textContent = 'Sarı halka · İlk pası veren oyuncu　 /　 ½ hız';
}
const switchLab = query.get('test') === 'switch';
if (switchLab) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Yön değiştirme';
  document.querySelector('header small').textContent =
    'Sarı halka · Sol kanadı kapatan savunmacı　 /　 ½ hız';
}
const space = query.get('test') === 'space';
if (space) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Boş alan ve pas kararı';
  document.querySelector('header small').textContent = 'Sarı halka · Yeri değişen tek savunmacı　 /　 ½ hız';
}
const overlap = query.get('test') === 'overlap';
if (overlap) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 Bek bindirmesi';
  document.querySelector('header small').textContent =
    'Sarı halka · Pedro Porro　 /　 Beyaz halka · Rico Lewis　 /　 ½ hız';
}
const compareTouch = query.get('test') === 'touch';
if (compareTouch) {
  document.querySelector('strong').innerHTML = '<b>NEON XI</b>　 /　 İlk dokunuş';
  document.querySelector('header small').textContent =
    'Zaïre-Emery · Sadece ilk kontrol puanı değişiyor · ½ hız';
}
let seed = Number(query.get('seed')) || (skillLab ? 122 : aerialLab ? 19 : foulLab ? 5 : 1),
  paused = false,
  tick = 0;
const words = {
  doubleTouch: 'Çift dokunuş',
  kickoff: 'Başlama vuruşu',
  throwIn: 'Taç',
  goalKick: 'Aut',
  corner: 'Korner',
  indirect: 'Endirekt serbest vuruş',
  foul: 'Faul',
  yellow: 'Sarı kart',
  red: 'Kırmızı kart',
  penalty: 'Penaltı',
  freeKick: 'Serbest vuruş',
  abandoned: 'Maç tatil edildi',
  header: 'Kafa vuruşu',
  clearance: 'Kafayla uzaklaştırdı',
  nod: 'Kafayla indirdi',
  takeOn: 'Vücut çalımı',
  beat: 'Rakibini geçti',
  contained: 'Geçiş yolu kapandı',
  duelLost: 'Topu kaybetti',
  parry: 'Topu çeldi',
  bar: 'Üst direkten döndü',
  post: 'Direkten döndü',
  goal: 'Gol',
  out: 'Top dışarıda',
  offside: 'Ofsayt',
  tackle: 'Topu kaptı',
  pass: 'Pas',
  receive: 'Kontrol',
  intercept: 'Araya girdi',
  keeper: 'Kaleci kontrol etti',
  shot: 'Şut',
  deflect: 'Sekti',
  heavy: 'İlk dokunuşta topu açtı',
  loose: 'Top kontrolünden çıktı',
  evade: 'Baskıdan çıktı',
};
function panel(el, index) {
  const select = el.querySelector('select');
  for (const [id, label] of PLANLAR) select.add(new Option(label, id));
  select.value = index ? 'kanat' : 'dengeli';
  if (
    skillLab ||
    restartLab ||
    foulLab ||
    aerialLab ||
    reboundLab ||
    keeperLab ||
    compareTouch ||
    space ||
    switchLab ||
    combo ||
    duel
  ) {
    select.value = skillLab ? 'kanat' : combo ? 'tikitaka' : 'dengeli';
    select.hidden = true;
    const label = document.createElement('b');
    label.textContent = skillLab
      ? 'Orta  ' + (index ? 90 : 60) + ' / 100'
      : restartLab
        ? index
          ? 'Son temas · Hücum'
          : 'Son temas · Savunma'
        : foulLab
          ? index
            ? 'Ceza sahası içi'
            : 'Ceza sahası dışı'
          : aerialLab
            ? index
              ? 'Stoper forvete yakın'
              : 'Stoper kanada açılmış'
            : reboundLab
              ? index
                ? 'Stoper 3 m daha genişte'
                : 'Stoper merkezde'
              : keeperLab
                ? 'Refleks ' + (index ? 95 : 45) + ' / 100'
                : duel
                  ? 'Top sürme ' + (index ? 95 : 72) + ' / 100'
                  : combo
                    ? index
                      ? 'Dönüş yolu kapalı'
                      : 'Dönüş yolu açık'
                    : switchLab
                      ? index
                        ? 'Ters kanat kapalı'
                        : 'Ters kanat açık'
                      : space
                        ? index
                          ? 'Merkez kapalı'
                          : 'Merkez açık'
                        : 'İlk kontrol  ' + (index ? 92 : 40) + ' / 100';
    select.after(label);
  }
  select.onchange = reset;
  const view = { bodies: [[], []], ball: { trail: [] }, time: 0, minute: 0 };
  let w;
  const short = (id) => kisaAd(w.players[id]);
  const info = {
    score: [0, 0],
    dim: 0,
    get focus() {
      if (overlap) return null;
      if (!compareTouch) return null;
      return { x: view.ball.x, y: view.ball.y, z: 1.7 };
    },
    name: ([s, i]) => short(s * 11 + i),
    number: (s, i) => String([1, 3, 5, 4, 2, 6, 10, 8, 11, 9, 7][i]),
    get ctl() {
      return { windup: !!w?.action };
    },
  };
  const canvas = el.querySelector('canvas');
  const renderer = createRenderer(canvas, view, info);
  // Developer-only highlights, never feed screen coordinates back into the simulation.
  function markers() {
    const ctx = canvas.getContext('2d');
    ctx.save();
    for (const [i, color] of aerialLab || reboundLab
      ? [
          [aerialLab ? 9 : 8, '#ffdb40'],
          [3, '#fff'],
        ]
      : duel
        ? [
            [10, '#ffdb40'],
            [1, '#fff'],
          ]
        : combo
          ? [[6, '#ffdb40']]
          : switchLab
            ? [[4, '#ffdb40']]
            : space
              ? [[3, '#ffdb40']]
              : [
                  [4, '#ffdb40'],
                  [5, '#fff'],
                ]) {
      if (w.players[i].sentOff || w.players[11 + i].sentOff) continue;
      const q = renderer.toScreen(
        view.bodies[
          ((aerialLab || reboundLab) && i === 3) || space || switchLab || (duel && i === 1) ? 1 : 0
        ][i],
      );
      ctx.beginPath();
      ctx.arc(q.x, q.y, Math.max(7, canvas.clientHeight * 0.022), 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
  return {
    init() {
      w = start({
        home,
        away,
        seed,
        continuous,
        tacticHome: planTaktik(select.value),
        tacticAway: planTaktik('dengeli'),
      });
      if (skillLab) wingTrial(w, seed, index ? 90 : 60);
      if (restartLab) restartStart(w, !!index);
      if (foulLab) foulStart(w, !!index);
      if (aerialLab) aerialStart(w, index ? 36 : 41);
      if (reboundLab) reboundStart(w, !!index);
      if (keeperLab) {
        finishStart(w, 34);
        w.owner.a.fin = 85;
        w.players[11].a.ref = index ? 95 : 45;
      }
      if (duel) {
        duelStart(w);
        w.owner.a.dri = index ? 95 : 72;
      }
      if (combo) comboStart(w, !!index);
      if (switchLab) switchStart(w, !!index);
      if (space) spaceStart(w, !!index);
      if (overlap) wideStart(w);
      if (compareTouch) w.players[6].a.ft = index ? 92 : 40;
      info.score = [0, 0];
    },
    draw(n) {
      while (w.tick < n && !w.ended) step(w);
      view.time = w.tick / HZ;
      view.bodies = [0, 1].map((side) =>
        w.players.slice(side * 11, side * 11 + 11).map((p) =>
          p.sentOff
            ? null
            : {
                ...p,
                x: p.x / 0.68,
                y: p.y / 1.05,
                px: p.prevX / 0.68 || p.x / 0.68,
                py: p.prevY / 1.05 || p.y / 1.05,
                vx: p.vx / 0.68,
                vy: p.vy / 1.05,
                state: p.jump ? 'jump' : p.kick > w.tick ? 'kick' : '',
                stateT: p.jump
                  ? 0.55 * (1 - (w.tick - p.jump.start) / (2 * HZ * p.jump.rise))
                  : Math.max(0, p.kick - w.tick) / HZ,
              },
        ),
      );
      const b = w.ball,
        x = b.x / 0.68,
        y = b.y / 1.05;
      Object.assign(view.ball, {
        x,
        y,
        z: b.z,
        px: x,
        py: y,
        pz: b.z,
        vx: b.vx / 0.68,
        vy: b.vy / 1.05,
        owner: w.owner ? [w.owner.s, w.owner.id % 11] : null,
      });
      const e = w.events.at(-1);
      info.score = w.score;
      renderer.draw(1);
      if (aerialLab || reboundLab || overlap || space || switchLab || combo || duel) markers();
      el.querySelector('output').textContent =
        (continuous ? w.score.join(' – ') + '　' : '') + view.time.toFixed(1) + ' sn';
      el.querySelector('p').textContent = !e
        ? overlap
          ? 'Baku · Sağ kanatta topla ilerliyor'
          : 'Hücum başlangıcı'
        : (e.player == null ? '' : short(e.player) + ' · ') +
          (e.restart
            ? words[e.restart]
            : e.pattern === 'oneTwo'
              ? 'Verkaç pası'
              : e.pattern === 'thirdMan'
                ? 'Üçüncü adama pas'
                : e.pattern === 'reset'
                  ? 'Geri oynadı'
                  : e.switchBonus > 0
                    ? 'Yön değiştirdi'
                    : e.cross
                      ? 'Orta'
                      : e.through
                        ? 'Ara pası'
                        : words[e.kind]) +
          (e.to == null ? '' : ' → ' + short(e.to));
      if (w.restart) {
        const r = w.restart;
        const line = el.querySelector('p');
        line.textContent =
          (r.kind === 'kickoff'
            ? 'Gol · '
            : r.kind === 'indirect'
              ? r.reason === 'doubleTouch'
                ? 'Çift dokunuş · '
                : 'Ofsayt · '
              : '') +
          words[r.kind] +
          ' · ' +
          short(r.taker.id);
        if (r.card) {
          const tag = document.createElement('span');
          tag.style.color = r.card === 'red' ? '#ff665a' : '#ffda46';
          tag.textContent = '　▮ ' + words[r.card] + ' · ' + short(e.offender);
          line.append(tag);
        }
      }
      return !!w.ended;
    },
  };
}
const panels = [...document.querySelectorAll('article')].map(panel);
const pause = document.querySelector('#pause');
function stop(value) {
  paused = value;
  pause.textContent = paused ? 'Oynat' : 'Duraklat';
}
let finished = false;
function draw(n) {
  finished = panels.map((p) => p.draw(n)).every(Boolean) || n >= duration * HZ;
  if (finished) stop(true);
}
function reset() {
  for (const p of panels) p.init();
  tick = 0;
  stop(false);
  draw(0);
  document.querySelector('#seed').textContent = 'Deneme ' + seed + ' · En çok ' + duration + ' sn';
}
pause.onclick = () => (finished ? reset() : stop(!paused));
document.querySelector('#again').onclick = reset;
document.querySelector('#next').onclick = () => {
  seed++;
  reset();
};
reset();
let last = performance.now();
function frame(now) {
  if (!paused) {
    tick = Math.min(
      duration * HZ,
      tick +
        (Math.min(100, now - last) * HZ) /
          (foulLab
            ? 1500
            : keeperLab
              ? 5000
              : duel
                ? 3000
                : skillLab ||
                    aerialLab ||
                    reboundLab ||
                    compareTouch ||
                    overlap ||
                    space ||
                    switchLab ||
                    combo
                  ? 2000
                  : 1000),
    );
    draw(Math.floor(tick));
  }
  last = now;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
