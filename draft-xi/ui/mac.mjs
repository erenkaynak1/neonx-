import { matchSoundLevels, playCrowdReaction, playKick, playMatchSound, setCrowdBed, setCrowdTension, unlockMatchSounds } from './mac/ses.mjs?v=20270102-1d34';
// Draft XI — match screen. Layers (see ui/mac/): durum (game state + stats + highlight reel), taktik (tactical engine),
// fizik (players and ball), yonetmen (engine events → actions), cizim (canvas). The match engine computes the whole
// match first; this screen plays its highlights in full with physical movement, and runs the clock between them.
import { HAVUZ, HAVUZ_BY_ID } from '../data/havuz-neon.mjs?v=20261231-neon27';
import { FORMATIONS } from '../engine/formations.mjs?v=3';
import { simulateMatch, ENGINE_VERSION } from '../engine/match.mjs?v=22';
import { createSpiker, dakika as dakikaT, devreAni, saat } from './spiker.mjs?v=6';
import { PLANLAR, planTaktik, hangiPlan, kisaAd, kisaAdlar, etkinGuc, takimKimya, kimyaYuzde } from './ortak.mjs?v=9';
import { connectRoom, reportResult } from './online.mjs?v=20261231-online';
import { odaBilgi, odaAc, turnuvaGorevi } from './oda.mjs?v=20270101-motor10';
import { maçAnalizi } from './analiz.mjs?v=5';
import { buildState, createStats, highlights } from './mac/durum.mjs?v=20270102-1d34';
import { makeBody, makeBall, stepBody, stepBall, separate, DT } from './mac/fizik.mjs?v=20270102-06da';
import { basePositions } from './mac/taktik.mjs?v=20270102-1d34';
import { fromRel } from './mac/saha.mjs?v=2';
import { WIDE, aimCamera, aimFilm, tension } from './mac/kamera.mjs?v=1';
import { createRecorder, filmSpeed } from './mac/tekrar.mjs?v=1';
import { createDirector } from './mac/yonetmen.mjs?v=20270102-1d34';
import { createRenderer } from './mac/cizim.mjs?v=20270102-1d34';
import { liveMatch } from './mac/canli.mjs?v=20270102-1d34';
import { macOzeti } from "./turnuva-ortak.mjs?v=20270101-motor10";

const $ = (id) => document.getElementById(id);
// inside the store app a reload brings the same files back: only an update from the store changes the engine
const UYGULAMADA = location.protocol === 'capacitor:' || (location.hostname === 'localhost' && !location.port); // the store app's own address
const YENILE = UYGULAMADA ? 'Uygulamayı mağazadan güncelle' : 'Sayfayı yenile';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const Q = new URLSearchParams(location.search);
const FAST = Q.has('hizli') ? 12 : 1;                 // test aid: ?hizli plays 12× faster
const RATE = { 1: 1.6, 2: 3.0 };                     // match seconds per real second inside a highlight
const TEXT_RATE = { 1: 60, 2: 120 };                 // commentary only: match seconds per real second (≈ 1.5 min a match)
// viewing modes: commentary only, key moments, long highlights
const MODES = {
  canli: { ad: 'CANLI MOTOR · TEST', alt: 'Kesintisiz 11’e 11, ayrı test sonucu.', sure: '3 dk' },
  spiker: { ad: 'SADECE SPİKER', alt: 'Canlı anlatım ve istatistikler.', sure: '≈ 1,5 dk' },
  onemli: { ad: 'ÖNEMLİ ANLAR', alt: 'Goller ve kritik pozisyonlar.', sure: '≈ 6 dk', budget: 640, lead: 6 },
  uzun: { ad: 'UZUN ÖZET', alt: 'Atakları başından itibaren izle.', sure: '≈ 11 dk', budget: 1250, lead: 10 },
};
let izle = 'onemli';
try { if (MODES[localStorage.getItem('nxDraftIzle')]) izle = localStorage.getItem('nxDraftIzle'); } catch { /* default */ }
if (MODES[Q.get('izle')]) izle = Q.get('izle'); // test aid
const modeButtons = (sel) => Object.entries(MODES).map(([id, m]) => `<button type="button" data-izle="${id}" aria-pressed="${sel === id}"><b>${m.ad}</b><span>${m.alt}</span><small>${m.sure}</small></button>`).join('');
// the pre-match screen's version: an icon, what you get, how long
const MOD_IKON = {
  canli: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8l6 4-6 4z"/></svg>',
  spiker: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6"/></svg>',
  onemli: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  uzun: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/></svg>',
};

const modKartlari = (sel) => Object.entries(MODES).map(([id, m]) => `<button type="button" data-izle="${id}" aria-pressed="${sel === id}" class="mo-mod ${id}">
  <i class="mo-ikon">${MOD_IKON[id] || ''}</i><span class="mo-metin"><b>${m.ad}</b><span>${m.alt}</span></span>
  <span class="mo-sure"><small>${m.sure}</small></span><i class="mo-tik" aria-hidden="true"></i></button>`).join('');
function drawModes() { $('izleSec').innerHTML = modeButtons(izle); }
drawModes();
$('izleSec').addEventListener('click', (e) => { const b = e.target.closest('[data-izle]'); if (!b) return; izle = b.dataset.izle; try { if (izle !== 'canli') localStorage.setItem('nxDraftIzle', izle); } catch { /* ignore */ } drawModes(); });

// ── setup ──────────────────────────────────────────────────────────────────────────────────────────
const clubs = {};
for (const p of HAVUZ) (clubs[p.club] ||= []).push(p);
const bigClubs = Object.keys(clubs).filter((c) => clubs[c].length >= 15).sort((a, b) => a.localeCompare(b, 'tr'));
$('kA').innerHTML = $('kB').innerHTML = bigClubs.map((c) => `<option>${esc(c)}</option>`).join('');
$('pA').innerHTML = $('pB').innerHTML = PLANLAR.map(([id, ad]) => `<option value="${id}">${ad}</option>`).join('');
$('kA').value = bigClubs.includes('Galatasaray') ? 'Galatasaray' : bigClubs[0];
$('kB').value = bigClubs.includes('Fenerbahçe') ? 'Fenerbahçe' : bigClubs[1];
if (Q.get('pA')) $('pA').value = Q.get('pA');
if (Q.get('pB')) $('pB').value = Q.get('pB');
try { $('komik').checked = localStorage.getItem('nxDraftKomik') !== '0'; } catch { /* default on */ }

const lv = (p) => (p.positions.includes('GK') ? p.attrs.ref + p.attrs.gpos + p.attrs.ghd + p.attrs.one
  : p.attrs.fin + p.attrs.dri + p.attrs.sp + p.attrs.vis + p.attrs.tac + p.attrs.mar + p.attrs.pac + p.attrs.str);
function bestXI(club) {
  const used = new Set(), players = {};
  for (const [slot, , m] of FORMATIONS['4-3-3']) {
    let c = clubs[club].filter((p) => !used.has(p.id) && p.positions.includes(m));
    if (!c.length) c = clubs[club].filter((p) => !used.has(p.id) && (m === 'GK') === p.positions.includes('GK'));
    const p = c.sort((a, b) => lv(b) - lv(a))[0]; used.add(p.id); players[slot] = p;
  }
  return { name: club, formation: '4-3-3', players };
}
// the match-up on the pre-match screen: both teams (player portraits), shape, plan, strength and the balance bar.
// Strength includes chemistry (each player's suitability × his chemistry boost, as the engine applies it), and the
// chemistry itself is shown with its boost: a team of 90 with chemistry 2 is weaker than 88 with chemistry 9.6.
function showMatchup(d) {
  $('izlemeVs').innerHTML = eslesme(d);
  window.NEON_SOCIAL?.syncDraftFaces?.();
}
function eslesme(d) {
  const T = (sq) => Math.round(etkinGuc(sq));
  const plan = (t) => { const id = hangiPlan(t || {}); return (PLANLAR.find((x) => x[0] === id) || [null, 'Özel taktik'])[1]; };
  const ga = T(d.home), gb = T(d.away);
  const taraf = (sq, tac, g, cls) => {
    const k = takimKimya(sq.formation, sq.players);
    const owner = sq.portraitOwner || '';
    const avatar = window.NEON_AVATARS.html(sq.avatar || (cls === 'a' ? 'a02' : 'a06'));
    return `<div class="mo-taraf ${cls}"><div class="dx-face" data-draft-owner="${esc(owner)}">${avatar}</div><b>${esc(sq.name)}</b>
      <small>${esc(sq.formation)} · ${esc(plan(tac))}</small><strong>${g}</strong>
      <span class="mo-kim" title="Klasik motor: ${esc(kimyaYuzde(k))}. Canlı test: saha koordinasyonu.">KİMYA <b>${k.toFixed(1).replace('.',',')}</b></span></div>`;
  };
  return `${taraf(d.home,d.tacA,ga,'a')}<span class="mo-x">VS</span>${taraf(d.away,d.tacB,gb,'b')}
    <div class="mo-bar" role="img" aria-label="Klasik motor, kimya dahil takım gücü ${ga} – ${gb}"><span>GÜÇ</span><i style="width:${100*ga/(ga+gb||1)}%"></i></div>`;
}
function fromDraft() {
  if (!Q.has('draft')) return null;
  try {
    const d = JSON.parse(sessionStorage.getItem('draftxi-mac') || 'null');
    if (!d) return null;
    const owner = (t, side) => {
      if (d.online) return side === d.online.me ? 'self' : d.online.opponent || t.portraitUid;
      if (t.bot) return '';
      if (d.turnuva?.oda) return side === d.turnuva.oda.ben ? 'self' : t.uid;
      return d.turnuva || side === 0 ? 'self' : '';
    };
    const sq = (t, side) => ({ name: t.name, avatar: t.avatar, portraitOwner: owner(t, side), formation: t.formation, players: Object.fromEntries(Object.entries(t.slots).map(([s, id]) => [s, HAVUZ_BY_ID[id]])) });
    const home = sq(d.home, 0), away = sq(d.away, 1);
    if (Object.values(home.players).some((p) => !p) || Object.values(away.players).some((p) => !p)) return null;
    return { home, away, tacA: d.home.tactic || planTaktik(d.home.plan), tacB: d.away.tactic || planTaktik(d.away.plan), online: d.online || null, turnuva: d.turnuva || null, seed: d.turnuva?.seed || undefined };
  } catch { return null; }
}
// classic shirt numbers by slot
const NUM = { GK: 1, RB: 2, RWB: 2, LB: 3, LWB: 3, RCB: 4, CB: 5, LCB: 5, DM: 6, LDM: 6, RDM: 8, RW: 7, RM: 7, RCM: 8, CM: 8, ST: 9, LST: 9, RST: 11, LCM: 10, AM: 10, LAM: 10, RAM: 7, LW: 11, LM: 11 };

// ── match ──────────────────────────────────────────────────────────────────────────────────────────
let M = null;
const TWIN = '~2';
const byId = (id) => HAVUZ_BY_ID[String(id).replace(TWIN, '')];
// the stands: a crowd loop while the match plays (paused, hidden or over: silent)
function syncCrowdAudio() {
  setCrowdBed(!!M?.playing && !document.hidden && !$('mac').hidden, matchSoundLevels().master);
}
document.addEventListener('visibilitychange', syncCrowdAudio);
window.addEventListener('pagehide', () => setCrowdBed(false));
window.addEventListener('pageshow', syncCrowdAudio);

function start(given) {
  unlockMatchSounds();
  let home = given?.home || bestXI($('kA').value), away = given?.away || bestXI($('kB').value);
  if (home.name === away.name) away.name += ' (2)';
  // the same player in both teams (a club against itself): give the away copies their own ids, or every event, stat
  // and rating would be booked to one side (possession 0 % – 100 %)
  const homeIds = new Set(Object.values(home.players).map((p) => p.id));
  if (Object.values(away.players).some((p) => homeIds.has(p.id))) away = { ...away, players: Object.fromEntries(Object.entries(away.players).map(([s, p]) => [s, homeIds.has(p.id) ? { ...p, id: p.id + TWIN } : p])) };
  const fixed = Number(Q.get('tohum'));
  const seed = given?.seed || (fixed > 0 ? fixed : (Date.now() % 100000) + 1);   // online: the host's seed, so both phones play the same match
  const options = { home, away, seed, tacticHome: given?.tacA || planTaktik($('pA').value), tacticAway: given?.tacB || planTaktik($('pB').value) };
  if (izle === 'canli' && !given?.online && !given?.turnuva) {
    M?.render?.dispose();
    M = liveMatch(options, { numbers: NUM, score: scoreGoal, toast, line: addLine, stats: renderStats, finish, fast: FAST });
    showMatch();
    $('yari').textContent = 'TEST';
    M.run();
    return;
  }
  const r = simulateMatch({ ...options, frames: true });
  const S = buildState(r);
  // one short name per player for the whole match (commentary, pitch labels, goals, ratings): van Dijk, De Bruyne,
  // Vinícius Jr.; two players of this match with the same surname get their initial (R. García / A. García)
  const ADLAR = kisaAdlar(S.lineup.flat().map((pl) => { const p = byId(pl.id); return p ? { ...p, id: pl.id } : null; }));
  const short = (id) => ADLAR.get(id) || kisaAd(byId(id)) || String(id);
  // world: one physics body per player, starting from the engine's first positions
  const W = {
    lineup: S.lineup, tactic: S.tactic, time: 0, minute: 0, k: 0,
    attrs: S.lineup.map((list) => list.map((pl) => byId(pl.id)?.attrs || {})),   // each player's own decisions use his attributes
    base: S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)),
    bodies: S.lineup.map((list, s) => list.map((pl, i) => {
      const p = byId(pl.id), bp = basePositions(r.teams[s].formation, list)[i].def;
      const q = S.F[0].p[s][i] || fromRel(s, bp.u, Math.min(bp.v * 0.85, 47));   // kick-off shape until the engine places them
      return makeBody({ x: q.x, y: q.y, pac: p?.attrs?.pac ?? 70, age: p?.age ?? 26, gk: pl.mevki === 'GK', posn: p?.attrs?.posn ?? 65, dri: p?.attrs?.dri ?? 65, seed: s * 11 + i + 1 });
    })),
    ball: makeBall(),
  };
  const komik = $('komik').checked;
  try { localStorage.setItem('nxDraftKomik', komik ? '1' : '0'); } catch { /* ignore */ }
  M?.render?.dispose();
  M = { r, S, W, seed, short, ht: devreAni(S.E), names: S.names, stats: createStats(S), spiker: createSpiker(r, short, S.names, { jokes: komik, seed }),
    view: izle, reel: izle === 'spiker' ? [] : highlights(S, { budget: MODES[izle].budget, lead: MODES[izle].lead }), hi: -1, tt: 0, mode: 'cut', cutT: 0, cutFrom: 0, playing: true, speed: 1, score: [0, 0],
    acc: 0, last: performance.now(), dim: 0, recent: [], shown: -1, online: given?.online || null, turnuva: given?.turnuva || null, reported: false,
    rec: createRecorder(), film: null, filmAt: 0, filmNo: 0, goalAt: 0, gerilim: 0, agir: 1 };
  M.render = createRenderer($('saha'), W, {
    score: M.score,
    number: (s, i) => String(NUM[S.lineup[s][i].slot] ?? ''),
    name: ([s, i]) => short(S.lineup[s][i].id),
    get dim() { return M.dim; },
    get ctl() { return M.film?.on ? M.film.ctl : M.dir?.ctl; },
    get flip() { return M.flip; },
    get focus() { return camFocus(); },
  });
  M.dir = createDirector(S, W, { event: (k) => onEvent(k, false), goal: onGoal, cue: onCue, fade: (dur) => { M.fade = { t0: W.time, dur }; }, reshape: () => { W.base = S.lineup.map((list, s) => basePositions(r.teams[s].formation, list)); } });
  showMatch();
  M.render.resize();
  if (izle === 'spiker') { M.mode = 'text'; requestAnimationFrame(loop); return; }
  if (Number(Q.get('an')) > 0) M.hi = Math.min(M.reel.length - 1, Number(Q.get('an'))) - 1; // test aid: ?an=N starts at highlight N
  nextHighlight();
  requestAnimationFrame(loop);
}

function showMatch() {
  $('oynat').disabled = $('hiz').disabled = $('atla').disabled = false;
  $('atla').textContent = 'SONUCA ATLA';
  $('ozet').hidden = $('kutlama').hidden = $('anlik').hidden = true;
  filmUI(false); $('perde').hidden = true;
  $('oynat').setAttribute('aria-label', 'Duraklat');
  document.documentElement.dataset.nxMusic = 'game';
  $('adA').textContent = M.names[0]; $('adB').textContent = M.names[1];
  tabelaSifirla(); $('dk').textContent = "1'"; $('spiker').innerHTML = '';
  $('kur').hidden = true; $('son').hidden = true; $('mac').hidden = false;
  window.NXAds?.watch(true);
  syncCrowdAudio();
  $('oynat').textContent = '❚❚'; $('hiz').textContent = '1x';
  window.__draftMac = M; // inspection aid for tests
  renderStats();
  $('mac').classList.toggle('yalniz-spiker', izle === 'spiker');
  $('mac').classList.toggle('canli-test', !!M.sim);
}

function nextHighlight() {
  M.hi++;
  const h = M.reel[M.hi];
  if (!h) return finish();
  M.mode = 'cut'; M.cutT = 0; M.cutPlayed = false;
  M.cutFrom = M.stats.done >= 0 ? M.S.E[M.stats.done].t : 0;
  M.cutTo = M.S.E[h.a].t;
  for (let k = M.stats.done + 1; k < h.a; k++) onEvent(k, true);
  M.cutDur = M.hi === 0 ? 0.6 : Math.min(1.4, 0.7 + (M.cutTo - M.cutFrom) / 6000);
  $('ozet').hidden = M.hi === 0;
  $('ozet').textContent = M.hi === 0 ? '' : dakika(M.cutTo);
}
// the cut happens while the pitch is darkest: the players are already in the next highlight's positions when it clears
function simulate(real) {
  const mode = M.mode;
  // dead time runs faster — but the game speed eases up and back down (≈0.7 s) instead of jumping ×2.6 at once:
  // the whole pitch suddenly speeding up and slowing down read as players surging and stalling
  M.hiz = M.hiz ?? 1;
  M.hiz += ((M.dir.hurry ? 1.5 : 1) - M.hiz) * (1 - Math.exp(-real / 0.7));
  M.acc += real * RATE[M.speed] * FAST * M.hiz * pace(real);
  let n = 0;
  while (M.acc >= DT && n < 400) {
    M.acc -= DT; n++;
    M.W.time += DT;
    M.dir.step(DT);
    const W = M.W;
    for (const team of W.bodies) for (const b of team) if (b) stepBody(b, DT, W.minute);
    separate(W.bodies, DT, !!M.dir.ctl?.celebrate);
    stepBall(W.ball, DT, ([s, i]) => W.bodies[s][i]);
    if (M.mode !== mode || (mode === 'cut' && !M.cutPlayed)) break;   // a highlight ended inside this frame: the cut takes over
    if (!M.goalAt || W.time < M.goalAt + 1) M.rec.push(W, M.dir.ctl);
    if (M.filmAt && W.time >= M.filmAt) startFilm();
  }
  // a short broadcast cut inside a highlight (a set piece being set up): the picture dips and comes back
  if (M.fade && M.mode === 'play') {
    const u = (M.W.time - M.fade.t0) / M.fade.dur;
    M.dim = u >= 1 ? 0 : Math.min(1, Math.sin(Math.PI * Math.max(0, u)) * 1.7);
    if (u >= 1) { M.fade = null; M.rec.cut(); }
  }
}
// the pace of the picture: a touch quicker while a side builds up, calmer in front of goal, and for the moment a shot is
// in the air it slows right down. The same value (kamera.mjs) brings the crowd up. Only the clock of the screen changes:
// what happens, and in which order, is the engine's
function pace(real) {
  const W = M.W, ctl = M.dir.ctl, g = tension(W, ctl, W.minute, M.score[0] - M.score[1]);
  M.gerilim += (g - M.gerilim) * (1 - Math.exp(-real / (g > M.gerilim ? 0.5 : 1.2)));
  setCrowdTension(M.gerilim);
  const shot = W.ball.state === 'flight' && W.ball.flight?.kind === 'shot' && !ctl?.celebrate && !reduced(), to = shot ? 0.5 : 1;
  M.agir += (to - M.agir) * (1 - Math.exp(-real / (shot ? 0.05 : 0.22)));
  return M.agir * (1.12 - 0.22 * M.gerilim);   // (with the replays a match still takes about as long as the menu says: ≈ 6 and ≈ 11 min)
}

// ── goal replay (mac/tekrar.mjs): after the first seconds of the celebration the picture wipes to the goal in slow motion,
// the match behind it waits; a tap anywhere on the pitch goes back ──
const FILM_AFTER = 4.1, WIPE = 0.26;   // match seconds of celebration first; real seconds to the middle of the wipe
function startFilm() {
  M.filmAt = 0;
  const plan = M.mode === 'play' && M.rec.plan();
  if (!plan) return;
  const f = M.rec.world(M.W);
  f.W.ball.glow = M.goalTeam === 0 ? '#baff18' : '#2fe0ff';
  M.film = { ...f, plan, u: plan.a, t: 0, on: false, out: false, team: M.goalTeam };
  // the badges stand at the end of the pitch away from the goal, so they never cover the finish
  $('filmUst').className = 'film-ust' + (M.goalTeam === 1 ? ' b' : '') + ((M.goalTeam === 0) === !M.flip ? ' alt' : '');
  wipe(M.goalTeam);
}
function stepFilm(real) {
  const F = M.film;
  F.t += real;
  if (!F.on) {                                     // the wipe comes in over the celebration
    simulate(real);
    if (M.film !== F || F.t < WIPE) return;
    F.on = true; F.t = 0; M.filmNo++;
    F.at(F.u); M.render.world(F.W); filmUI(true);
    return;
  }
  const before = F.u;
  F.u = Math.min(F.plan.b, F.u + (real / DT) * filmSpeed(F.plan, F.u) * (M.speed === 2 ? 1.6 : 1));
  if (before < F.plan.shot && F.u >= F.plan.shot) playKick(40, 0.7);
  F.at(F.u);
  if (!F.out && (F.skip || F.u >= F.plan.b)) { F.out = true; F.t = 0; wipe(F.team); }
  if (F.out && F.t >= WIPE) { M.film = null; M.filmNo++; M.render.world(null); filmUI(false); }
}
function filmUI(on) {
  $('filmUst').hidden = $('tekrarGec').hidden = !on;
  if (on) { $('golSerit').hidden = true; clearTimeout(scoreGoal.s); clearTimeout(scoreGoal.s2); }   // its name and minute are on the badge now
}
// a band in the scorer's colour sweeps across; the scene changes while it covers the pitch
function wipe(team) {
  const p = $('perde');
  p.hidden = true; void p.offsetWidth;
  p.className = 'perde' + (team === 1 ? ' b' : ''); p.hidden = false;
  clearTimeout(wipe.h); wipe.h = setTimeout(() => { p.hidden = true; }, WIPE * 2000 + 40);
}
function playHighlight() {
  const h = M.reel[M.hi];
  M.cutPlayed = true; M.fade = null; M.goalAt = M.filmAt = 0;
  M.dir.play(h, () => { onEvent(h.b, false); nextHighlight(); });
  M.rec.cut();
}

// ── events: stats, clock, commentary, on-pitch cues ──
function onEvent(k, silent) {
  if (k <= M.shown) return;
  for (let j = M.shown + 1; j <= k; j++) {
    const ev = M.S.E[j];
    M.stats.add(j);
    if (ev.type === 'half_time') { M.flip = true; $('yari').textContent = 'DEVRE'; }   // teams change ends
    else if (ev.type === 'full_time') { $('yari').textContent = 'MAÇ SONU'; $('tabela').classList.add('bitti'); }
    else if (ev.t > M.ht && $('yari').textContent !== '2. YARI' && $('yari').textContent !== 'MAÇ SONU') $('yari').textContent = '2. YARI';
    if (ev.type === 'foul' && ev.card) $(ev.team === 0 ? 'krA' : 'krB').insertAdjacentHTML('beforeend', `<i class="${ev.card === 'red' ? 'k' : ''}" title="${ev.card === 'red' ? 'Kırmızı kart' : 'Sarı kart'}"></i>`);
    if (ev.team != null) { M.recent.push(M.S.poss[j]); if (M.recent.length > 40) M.recent.shift(); }
    const lines = M.spiker(ev, j).reverse();
    for (const line of lines) if (!(silent || j < k) || line.kind !== 'build') addLine(ev, line);
    if (ev.type === 'goal' && (silent || j < k)) scoreGoal(ev);   // goals passed in a cut still count
    if (!silent && j === k) {
      if (ev.type === 'possession' && ev.how === 'kickoff') {
        if (ev.t < 600 || M.S.E[j - 1]?.type === 'half_time') {
          if (window.NXFX?.hasSound('start')) window.NXFX.playSound('start'); else playMatchSound({ type: 'kickoff' });
        }
      } else {
        const sound = { foul: 'foul', goal: 'goal' }[ev.type];
        if (sound && window.NXFX?.hasSound(sound)) {
          window.NXFX.playSound(sound, { key: M.seed + '|' + j });
          if (ev.type === 'foul' && ev.card) playMatchSound({ type: ev.card });
        } else if (ev.type !== 'save' && ev.type !== 'full_time') playMatchSound(ev);
        playCrowdReaction(ev.type === 'foul' && ev.card ? { type: ev.card } : ev);   // the stands answer
      }
      if (['pass', 'through', 'cross', 'pass_bad', 'clear'].includes(ev.type)) {
        const a = M.S.F[j].b, b = (M.S.F[j + 1] || M.S.F[j]).b;
        M.render.cue({ kind: 'line', a, b, color: ev.team === 0 ? 'rgba(186,255,24,.9)' : 'rgba(47,224,255,.9)', dash: ev.type === 'pass_bad', life: 1.1 });
      }
      if (ev.type === 'miss' || ev.type === 'post' || ev.type === 'save')
        M.render.react(ev.type === 'save' ? 1 - ev.team : ev.team, false);
      if (ev.type === 'aerial') M.render.cue({ kind: 'ring', x: M.W.ball.x, y: M.W.ball.y, color: ev.team === 0 ? '#baff18' : '#2fe0ff', life: 0.6 });
      if (ev.type === 'foul' && ev.card === 'red') toast('KIRMIZI KART', 'red');
      else if (ev.type === 'foul' && ev.card === 'yellow') toast('SARI KART', 'yel');
    }
  }
  M.shown = k;
  const ev = M.S.E[k];
  $('dk').textContent = dakika(ev.t);
  M.W.minute = saat(ev.t, M.ht) / 600;
  const sh = M.recent.length ? M.recent.filter((x) => x === 0).length / M.recent.length : 0.5;
  $('baski').style.width = `${Math.round(sh * 100)}%`;
  if (k % 6 === 0 || silent || M.mode === 'text') renderStats();   // commentary only: the stats are on screen, keep them live
}
// match minute with this match's half-time whistle (0.7: stoppage time 45+2', 90+4')
const dakika = (t) => dakikaT(t, M?.ht ?? 27000);
/** goal list suffix: penalty (P), own goal (K.K.) */
const golEk = (ev) => (ev.own ? ' (K.K.)' : ev.shotType === 'pen' ? ' (P)' : '');
// where the camera looks (mac/kamera.mjs); `snap` changes when the scene does, so it starts there instead of travelling
function camFocus() {
  if (!M || reduced()) return null;
  if (M.film?.on) return { ...aimFilm(M.film.W.ball, M.film.plan, M.film.team, M.render.view), snap: M.filmNo };
  if (M.mode === 'cut' && !M.cutPlayed) return M.aim;   // going dark: the picture stays where it is
  const ctl = M.dir?.ctl;
  // Keep the close-up through the finish, then let the crowd enter the shot during the celebration.
  const crowd = ctl?.celebrate && M.W.time - M.goalViewStart >= 1.25;
  const next = M.S.E[M.W.k + 1]?.type, now = M.S.E[M.W.k]?.type;
  return (M.aim = { ...(crowd ? WIDE : aimCamera(M.W, ctl, now === 'shot' || next === 'shot')), snap: M.filmNo });
}
function scoreGoal(ev) {
  if (M.scored?.has(ev.t + ':' + ev.p)) return;
  (M.scored ||= new Set()).add(ev.t + ':' + ev.p);
  M.score[ev.team]++;
  skorYaz(ev.team, M.score[ev.team], true);
  // the scorer goes under his team's name; the board sweeps in his team's colour and a ribbon drops under it
  const gl = $(ev.team === 0 ? 'glA' : 'glB');
  gl.querySelectorAll('i.yeni').forEach((x) => x.classList.remove('yeni'));
  gl.insertAdjacentHTML('beforeend', `${gl.children.length ? ' · ' : ''}<i class="yeni">${esc(M.short(ev.p))} ${dakika(ev.t)}${golEk(ev)}</i>`);
  const tb = $('tabela');
  tb.classList.remove('gol-a', 'gol-b'); void tb.offsetWidth; tb.classList.add(ev.team === 0 ? 'gol-a' : 'gol-b');
  clearTimeout(scoreGoal.h); scoreGoal.h = setTimeout(() => tb.classList.remove('gol-a', 'gol-b'), 1700);
  if (!$('mac').hidden) {
    // after the big GOL! on the pitch: a ribbon with the scorer, the minute and the new score
    const sr = $('golSerit'), wait = reduced() ? 900 : 2300 / FAST;
    clearTimeout(scoreGoal.s); clearTimeout(scoreGoal.s2); sr.hidden = true;
    scoreGoal.s2 = setTimeout(() => {
      $('golSeritAd').textContent = `${M.short(ev.p)} ${dakika(ev.t)}${golEk(ev)} · ${M.score[0]} – ${M.score[1]}`;
      sr.className = 'gol-serit' + (ev.team === 1 ? ' b' : ''); sr.hidden = false;
      scoreGoal.s = setTimeout(() => { sr.classList.add('cik'); setTimeout(() => { sr.hidden = true; }, 420); }, reduced() ? 1800 : 3200 / FAST);
    }, wait);
  }
}
// a digit rolls in when the score changes
function skorYaz(side, n, anim) {
  const el = $(side === 0 ? 'sA' : 'sB');
  el.innerHTML = `<b>${n}</b>`;
  if (anim) { el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); }
}
function tabelaSifirla() {
  skorYaz(0, 0, false); skorYaz(1, 0, false);
  for (const id of ['glA', 'glB', 'krA', 'krB']) $(id).innerHTML = '';
  $('yari').textContent = '1. YARI';
  $('tabela').className = 'tabela';
  $('golSerit').hidden = true;
}
function onGoal(k) {
  onEvent(k, false);
  const ev = M.S.E[k];
  scoreGoal(ev);
  M.goalViewStart = M.W.time;
  M.goalTeam = ev.team;
  if (M.mode === 'play' && !reduced() && FAST === 1) { M.goalAt = M.W.time; M.filmAt = M.goalAt + FILM_AFTER; }
  M.render.react(ev.team, true);
  renderStats();
  $('kutlamaAd').textContent = `${M.short(ev.p)} · ${M.names[ev.team]}`;
  $('tekrarAd').textContent = `${M.short(ev.p)} ${dakika(ev.t)}${golEk(ev)}`;
  $('kutlama').className = 'kutlama' + (ev.team === 1 ? ' b' : '');
  $('kutlama').hidden = false;
  try { navigator.vibrate?.([60, 40, 60]); } catch { /* ignore */ }
  setTimeout(() => { $('kutlama').hidden = true; }, reduced() ? 900 : 2200 / FAST);
}
function onCue(c) {
  if (c.kind === 'duel') { M.render.cue({ kind: 'ring', x: M.W.ball.x, y: M.W.ball.y, color: c.team === 0 ? '#baff18' : '#2fe0ff', life: 0.6 }); return; }
  if (c.kind === 'save') toast('KURTARIŞ!');
  else if (c.kind === 'shot') { if (c.head) playKick(20, 0.8); else window.NXFX?.playSound('shot'); }
  else if (c.kind === 'kick') playKick(c.far);
  else if (c.kind === 'post') { window.NXFX?.playSound('post'); toast('DİREK!'); }
  else if (c.kind === 'offside') toast('OFSAYT', 'yel');
  else if (c.kind === 'oline') M.render.cue({ kind: 'oline', y: c.y, life: 2.2 });
  else if (c.kind === 'block') toast('BLOK!');
  else if (c.kind === 'net') M.render.cue({ kind: 'net', x: M.W.ball.x, y: M.W.ball.y, life: 1.4 });
  else if (c.kind === 'whistle' && !c.card) toast('FAUL');
}
function toast(text, tone = '') {
  if (reduced()) return;
  const t = $('anlik');
  $('ozet').hidden = true;   // the big minute of the cut and the banner never stand on top of each other
  t.textContent = text; t.className = 'anlik ' + tone; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 1200 / FAST);
}
function addLine(ev, { kind, text }) {
  const li = document.createElement('li');
  li.className = kind + (kind === 'goal' && ev.team === 1 ? ' b' : '');
  li.innerHTML = `<time>${dakika(ev.t)}</time><span>${esc(text)}</span>`;
  $('spiker').prepend(li);
  while ($('spiker').children.length > 80) $('spiker').lastElementChild.remove();
}

// ── loop: fixed physics steps, rendering at the display rate ──
function loop(now) {
  if (!M || $('mac').hidden) return;
  const real = Math.min(0.1, (now - M.last) / 1000);
  M.last = now;
  if (M.playing && M.mode === 'text') {
    // commentary only: the clock runs, every event is told as it happens
    M.tt += real * TEXT_RATE[M.speed] * FAST;
    const E = M.S.E;
    let k = M.shown + 1;
    while (k < E.length && E[k].t / 10 <= M.tt) {
      if (E[k].type === 'goal') onGoal(k); else onEvent(k, false);
      k++;
    }
    if (M.mode === 'text') $('dk').textContent = dakika(Math.min(M.tt * 10, E[E.length - 1].t));
    if (k >= E.length) { finish(); return; }
    requestAnimationFrame(loop);
    return;
  }
  if (M.playing) {
    if (M.mode === 'cut') {
      M.cutT += real * FAST;
      const u = Math.min(1, M.cutT / M.cutDur);
      // fully dark while the scene changes (the switch is never seen), then the new move is already under way
      M.dim = M.hi === 0 ? 0 : Math.min(1, Math.sin(Math.PI * u) * 1.5);
      $('dk').textContent = dakika(M.cutFrom + (M.cutTo - M.cutFrom) * u);
      if (!M.cutPlayed && (u >= 0.5 || M.hi === 0)) playHighlight();
      else if (M.cutPlayed) simulate(real);
      if (u >= 1 && M.mode === 'cut') { M.dim = 0; M.mode = 'play'; $('ozet').hidden = true; }
    } else if (M.film) stepFilm(real);
    else simulate(real);
  }
  if (M.mode !== 'text') M.render.draw(M.film?.on ? 1 : M.mode === 'play' || M.cutPlayed ? Math.min(1, M.acc / DT) : 1);
  requestAnimationFrame(loop);
}

// ── stats ──────────────────────────────────────────────────────────────────────────────────────────
// short labels for the narrow stats column on phones
const reportButtons = document.querySelectorAll('.son-sec button');
function showReport(id) {
  for (const button of reportButtons) {
    const panel = button.getAttribute('aria-controls');
    button.setAttribute('aria-pressed', String(panel === id));
    $(panel).classList.toggle('secili', panel === id);
  }
}
for (const button of reportButtons) {
  button.addEventListener('click', () => showReport(button.getAttribute('aria-controls')));
}

const KISA = { 'Topla oynama': 'Top %', 'İsabetli şut': 'İsabetli', 'Pas isabeti': 'Pas %', 'Başarılı çalım': 'Çalım', 'Top kazanma': 'Kazanma', 'Kurtarış': 'Kurtarış' };
function statRows(T) {
  const p = T[0].possession + T[1].possession || 1;
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
  const rows = [
    ['Topla oynama', `${Math.round((T[0].possession / p) * 100)}%`, `${Math.round((T[1].possession / p) * 100)}%`, T[0].possession, T[1].possession],
    ['Şut', T[0].shots, T[1].shots], ['İsabetli şut', T[0].onTarget, T[1].onTarget],
    ['Pas', T[0].passes, T[1].passes], ['Pas isabeti', pct(T[0].passesOk, T[0].passes), pct(T[1].passesOk, T[1].passes), ...T.map(t => t.passes ? Math.round(100 * t.passesOk / t.passes) : 0)],
    ['Başarılı çalım', T[0].dribbles, T[1].dribbles], ['Top kazanma', T[0].wins, T[1].wins],
    ['Kurtarış', T[0].saves, T[1].saves], ['Korner', T[0].corners, T[1].corners], ['Ofsayt', T[0].offsides, T[1].offsides],
    ['Faul', T[0].fouls, T[1].fouls], ['Kart', T[0].yellows + T[0].reds, T[1].yellows + T[1].reds],
  ];
  return rows.map(([ad, a, b, va = a, vb = b]) => {
    const t = (Number(va) || 0) + (Number(vb) || 0) || 1;
    return `<div class="st"><span>${a}</span><em><i class="uzun">${ad}</i><i class="kisa">${KISA[ad] || ad}</i></em><span>${b}</span><div class="bar"><i style="width:${((Number(va) || 0) / t) * 100}%"></i><u style="width:${((Number(vb) || 0) / t) * 100}%"></u></div></div>`;
  }).join('');
}
const renderStats = () => { $('ist').innerHTML = statRows(M.stats.T); };

function classicResult() {
  if (M.turnuva?.oda) {   // party tournament: the room holds the official result; note that this phone has watched it
    const o = odaBilgi(), k = `${o?.code}:${o?.match}:${M.turnuva.oda.tur}`;
    try { const l = JSON.parse(sessionStorage.getItem('draftxi-oda-izlendi') || '[]'); if (!l.includes(k)) { l.push(k); sessionStorage.setItem('draftxi-oda-izlendi', JSON.stringify(l)); } } catch { /* the bracket shows the score anyway */ }
  } else if (M.turnuva && !M.turnuva.izle && !M.reported) {   // tournament: hand the score and a summary to the bracket page (it settles a draw on penalties); a replay reports nothing
    M.reported = true;
    try { sessionStorage.setItem('draftxi-turnuva-sonuc', JSON.stringify({ ...M.turnuva, skor: M.r.score, ozet: macOzeti(M.r) })); } catch { /* the bracket page replays the match from its seed */ }
  }
  if (M.online && !M.reported) { M.reported = true; const me = M.online.me; reportResult(M.online, M.r.score[me], M.r.score[1 - me]); }
  M.stats.add(M.S.E.length - 1);
  for (let k = M.shown + 1; k < M.S.E.length; k++) if (M.S.E[k].type === 'goal') scoreGoal(M.S.E[k]);
  const r = M.r, P = M.stats.P;
  // post-match analysis: cause → effect from the engine's own numbers and both tactics
  try {
    const an = maçAnalizi(r, M.names, (id) => M.short(id)), ikon = { iyi: '✓', kotu: '✕', not: '•' };
    $('sonAnaliz').innerHTML = `<h3>MAÇ ANALİZİ</h3><p class="an-baslik">${esc(an.baslik)}</p><div class="an-grid">${an.taraf.map((list, s) => `<div class="an-taraf ${s ? 'b' : 'a'}"><b>${esc(M.names[s])}</b>
      ${list.length ? `<ul>${list.map((x) => `<li class="${x.ton}"><i aria-hidden="true">${ikon[x.ton]}</i><span>${esc(x.metin)}</span></li>`).join('')}</ul>` : '<p class="an-bos">Planın belirgin bir artısı ya da eksisi öne çıkmadı.</p>'}</div>`).join('')}</div>`;
  } catch (e) { console.warn('analiz', e); $('sonAnaliz').innerHTML = '<p>Maç analizi hazırlanamadı.</p>'; }
  const all = r.ratings.flatMap((list, side) => list.map((x) => ({ ...x, side }))).sort((a, b) => b.rating - a.rating);
  const line = (x) => { const s = P[x.id] || {}; const bits = [s.goals ? `${s.goals} gol` : '', s.assists ? `${s.assists} asist` : '', s.shots ? `${s.shots} şut` : '', s.passes ? `pas %${Math.round(((s.passesOk || 0) / s.passes) * 100)}` : '', s.wins ? `${s.wins} top kazanma` : '', s.saves ? `${s.saves} kurtarış` : ''].filter(Boolean).join(' · '); return bits; };
  // players: the man of the match on top, then both teams side by side, one compact row each (best first); the
  // numbers behind a rating open on a tap (22 two-line rows one under the other ran the page a screen long)
  const mevkiOf = (side, id) => { const pl = M.S.lineup[side].find((x) => x.id === id); return pl?.mevki0 || pl?.mevki || ''; };   // his own position (not the one a red card moved him to)
  const sinif = (r) => { const v = Math.round(r * 10) / 10; return v >= 8 ? "p1" : v >= 7 ? "p2" : v >= 6 ? "p3" : "p4"; };   // the colour of the number shown
  const motm = all.find((x) => x.id === r.motm.id);
  const satir = (x) => { const d = line(x); return `<li><details${d ? '' : ' class="bos"'}><summary><i class="mv">${esc(mevkiOf(x.side, x.id))}</i><span class="ad">${x.id === r.motm.id ? '★ ' : ''}${esc(M.short(x.id))}</span><b class="${sinif(x.rating)}">${x.rating.toFixed(1)}</b></summary>${d ? `<small>${esc(d)}</small>` : ''}</details></li>`; };
  const takim = (side) => `<div class="pt ${side ? 'b' : 'a'}"><h3>${esc(M.names[side])}</h3><ol>${all.filter((x) => x.side === side).map(satir).join('')}</ol></div>`;
  $('sonPuan').innerHTML = `<h2>OYUNCULAR</h2>${motm ? `<div class="motm-kart ${motm.side ? 'b' : 'a'}"><span class="etiket">★ MAÇIN OYUNCUSU</span><b class="ad">${esc(M.short(motm.id))}</b><span class="tk">${esc(M.names[motm.side])} · ${esc(mevkiOf(motm.side, motm.id))}</span><small>${esc(line(motm))}</small><strong>${motm.rating.toFixed(1)}</strong></div>` : ''}<div class="puan-iki">${takim(0)}${takim(1)}</div>`;
}

function finish() {
  if (!M || M.finished) return;
  M.finished = true;
  M.playing = false; M.film = null;
  syncCrowdAudio();
  if (M.sim) {
    const goals = M.goals.map(e => '<li>' + esc(M.names[e.team]) + ' · ' + esc(M.short(e.p)) + ' ' + dakika(e.t) + golEk(e) + '</li>');
    $('sonAnaliz').textContent = 'Canlı motor · 3 dakikalık test maçı';
    $('sonPuan').innerHTML = '<h2>GOLLER</h2>' + (goals.length ? '<ul>' + goals.join('') + '</ul>' : '<p>Gol olmadı.</p>');
    M.score = [...M.sim.w.score];
    M.r = { score: M.score };
  } else {
    classicResult();
  }
  const r = M.r;
  $('sonSkor').innerHTML = `<span class="a">${esc(M.names[0])}</span><strong>${r.score[0]} <i>–</i> ${r.score[1]}</strong><span class="b">${esc(M.names[1])}</span>`;
  showReport('sonAnaliz');
  $('sonIst').innerHTML = `<h2>İSTATİSTİKLER</h2><div class="son-legend"><span class="a">${esc(M.names[0])}</span><span class="b">${esc(M.names[1])}</span></div>${statRows(M.stats.T)}`;
  document.querySelector('[aria-controls="sonPuan"]').textContent = M.sim ? 'Goller' : 'Oyuncular';
  window.NXAds?.watch(false);
  $('mac').hidden = true; $('son').hidden = false;
  const match = M, fx = window.NXFX;
  const whistle = fx?.hasSound('finish')
    ? fx.playSound('finish', { key: 'full-time|' + M.seed + '|' + M.names.join('|') })
    : (playMatchSound({ type: 'full_time' }), Promise.resolve(0.76));
  playCrowdReaction({ type: 'full_time' });
  if (r.score[0] !== r.score[1] && fx) {
    whistle.then((duration) => {
      setTimeout(() => {
        if (M === match && !$('son').hidden) fx.winnerSound(match);
      }, (duration || 0) * 1000);
    });
  }
  window.scrollTo(0, 0);
}

// ── controls ───────────────────────────────────────────────────────────────────────────────────────
$('basla').addEventListener('click', () => start());
$('oynat').addEventListener('click', () => { M.playing = !M.playing; M.last = performance.now(); $('oynat').textContent = M.playing ? '❚❚' : '▶'; $('oynat').setAttribute('aria-label', M.playing ? 'Duraklat' : 'Oynat'); });
$('hiz').addEventListener('click', () => { M.speed = M.speed === 1 ? 2 : 1; $('hiz').textContent = `${M.speed}x`; });
$('oynat').addEventListener('click', () => { unlockMatchSounds(); syncCrowdAudio(); });
$('atla').addEventListener('click', () => M?.sim ? M.skip() : finish());
$('tekrarGec').addEventListener('click', () => { if (M?.film) M.film.skip = true; });
$('istAc').addEventListener('click', () => { const open = $('istPanel').classList.toggle('acik'); $('istAc').setAttribute('aria-expanded', String(open)); renderStats(); });
$('tekrarOyna').addEventListener('click', () => {
  if (Q.has('draft')) { location.href = M?.turnuva?.oda ? './turnuva.html?oda=1' : M?.turnuva ? './turnuva.html' : M?.online ? '../index.html' : './draft.html'; return; }
  M?.render?.dispose();
  $('son').hidden = true; $('kur').hidden = false; M = null;
});
// coming from the draft: ask how to watch, then kick off
{
  const d = fromDraft();
  if (d) {
    if (d.online || d.turnuva) {
      delete MODES.canli;
      if (izle === 'canli') izle = 'onemli';
    }
    $('tekrarOyna').textContent = d.turnuva ? 'TURNUVAYA DÖN' : 'YENİ DRAFT';
    // against the bot or on one phone: the same two XIs again (a new seed), or back to the tactics screen first
    // (it keeps the tactics just played); online and tournament matches are one-off
    if (!d.online && !d.turnuva) {
      $('rovans').hidden = $('taktikDon').hidden = false; $('tekrarOyna').classList.add('ikincil');
      $('rovans').addEventListener('click', () => { const t = fromDraft(); if (t) start({ ...t, seed: (Date.now() % 100000) + 1 }); });
      $('taktikDon').addEventListener('click', () => { location.href = './taktik.html'; });
    }
    // online: both tactics and one seed are agreed through the room first (host decides), then each phone plays the
    // same match from the deterministic engine at its own pace
    let hazir = !d.online, secilen = null;
    const basla = () => { if (!hazir || !secilen) return; secilen = null; $('izleme').hidden = true; start({ ...d, seed: d.seed }); };
    if (d.online) {
      const o = d.online, me = o.me, myTac = me === 0 ? d.tacA : d.tacB;
      const durum = (t) => { $('izlemeDurum').hidden = !t; $('izlemeDurum').textContent = t || ''; };
      durum('Rakibin taktiğini bitirmesi bekleniyor…');
      let other = null, gitti = false, farkli = false;
      const room = connectRoom(o, {
        onOpen() { if (me === 1) { const yolla = () => { if (hazir || farkli) return; room.send({ c: 'tac', tac: myTac, v: ENGINE_VERSION }); setTimeout(yolla, 3000); }; yolla(); } },
        onData(m) {
          // 0.6: both phones play the match from the same seed with their own engine: a phone still on a cached older
          // engine would play a different match. Each message carries the engine version; a mismatch stops the start
          if ((m.c === 'tac' || m.c === 'go' || m.c === 'ver') && m.v !== ENGINE_VERSION) {
            if (!farkli) { farkli = true; durum(`Rakibin oyunu farklı bir sürümde. ${YENILE}; rakibin de oyununu güncellesin. Sonra yeniden eşleşin.`); room.send({ c: 'ver', v: ENGINE_VERSION }); }
            return;
          }
          if (me === 0 && m.c === 'tac' && m.tac && typeof m.tac === 'object') {
            other = m.tac;
            if (!d.seed) d.seed = (Date.now() % 100000) + 1;
            d.tacB = other;
            room.send({ c: 'go', seed: d.seed, tacA: d.tacA, tacB: d.tacB, v: ENGINE_VERSION });
            hazir = true; showMatchup(d); durum(''); basla();
          } else if (me === 1 && m.c === 'go' && Number(m.seed) > 0 && !hazir) {
            d.seed = Number(m.seed); d.tacA = m.tacA; d.tacB = m.tacB;
            hazir = true; showMatchup(d); durum(''); basla();
          }
        },
        onLost(t) { bitir(`${t} Ana menüden yeniden deneyebilirsin.`); },
      });
      // nobody waits for ever: the guest gives up after five minutes (connectRoom), the host had no limit
      function bitir(t) { if (hazir || gitti) return; gitti = true; durum(t); $('macBaslat').hidden = true; $('macBaslat').insertAdjacentHTML('afterend', '<a class="go" href="../index.html">ANA MENÜ</a>'); }
      if (me === 0) setTimeout(() => bitir('Rakibin maça gelmedi. Ana menüden yeni bir maç arayabilirsin.'), 300000);
      window.addEventListener('pagehide', () => room.close());
      $('tekrarOyna').textContent = 'ANA MENÜ'; $('sonLink').hidden = true;
    }
    if (d.turnuva?.oda && !d.turnuva.oda.izle) {
      const o = d.turnuva.oda, info = odaBilgi(), durum = (t) => { $('izlemeDurum').hidden = !t; $('izlemeDurum').textContent = t || ''; };
      hazir = false; durum('Taktiğin turnuva odasına gönderiliyor…');
      let raw = null; try { raw = JSON.parse(sessionStorage.getItem('draftxi-mac') || 'null'); } catch { raw = null; }
      const benim = o.ben === 0 ? raw?.home : raw?.away;
      const sq = (t, dz) => ({ name: t.name, avatar: t.avatar, formation: dz?.formation || t.formation, players: Object.fromEntries(Object.entries(dz?.slots || t.slots).map(([sl, id]) => [sl, HAVUZ_BY_ID[id]])) });
      (async () => {
        if (!info || !benim) { durum('Turnuva bilgisi bulunamadı. Turnuvaya dönüp yeniden dene.'); return; }
        const api = await odaAc(info);
        await api.katil(info.name).catch(() => {});
        const ok = await api.tak(o.tur, o.g[o.ben], { tactic: benim.tactic || planTaktik(benim.plan || 'dengeli'), plan: benim.plan || 'ozel', formation: benim.formation, slots: benim.slots }).catch(() => false);
        if (!ok) durum('Süre dolduğu için bu maça dengeli planla çıktın. Rakip bekleniyor…');
        else durum('Rakibin taktiğini bitirmesi bekleniyor…');
        let oda = null;
        setInterval(() => { if (oda) turnuvaGorevi(api, info, oda); }, 10000);
        api.izle((room) => {
          oda = room; turnuvaGorevi(api, info, room);
          const r = room?.res?.[o.tur]?.[o.j];
          if (!r || hazir || !raw) return;
          d.home = sq(raw.home, r.diz?.[0]); d.away = sq(raw.away, r.diz?.[1]);
          if (Array.isArray(r.tak)) { d.tacA = r.tak[0]; d.tacB = r.tak[1]; }
          // the result was played on another phone: with another engine version this replay would be another match
          if (r.v && r.v !== ENGINE_VERSION) { durum(`Bu maç oyunun başka bir sürümüyle oynandı. ${YENILE}, sonra turnuvaya dön.`); api.kapat(); return; }
          hazir = true; durum(''); api.kapat(); basla();
        });
      })().catch((e) => durum(`${e?.message || 'Turnuva odasına bağlanılamadı.'} Turnuvaya dönüp yeniden dene.`));
    }
    if (Q.get('izle') && !d.online && !d.turnuva?.oda) start(d);
    else {
      $('kur').hidden = true; $('izleme').hidden = false;
      $('izlemeAlt').textContent = `${d.home.name} – ${d.away.name}`;
      $('izleBuyuk').innerHTML = modKartlari(izle);
      showMatchup(d);
      if (d.online || d.turnuva) $('izleme').querySelector('.dx-top a').hidden = true;
      if (d.turnuva) $('izlemeUst').textContent = d.turnuva.oda ? 'PARTİ TURNUVASI · MAÇ ÖNÜ' : 'TURNUVA · MAÇ ÖNÜ';
      else if (d.online) $('izlemeUst').textContent = 'ONLINE MAÇ · MAÇ ÖNÜ';
      $('izleBuyuk').addEventListener('click', (e) => {
        const b = e.target.closest('[data-izle]'); if (!b) return;
        izle = b.dataset.izle; try { if (izle !== 'canli') localStorage.setItem('nxDraftIzle', izle); } catch { /* ignore */ }
        $('izleBuyuk').querySelectorAll('[data-izle]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      });
      $('macBaslat').addEventListener('click', () => {
        unlockMatchSounds();
        secilen = izle;
        $('macBaslat').disabled = true;
        if (!hazir) {
          $('macBaslat').textContent = 'RAKİP BEKLENİYOR…';
          $('izleBuyuk').querySelectorAll('button').forEach(x => { x.disabled = true; });
        }
        basla();
      });
    }
  }
}

// first screen is set: show the page (see the dx-hazir guard in the page's <head>)
document.documentElement.classList.add('dx-hazir');
