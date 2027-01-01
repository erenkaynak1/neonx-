// Draft XI — draft screen (design doc 16.12): snake order, 11 rounds, whole pool visible with position filter and
// search, every pick must fit an empty position (2.4), formation changeable during the draft, auto pick, bot
// opponent (16.13: easy / medium / hard) or two players on one phone. Ends on the tactics screen.
import { HAVUZ, HAVUZ_BY_ID, canonicalPlayerId, POOL_VERSION } from '../data/havuz-neon.mjs?v=20261231-neon27';
import { autoFromUrl, connectRoom, clearOnline } from './online.mjs?v=20261231-online';
import { FORMATIONS, zonePoint } from '../engine/formations.mjs?v=3';
import { uygun, guc, kimya, MEVKI_GRUP, esc, ATTR_AD, ATTR_KISA, ANA_OZELLIK, kisaAd, kimyaYuzde, yerlesim } from './ortak.mjs?v=9';
import { BOT_ADLARI, kuraCek, secimSirasi, renk, gecerliMi, elendi } from './turnuva-ortak.mjs?v=20270101-motor10';
import { odaBilgiUrl, odaAc, gorevliMi } from './oda.mjs?v=20270101-motor10';
import { metaKur, logDizi, sirala, PICK_SURE as ODA_SURE } from './oda-ortak.mjs?v=20270101-motor10';

const $ = (id) => document.getElementById(id);
const STYLE = { // medium/hard bot: a playing style chosen at the start (16.13) → attributes it values and its plan
  hiz: { keys: ['pac', 'dri'], plan: 'kontra' }, pas: { keys: ['sp', 'vis', 'ft'], plan: 'tikitaka' },
  kanat: { keys: ['cro', 'pac', 'hed'], plan: 'kanat' }, pres: { keys: ['tac', 'str', 'pac'], plan: 'pres' },
};
const FORMS = Object.keys(FORMATIONS);
let S = null;

// ── setup ──
let mod = 'bot', zor = 'orta', boy = 8;   // boy: number of teams in a tournament (4 or 8)
// everyone starts on 4-3-3; the shape is changed in the team panel during the draft (it is not asked up front)
const START_FORM = '4-3-3';
const VARSAYILAN_AD = 'NEON FC';
const adOku = (id) => String($(id)?.value || '').replace(/\s+/g, ' ').trim().slice(0, 16);
// mode list → settings sheet (the shared NEON XI menu: .sgm in side-games/sidegame-skin-v2.css)
function openMode(m) {
  mod = m;
  $('ayarBaslik').textContent = { bot: 'BOTA KARŞI', iki: 'AYNI TELEFON', turnuva: 'TURNUVA' }[m];
  $('zorlukSatiri').hidden = m === 'iki';
  // team names: typed once, kept on the device; the default is a club-like name so commentary lines such as
  // "Korner {takım} takımının" read right (the old default "Senin takımın" did not)
  $('adEtiket').textContent = m === 'iki' ? '1. TAKIMIN ADI' : 'TAKIMININ ADI';
  $('takimAdi').placeholder = m === 'iki' ? 'Oyuncu 1' : VARSAYILAN_AD;
  $('adSatiri2').hidden = m !== 'iki';
  try { $('takimAdi').value = localStorage.getItem('nxDraftAd') || ''; $('takimAdi2').value = localStorage.getItem('nxDraftAd2') || ''; } catch { /* empty */ }
  $('boySatiri').hidden = m !== 'turnuva';
  // a tournament already under way (kept on the device): offer to go back to it instead of starting a new draft
  let devam = null;
  try { devam = m === 'turnuva' ? JSON.parse(localStorage.getItem('draftxi-turnuva') || 'null') : null; } catch { devam = null; }
  // the same check as the tournament page: a save it would refuse (a player no longer in the pool, an old format) is
  // dropped here, and a tournament the player is already out of is not "his" any more (it only waits on bot matches)
  if (devam && !gecerliMi(devam)) { try { localStorage.removeItem('draftxi-turnuva'); } catch { /* ignore */ } devam = null; }
  const surer = !!devam && devam.sampiyon == null && !elendi(devam);
  $('turnuvaDevam').hidden = !surer;
  if (surer) $('turnuvaDevamTur').textContent = ({ 8: 'ÇEYREK FİNAL', 4: 'YARI FİNAL', 2: 'FİNAL' })[devam.teams.length / 2 ** devam.tur] || '';
  $('ayarNot').textContent = m === 'bot' ? 'Bot, draft başında bir oyun tarzı seçer ve ona göre oyuncu toplar. Takımın 4-3-3 ile başlar; dizilişi draft sırasında takım panelinden değiştirebilirsin.'
    : m === 'turnuva' ? 'Sen ve botlar aynı havuzdan yılan sırasıyla seçersiniz; her bot kendi oyun tarzıyla kadro kurar. Sonra eleme usulü turnuva: kendi maçlarını izlersin, diğerleri aynı motorla oynanır. Berabere biten maç penaltılarla biter.'
    : 'Seçim sırası gelen oyuncuya telefonu verin. İki takım da 4-3-3 ile başlar; diziliş draft sırasında değiştirilebilir.';
  $('modlar').hidden = true; $('nasil').hidden = true; $('ayar').hidden = false;
  $('basla').focus({ preventScroll: true });
}
document.querySelectorAll('[data-mod]').forEach((b) => b.addEventListener('click', () => openMode(b.dataset.mod)));
$('geri').addEventListener('click', () => { $('ayar').hidden = true; $('modlar').hidden = false; $('nasil').hidden = false; });
document.querySelectorAll('[data-boy]').forEach((b) => b.addEventListener('click', () => {
  boy = Number(b.dataset.boy);
  document.querySelectorAll('[data-boy]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));
document.querySelectorAll('[data-zor]').forEach((b) => b.addEventListener('click', () => {
  zor = b.dataset.zor;
  document.querySelectorAll('[data-zor]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
}));

function start(o = {}) {
  if (o.oda) return odaStart(o.oda);
  const styleKeys = Object.keys(STYLE), pickStyle = () => styleKeys[Math.floor(Math.random() * styleKeys.length)];
  if (o.names) mod = 'online';
  const ad1 = o.names ? '' : adOku('takimAdi'), ad2Ham = o.names || mod !== 'iki' ? '' : adOku('takimAdi2');
  if (!o.names) try { localStorage.setItem('nxDraftAd', ad1); if (mod === 'iki') localStorage.setItem('nxDraftAd2', ad2Ham); } catch { /* not kept */ }
  const ilk = o.names?.[0] || ad1 || (mod === 'bot' || mod === 'turnuva' ? VARSAYILAN_AD : 'Oyuncu 1');
  const ad2 = ad2Ham && ad2Ham.toLocaleLowerCase('tr') === ilk.toLocaleLowerCase('tr') ? `${ad2Ham} (2)` : ad2Ham;
  const teams = [
    { name: ilk, formation: START_FORM, slots: {} },
    { name: o.names?.[1] || (mod === 'bot' ? `Bot (${{ kolay: 'Kolay', orta: 'Orta', zor: 'Zor' }[zor]})` : ad2 || 'Oyuncu 2'), formation: mod === 'bot' ? FORMS[Math.floor(Math.random() * 6)] : START_FORM, slots: {} },
  ];
  if (mod === 'turnuva') {   // you + (boy-1) bots, each with its own name, shape and style
    const adlar = BOT_ADLARI.filter((x) => x.toLocaleLowerCase('tr') !== ilk.toLocaleLowerCase('tr')).sort(() => Math.random() - 0.5);
    teams.length = 1;
    for (let i = 1; i < boy; i++) teams.push({ name: adlar[i - 1], formation: FORMS[Math.floor(Math.random() * 6)], slots: {} });
  }
  S = {
    mod, zor, pick: 0, selected: null, filter: 'Tümü', query: '', tab: 'havuz',
    teams, style: pickStyle(), styles: teams.map(pickStyle), lastBot: 1,
    taken: new Set(),
  };
  if (mod === 'turnuva') {   // the pick order is drawn first and shown before anyone picks
    S.order = kuraCek(teams.length, (Date.now() % 1000003) + 1);
    $('kur').hidden = true; kuraGoster(); return;
  }
  $('kur').hidden = true; $('draft').hidden = false; S.listeAnim = true;
  render(); botMaybe(); saat();
}
$('basla').addEventListener('click', () => start());
// tournament: the draw of the pick order (a short reveal), then the draft
function kuraGoster() {
  const n = S.teams.length, ad = (t) => esc(t === 0 ? `${S.teams[0].name} (sen)` : S.teams[t].name);
  $('kuraListe').innerHTML = S.order.map((t, i) => `<li class="${t === 0 ? 'sen' : ''}" style="--n:${i};--c:${renk(t)}"><b>${i + 1}</b><span>${ad(t)}</span></li>`).join('');
  const benim = S.order.indexOf(0) + 1;
  $('kuraNot').textContent = `Sen ${benim}. sıradasın. 1. turda 1→${n}, 2. ve 3. turda ${n}→1 seçilir, sonra her tur yön değişir: önce seçenin avantajı 3. turda geri verilir.`;
  $('kura').hidden = false; $('kuraBasla').focus({ preventScroll: true });
}
$('kuraBasla').addEventListener('click', () => {
  $('kura').hidden = true; $('draft').hidden = false; S.listeAnim = true;
  render(); botMaybe(); saat();
});
// ONLINE: the shared NEON XI chooser (play with friends / random opponent) → lobby → back here with ?nxAuto=1
document.querySelector('[data-online]')?.addEventListener('click', () => {
  if (window.NEON_ARCADE_UI?.openChoice) window.NEON_ARCADE_UI.openChoice('draftxi');
  else alert('Online bağlantı yükleniyor, birazdan tekrar dene.');
});
// ARKADAŞLARLA TURNUVA: the party lobby (3–8 friends; the leader picks Draft XI and starts — bots fill the bracket)
document.querySelector('[data-parti]')?.addEventListener('click', () => {
  if (window.NEON_SOCIAL?.open) window.NEON_SOCIAL.open('party');
  else if (window.NEON_ARCADE_UI?.openChoice) window.NEON_ARCADE_UI.openChoice('draftxi');
  else alert('Lobi yükleniyor, birazdan tekrar dene.');
});
// opened from the NEON XI home: ?mod=bot (against the bot) or ?mod=iki (two players on one phone) preselects the mode
{ const want = new URLSearchParams(location.search).get('mod'); if (want === 'bot' || want === 'iki' || want === 'turnuva') openMode(want); }

// ── draft order (snake: 1-2-…-N, N-…-2-1, …) ──
const NT = () => S.teams.length;
const round = () => Math.floor(S.pick / NT());
// tournament: the order drawn by lot, snake with a third-round reversal (secimSirasi); other modes: plain snake
const teamAt = (p) => (S.order ? secimSirasi(S.order, p) : Math.floor(p / NT()) % 2 === 0 ? p % NT() : NT() - 1 - (p % NT()));
const cur = () => teamAt(S.pick);
const isBot = (t) => (S.mod === 'bot' && t === 1) || (S.mod === 'turnuva' && t !== 0);
const mine = (t) => (OT.on ? t === 0 : !NET.on || t === NET.me);   // online: only your own team is yours to pick for (party tournament: yours is 0)
const FINE = typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;   // mouse / trackpad
const tasinabilir = (t) => !NET.on && !OT.on && !isBot(t);   // rearranging placed players on the pitch (offline modes)
const done = () => S.pick >= 11 * NT();
// the second team panel: the opponent (tournament: the bot on the clock, or the last bot that picked)
const ikinci = () => (S.mod !== 'turnuva' ? 1 : cur() !== 0 && !done() ? cur() : S.lastBot);

function emptySlots(t) {
  return FORMATIONS[S.teams[t].formation].filter(([slot]) => !S.teams[t].slots[slot]).map(([slot, , mevki]) => ({ slot, mevki }));
}
/** best empty slot for player p in team t, or null */
function bestSlot(t, p) {
  const fits = emptySlots(t).filter(({ mevki }) => uygun(p, mevki));
  if (!fits.length) return null;
  return fits.sort((a, b) => guc(p, b.mevki) - guc(p, a.mevki))[0];
}

function place(t, id, slot) {
  id=canonicalPlayerId(id); if(!id)return false;
  const p = HAVUZ_BY_ID[id];
  const target = slot ? emptySlots(t).find((x) => x.slot === slot && uygun(p, x.mevki)) : bestSlot(t, p);
  if (!target || S.taken.has(id)) return false;
  S.teams[t].slots[target.slot] = id;
  S.taken.add(id);
  if (t === 0 && S.mod === 'bot') S.lastHumanPick = id;
  S.last = { t, slot: target.slot };
  if (S.mod === 'turnuva' && t !== 0) S.lastBot = t;
  S.selected = null;
  if (!isBot(t) && mine(t)) S.tab = 'havuz';   // after your pick (also after choosing the slot on the pitch) back to the pool
  S.pick++;
  kartKapat();
  bildir(t, p, target);
  if (NET.on && NET.host) NET.send({ c: 'pick', id, slot: target.slot, n: S.pick - 1 });
  try { navigator.vibrate?.(20); } catch { /* ignore */ }
  window.NXFX?.playSound('pick');
  if (done()) return finish();
  render(); botMaybe(); saat();
  return true;
}

// ── formation change during the draft: placed players move to the slots of the new shape where they are strongest
// (an exact assignment; it fails only if the players really cannot all be placed) ──
function changeFormation(t, f) {
  const out = yerlesim(Object.values(S.teams[t].slots).map((id) => HAVUZ_BY_ID[id]), f);
  if (!out) return false;
  S.teams[t].formation = f; S.teams[t].slots = out;
  return true;
}

// ── scoring for bots and auto pick ──
const kadroOf = (t) => Object.fromEntries(Object.entries(S.teams[t].slots).map(([s, id]) => [s, HAVUZ_BY_ID[id]]));
const kimyaSum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
/** how much the team's chemistry (sum over the slots) grows if p goes into slot; base: the current sum if known */
function chemGain(t, p, slot, base = kimyaSum(kimya(S.teams[t].formation, kadroOf(t)))) {
  return kimyaSum(kimya(S.teams[t].formation, { ...kadroOf(t), [slot]: p })) - base;
}
/** "+0,8": a chemistry gain on the 0–10 scale of the full XI (the team panel shows the same scale) */
const kimyaArti = (gain) => `+${(gain / 11).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
function candidates(t) {
  const out = [];
  for (const p of HAVUZ) {
    if (S.taken.has(p.id)) continue;
    const b = bestSlot(t, p);
    if (b) out.push({ p, slot: b.slot, mevki: b.mevki, g: guc(p, b.mevki) });
  }
  return out.sort((a, b) => (b.g - (POS_MEAN[b.mevki] ?? 70)) - (a.g - (POS_MEAN[a.mevki] ?? 70)));
}
function choose(t, level) {
  const cs = candidates(t);
  if (!cs.length) return null;
  if (level === 'kolay') { const top = cs.slice(0, 10); return top[Math.floor(Math.random() * top.length)]; }
  const st = STYLE[S.styles?.[t] || S.style];
  // hard: aim at the opponent's weakest flank (slow full-backs → value pace on the wings). Against one bot the
  // opponent is the other team; in a tournament the bracket is drawn after the draft, so every other team counts
  let paceBias = 0;
  if (level === 'zor') {
    const opps = S.teams.length > 2 ? S.teams.filter((_, i) => i !== t) : [S.teams[1 - t]];
    const backs = opps.flatMap((opp) => FORMATIONS[opp.formation].filter(([s, , m]) => ['LB', 'RB', 'LWB', 'RWB'].includes(m) && opp.slots[s]).map(([s]) => HAVUZ_BY_ID[opp.slots[s]].attrs.pac));
    if (backs.length && backs.reduce((a, b) => a + b, 0) / backs.length < 78) paceBias = 0.25;
  }
  const scored = cs.slice(0, 60).map((c) => {
    const styleV = st.keys.reduce((n, k) => n + (c.p.attrs[k] || 0), 0) / st.keys.length;
    const wing = ['LW', 'RW', 'LM', 'RM'].includes(c.mevki) ? paceBias * c.p.attrs.pac : 0;
    return { ...c, s: c.g + 0.25 * (styleV - 70) + 1.2 * chemGain(t, c.p, c.slot) + wing };
  }).sort((a, b) => b.s - a.s);
  return level === 'orta' ? scored[Math.floor(Math.random() * Math.min(3, scored.length))] : scored[0];
}
function botMaybe() {
  if (OT.on) return;   // party tournament: the duty phone picks for bots (odaGorev)
  if (done() || !isBot(cur())) return;
  setTimeout(() => {
    if (!S || done() || !isBot(cur())) return;
    const t = cur(), c = choose(t, S.zor);
    if (c) place(t, c.p.id, c.slot);
  }, S.mod === 'turnuva' ? 240 : 650);
}

// ── rendering ──
// full pitch markings (own goal at the bottom); non-scaling strokes keep the lines crisp at any panel size
const SAHA_SVG = `<svg class="saha-cizgi" viewBox="0 0 100 130" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<g fill="none" stroke-width="1.2">
<rect x="3" y="3" width="94" height="124" rx="1.2"/><path d="M3 65H97"/><ellipse cx="50" cy="65" rx="13" ry="10"/>
<path d="M24 3v19h52V3M37 3v7h26V3M40 22a12 8 0 0 0 20 0"/><path d="M24 127v-19h52v19M37 127v-7h26v7M40 108a12 8 0 0 1 20 0"/>
<path d="M3 6a3 2.4 0 0 0 3-3M94 3a3 2.4 0 0 0 3 3M3 124a3 2.4 0 0 1 3 3M94 127a3 2.4 0 0 1 3-3"/></g>
<g class="nokta"><ellipse cx="50" cy="65" rx="1" ry=".8"/><ellipse cx="50" cy="15.5" rx=".8" ry=".6"/><ellipse cx="50" cy="114.5" rx=".8" ry=".6"/></g></svg>`;
const FORMA_SVG = '<svg viewBox="0 0 32 30" focusable="false"><path d="M11 2.5 4 5.6 1.5 12.4l5 2 1.4-3.2V28h16.2V11.2l1.4 3.2 5-2L28 5.6 21 2.5c-.6 2.4-2.6 3.8-5 3.8s-4.4-1.4-5-3.8Z"/><path class="yaka" d="M11 2.5c.6 2.4 2.6 3.8 5 3.8s4.4-1.4 5-3.8"/></svg>';
function teamPanel(t) {
  const tm = S.teams[t], cls = t === 0 ? 'a' : 'b';
  const pickOf = S.mod === 'turnuva' ? `<span class="tur-no">${t + 1}/${NT()}</span>` : '';
  const players = Object.fromEntries(Object.entries(tm.slots).map(([s, id]) => [s, HAVUZ_BY_ID[id]]));
  const chem = kimya(tm.formation, players);
  const sel = S.selected && cur() === t ? HAVUZ_BY_ID[S.selected] : null;
  const count = Object.keys(tm.slots).length;
  // chemistry on the scale of a full XI (sum / 11): it grows with every linked pick, and the "+N" tags in the pool add
  // straight onto it; the boost is what the engine gives every attribute of the team
  const avgChemN = kimyaSum(chem) / 11, avgChem = avgChemN.toFixed(1);
  const avgG = count ? Math.round(Object.entries(tm.slots).reduce((n, [s, id]) => n + guc(HAVUZ_BY_ID[id], FORMATIONS[tm.formation].find((x) => x[0] === s)[2]), 0) / count) : 0;
  const canEdit = !isBot(t) && mine(t);
  // formation as lines (GK, then the formation's own numbers, e.g. 4-2-3-1): the template lists slots line by line
  // from the own goal, so cut it into lines of those sizes, left → right inside a line. Rows are flexbox, so cards never overlap.
  const tpl = FORMATIONS[tm.formation];
  const outfield = tpl.filter(([, , m]) => m !== 'GK');
  const lines = [tpl.filter(([, , m]) => m === 'GK')];
  let at = 0;
  for (const n of tm.formation.split('-').map(Number)) {
    lines.push(outfield.slice(at, at + n).map((x) => ({ x, px: zonePoint(x[3]).x })).sort((u, v) => u.px - v.px).map((o) => o.x));
    at += n;
  }
  const card = ([slot, label, mevki]) => {
    const p = players[slot];
    const hedef = !p && sel && uygun(sel, mevki);
    const yeni = S.last && S.last.t === t && S.last.slot === slot;
    const k = chem[slot] ?? 0;
    const tasinir = p && FINE && tasinabilir(t);
    return `<div class="slot sg-${MEVKI_GRUP[mevki] || 'OS'}${p ? ' dolu' : ''}${hedef ? ' hedef' : ''}${yeni ? ' yeni' : ''}" data-slot="${slot}" data-mevki="${mevki}"${tasinir ? ' draggable="true"' : ''}
      ${hedef ? `role="button" tabindex="0" data-yer="${slot}" aria-label="${esc(sel.name)} → ${esc(label)}"` : ''} title="${esc(label)}">
      <span class="forma" aria-hidden="true">${FORMA_SVG}</span><span class="mv">${mevki}</span>${p
        ? `<span class="ad">${esc(kisaAd(p))}</span><span class="kim" style="--k:${k * 10}%" aria-label="Kimya ${k}"><i></i><b>${k}</b></span>`
        : `<span class="ad bos-ad">${hedef ? 'BURAYA' : 'BOŞ'}</span>`}</div>`;
  };
  const slots = lines.slice().reverse().map((ln) => `<div class="hat">${ln.map(card).join('')}</div>`).join('');
  return `<div class="${cls}" style="display:contents">
    <div class="th ${cls}"><b>${esc(tm.name)}</b>${pickOf}${canEdit ? `<select data-dizilis="${t}" aria-label="Diziliş">${FORMS.map((f) => `<option${f === tm.formation ? ' selected' : ''}>${f}</option>`).join('')}</select>` : `<span class="tur-no">${tm.formation}</span>`}</div>
    <div class="ozet"><span class="oz-kadro">Kadro <b>${count}/11</b><i class="oz-bar" style="--p:${Math.round(count / 11 * 100)}%"></i></span><span class="oz-kimya" title="Yakın mevkideki oyuncuların ülke, kulüp, lig ve eski takım bağları. Klasik motor özellik bonusu (10 kimya: ${kimyaYuzde(10)}). Canlı test motorunda kimya pas ve koşu koordinasyonunu etkiler.">Kimya <b>${avgChem}</b><em>${kimyaYuzde(avgChemN)}</em><i class="oz-bar" style="--p:${Math.round(avgChemN * 10)}%"></i></span></div>
    <div class="saha ${cls}" data-takim="${t}">${SAHA_SVG}${slots}</div></div>`;
}

// phone: the squad you are picking for, above the pool (the pitch is on another tab there). A free position is a
// button that filters the pool to its group.
function serit() {
  const st = S.mod === 'iki' ? cur() : NET.on ? NET.me : 0, tm = S.teams[st];
  if (!tm) return '';
  const sira = { KL: 0, DEF: 1, OS: 2, FOR: 3 };
  const yerler = FORMATIONS[tm.formation].slice().sort((u, v) => (sira[MEVKI_GRUP[u[2]]] ?? 9) - (sira[MEVKI_GRUP[v[2]]] ?? 9) || zonePoint(u[3]).x - zonePoint(v[3]).x);
  const n = Object.keys(tm.slots).length;
  return `<p class="serit-bas ${st === 0 ? 'a' : 'b'}"><b>${esc(tm.name)}</b><span>${n}/11 · ${tm.formation}</span></p><div class="serit-yer">${yerler.map(([slot, label, m]) => {
    const p = tm.slots[slot] && HAVUZ_BY_ID[tm.slots[slot]];
    return p ? `<span class="dolu" title="${esc(label)}: ${esc(p.name)}"><b>${m}</b><small>${esc(kisaAd(p))}</small></span>`
      : `<button type="button" data-serit="${MEVKI_GRUP[m] || 'Tümü'}" aria-pressed="${S.filter === MEVKI_GRUP[m]}" aria-label="Boş ${esc(label)}: havuzu ${m} oyuncularına göre süz"><b>${m}</b><small>boş</small></button>`;
  }).join('')}</div>`;
}

const FILTERS = ['Tümü', 'KL', 'DEF', 'OS', 'FOR', 'Uygun'];
// list order: each player against the average of his own main position (keepers' values sit on a higher scale)
const POS_MEAN = (() => { const s = {}; for (const p of HAVUZ) { const m = p.positions[0]; (s[m] ||= []).push(guc(p)); }
  return Object.fromEntries(Object.entries(s).map(([m, v]) => [m, v.reduce((a, b) => a + b, 0) / v.length])); })();
const rankOf = (p) => guc(p) - (POS_MEAN[p.positions[0]] ?? 70);
function poolList() {
  const t = cur(), q = S.query.trim().toLocaleLowerCase('tr');
  let ps = HAVUZ.filter((p) => !S.taken.has(p.id));
  if (q) ps = ps.filter((p) => p.name.toLocaleLowerCase('tr').includes(q) || p.club.toLocaleLowerCase('tr').includes(q));
  if (S.filter === 'Uygun') ps = ps.filter((p) => bestSlot(t, p));
  else if (S.filter !== 'Tümü') ps = ps.filter((p) => p.positions.some((m) => MEVKI_GRUP[m] === S.filter));   // every position he plays, not only the main one
  // chemistry tag: what the player adds to the team on the clock in the slot he would take (only for that team's
  // own picker; the bot's or the opponent's pool is not annotated)
  const etiket = !isBot(t) && mine(t), base = etiket ? kimyaSum(kimya(S.teams[t].formation, kadroOf(t))) : 0;
  ps = ps.map((p) => { const b = bestSlot(t, p); return { p, g: guc(p), r: rankOf(p), fit: !!b, k: etiket && b ? chemGain(t, p, b.slot, base) : 0 }; })
    .sort((a, b) => (b.fit - a.fit) || (S.sirala === 'kimya' && b.k - a.k) || (b.r - a.r));
  // the list shows 150 at a time (all 1947 rows slowed the phone); the rest load on request
  const lim = S.listeLimit || 150, fazla = ps.length - lim; ps = ps.slice(0, lim);
  if (!ps.length) return '<li class="bos">Oyuncu yok.</li>';
  const surukle = FINE && !isBot(t) && mine(t);
  return ps.map(({ p, fit, k }) => `<li class="oy${fit ? '' : ' uymaz'}${S.selected === p.id ? ' secili' : ''}" data-id="${esc(p.id)}" role="button" tabindex="0" aria-disabled="${!fit}"${surukle && fit ? ' draggable="true" title="Sahaya sürükleyebilirsin"' : ''}>
    <span class="g gr-${MEVKI_GRUP[p.positions[0]]}">${p.positions[0]}</span><span class="n"><b>${esc(p.name)}</b><small>${k > 0 ? `<em class="kim-art" aria-label="Kimyana ${kimyaArti(k)}">${kimyaArti(k)} KİMYA</em>` : ''}${esc(p.club)} · ${p.age} · ${p.foot === 'L' ? 'Sol' : 'Sağ'} ayak</small>
    <span class="oz">${(ANA_OZELLIK[p.positions[0]] || []).map((k) => `<span class="${seviye(p.attrs[k])}"><em>${ATTR_KISA[k]}</em>${p.attrs[k]}</span>`).join('')}</span></span>
    ${p.positions.length > 1 ? `<span class="m" aria-label="Diğer mevkileri">${p.positions.slice(1).map((m) => `<i>${m}</i>`).join('')}</span>` : '<span class="m"></span>'}</li>`).join('') + (fazla > 0 ? `<li class="bos daha"><button type="button" class="daha-btn" data-daha>${Math.min(150, fazla)} oyuncu daha göster</button><small>Toplam ${fazla} oyuncu daha var; adıyla ya da kulübüyle de arayabilirsin.</small></li>` : '');
}

const seviye = (v) => (v >= 85 ? 'v1' : v >= 75 ? 'v2' : v >= 65 ? 'v3' : 'v4');

// ── player card: every attribute, where he fits, chemistry links with the team on the clock ──
const GRUPLAR = [['HÜCUM', ['fin', 'lon', 'hed', 'posn']], ['TEKNİK', ['dri', 'ft', 'sp', 'lp', 'cro', 'vis']], ['SAVUNMA', ['tac', 'mar']], ['FİZİK', ['pac', 'str']]];
const GK_GRUPLAR = [['KALECİLİK', ['ref', 'gpos', 'ghd', 'one']], ['OYUN KURMA', ['sp', 'lp', 'ft', 'vis']], ['FİZİK', ['pac', 'str']]];
function kartAc(id) {
  const p = HAVUZ_BY_ID[id]; if (!p || !S) return;
  const t = cur(), tm = S.teams[t], benim = !isBot(t) && mine(t), b = bestSlot(t, p), g = guc(p);
  const bag = Object.entries(tm.slots).map(([, oid]) => HAVUZ_BY_ID[oid]).map((o) => {
    const ortak = [o.nation === p.nation && 'ülke', o.club === p.club && 'kulüp', o.league === p.league && 'lig', (o.former || []).some((c) => c === p.club || (p.former || []).includes(c)) && 'eski takım'].filter(Boolean);
    return ortak.length ? { o, ortak } : null;
  }).filter(Boolean);
  const grup = (p.positions[0] === 'GK' ? GK_GRUPLAR : GRUPLAR).map(([ad, ks]) => `<div class="kg"><h4>${ad}</h4>${ks.map((k, i) => `<div class="kb ${seviye(p.attrs[k])}">
      <span>${ATTR_AD[k]}</span><b>${p.attrs[k]}</b><i style="--w:${p.attrs[k]}%;--d:${i * 40}ms"></i></div>`).join('')}</div>`).join('');
  $('kart').innerHTML = `<div class="kart-ic ${t === 0 ? 'a' : 'b'}" role="dialog" aria-modal="true" aria-labelledby="kartAd">
    <button type="button" class="kart-x" data-kapat aria-label="Kapat">×</button>
    <div class="kart-bas"><span class="kart-g gr-${MEVKI_GRUP[p.positions[0]]}">${p.positions[0]}</span>
      <div><h3 id="kartAd">${esc(p.name)}</h3><p>${esc(p.club)} · ${esc(p.league)}</p>
      <p class="kart-m">${p.positions.map((m) => `<i>${m}</i>`).join('')}<span>${esc(p.nation)} · ${p.age} yaş · ${p.height || '—'} cm · ${p.foot === 'L' ? 'Sol' : 'Sağ'} ayak (zayıf ${p.weakFoot || '—'}/5)</span></p></div></div>
    <div class="kart-gr">${grup}</div>
    <div class="kart-alt">${b ? `<p class="kart-yer">Takımına <b>${b.mevki}</b> olarak girer${(() => { const k = chemGain(t, p, b.slot); return k > 0 ? ` · kimyana <b class="kim-art">${kimyaArti(k)}</b>` : ''; })()}</p>` : `<p class="kart-yer yok">Takımında bu oyuncuya uyan boş yer yok.</p>`}
      ${bag.length ? `<p class="kart-bag">Kimya bağı: ${bag.map(({ o, ortak }) => `<b>${esc(kisaAd(o))}</b> (${ortak.join(', ')})`).join(' · ')}</p>` : ''}
      <button type="button" class="kart-al" data-al="${esc(p.id)}" ${b && benim ? '' : 'disabled'}>${benim ? 'KADROYA AL' : NET.on || OT.on ? 'SIRA RAKİPTE' : 'SIRA BOTTA'}</button></div></div>`;
  clearTimeout(kartZaman); kartZaman = 0;
  // Replace the last human pick once, without adding a turn or changing bot picks.
  if (window.NXAds?.rewards && S.mod === 'bot' && !NET.on && !OT.on && t === 0 &&
      !S.replaced && S.lastHumanPick != null && !S.taken.has(id)) {
    const previous = S.lastHumanPick, draft = S;
    const slot = FORMATIONS[tm.formation].find(([key,,position]) =>
      tm.slots[key] === previous && uygun(p, position));
    if (slot) {
      const swap = document.createElement('button');
      swap.type = 'button'; swap.className = 'kart-al';
      swap.textContent = '▶ Reklam izle · ' + kisaAd(HAVUZ_BY_ID[previous]) + ' yerine al';
      swap.onclick = async event => {
        swap.disabled = true;
        const earned = await window.NXAds.reward(event);
        swap.disabled = false;
        if (!earned || !swap.isConnected || S !== draft || S.replaced || cur() !== 0 ||
            S.taken.has(id) || tm.slots[slot[0]] !== previous || done()) return;
        tm.slots[slot[0]] = id;
        S.taken.delete(previous); S.taken.add(id); S.replaced = true; S.lastHumanPick = id;
        S.last = { t: 0, slot: slot[0] }; S.selected = null; kartKapat(); render();
      };
      $('kart').querySelector('.kart-alt').append(swap);
    }
  }
  $('kart').hidden = false;
  requestAnimationFrame(() => $('kart').classList.add('acik'));
  $('kart').querySelector('.kart-al:not(:disabled), .kart-x')?.focus({ preventScroll: true });
}
// closing slides the card out (200 ms) before hiding it; reopening during that time cancels the hide
let kartZaman = 0;
function kartKapat() {
  const k = $('kart'); if (!k || k.hidden || !k.classList.contains('acik')) return;
  k.classList.remove('acik'); clearTimeout(kartZaman);
  kartZaman = setTimeout(() => { kartZaman = 0; if (!k.classList.contains('acik')) k.hidden = true; }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200);
}

// ── pick banner: who went where (slides in, team colour) ──
let bildirimH = null;
/** a short warning in the same banner (instead of a blocking alert) */
function uyar(text) {
  const el = $('bildirim'); if (!el) return;
  el.className = 'dx-bildirim uyari'; el.innerHTML = `<span>${esc(text)}</span>`;
  el.hidden = false; void el.offsetWidth; el.classList.add('gor');
  clearTimeout(bildirimH); bildirimH = setTimeout(() => { el.classList.remove('gor'); setTimeout(() => { el.hidden = true; }, 260); }, 2600);
}
function bildir(t, p, target) {
  const el = $('bildirim'); if (!el) return;
  el.className = 'dx-bildirim ' + (t === 0 ? 'a' : 'b');
  el.innerHTML = `<b>${target.mevki}</b><span>${esc(p.name)}</span>`;
  el.hidden = false; void el.offsetWidth; el.classList.add('gor');
  clearTimeout(bildirimH); bildirimH = setTimeout(() => { el.classList.remove('gor'); setTimeout(() => { el.hidden = true; }, 260); }, 1500);
}

function render() {
  if (!S) return;
  document.documentElement.dataset.nxMusic = 'game';
  const t = cur();
  const who = S.teams[t].name;
  const siraKey = `${S.pick}:${t}`;
  $('sira').className = 'sira ' + (t === 0 ? 'a' : 'b') + (S.siraKey !== siraKey ? ' gel' : '');
  S.siraKey = siraKey;
  window.NXFX?.turnSound('draft', done() ? null : t, NET.on || OT.on ? mine(t) : t === 0);
  $('sira').innerHTML = done() ? 'Draft tamam' : (isBot(t) || !mine(t)) ? `${esc(who)} seçiyor<span class="dusun" aria-hidden="true"><i></i><i></i><i></i></span><small>${NET.on ? `Rakibin seçiyor<span id="saatEl">${saatYazi()}</span>` : OT.on ? `Sıradaki seçimin: ${siradaki()}<span id="saatEl">${saatYazi()}</span>` : S.mod === 'turnuva' ? `Sıradaki seçimin: ${siradaki()}` : 'Bot düşünüyor'}</small>`
    : `Sıra: ${NET.on || OT.on ? 'SENDE' : esc(who)}<small>${S.bekliyor ? 'Seçimin iletiliyor…' : S.selected ? 'Sahada parlayan yere dokun ya da listeden başka oyuncu seç' : 'Bir oyuncu seç: en uygun boş yere yerleşir'}<span id="saatEl">${saatYazi()}</span></small>`;
  $('turNo').textContent = `Tur ${Math.min(11, round() + 1)}/11`;
  // the draft clock: 11 rounds, the current one in the colour of the team on the clock
  const tur = Math.min(11, round());
  $('ilerleme').className = 'ilerleme ' + (t === 0 ? 'a' : 'b');
  $('ilerleme').setAttribute('aria-valuenow', String(tur));
  $('ilerleme').setAttribute('aria-valuetext', done() ? 'Draft tamam' : `Tur ${tur + 1}/11`);
  $('ilerleme').innerHTML = Array.from({ length: 11 }, (_, i) => `<i class="${i < tur || done() ? 'ok' : i === tur ? 'simdi' : ''}"></i>`).join('');
  $('serit').innerHTML = serit();
  $('otomatik').disabled = done() || isBot(t) || !mine(t) || !!S.bekliyor;
  $('panelA').innerHTML = teamPanel(0);
  $('panelB').innerHTML = teamPanel(ikinci());
  $('cipler').innerHTML = FILTERS.map((f) => `<button type="button" data-filtre="${f}" aria-pressed="${S.filter === f}">${f === 'Uygun' ? 'Boş yerime uyan' : f}</button>`).join('')
    + `<button type="button" data-sirala aria-pressed="${S.sirala === 'kimya'}">Kimyaya göre</button>`;
  $('liste').innerHTML = poolList();
  $('liste').classList.toggle('gir', !!S.listeAnim); S.listeAnim = false;
  // phone tabs: follow the team whose turn it is unless the user is browsing the pool
  document.querySelectorAll('[data-sekme]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sekme === S.tab)));
  $('panelA').classList.toggle('acik', S.tab === 'A');
  $('panelB').classList.toggle('acik', S.tab === 'B');
  $('panelHavuz').classList.toggle('acik', S.tab === 'havuz');
  document.querySelectorAll('[data-sekme="A"]').forEach((b) => { b.textContent = S.teams[0].name; });
  document.querySelectorAll('[data-sekme="B"]').forEach((b) => { b.textContent = S.mod === 'turnuva' ? 'Rakipler' : S.teams[1].name; });
  if (DRAG.kind) hedefleriYak();   // a bot pick re-rendered the pitch mid-drag: keep the drop targets lit
}

// ── interaction ──
$('liste').addEventListener('click', (e) => {
  if (e.target.closest('[data-daha]') && S) { S.listeLimit = (S.listeLimit || 150) + 150; $('liste').innerHTML = poolList(); return; }
  const li = e.target.closest('.oy'); if (!li || !S) return;
  kartAc(li.dataset.id);
});
// "KADROYA AL" on the card: straight in when only one kind of slot fits, else glow the slots on the pitch
function al(id) {
  const t = cur(), p = HAVUZ_BY_ID[id];
  if (!S || isBot(t) || !mine(t) || !bestSlot(t, p)) return;
  const fits = emptySlots(t).filter(({ mevki }) => uygun(p, mevki));
  const kinds = new Set(fits.map((f) => f.mevki));
  if (kinds.size === 1) { sec(t, id); return; }                       // only one kind of slot: place at once
  kartKapat();
  S.selected = id; S.tab = t === 0 ? 'A' : 'B'; render();              // several: let the user choose on the pitch
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-al]')) { al(e.target.closest('[data-al]').dataset.al); return; }
  if (e.target.closest('[data-kapat]') || e.target.id === 'kart') kartKapat();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') kartKapat(); });
$('liste').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest('.oy')) e.target.click(); });
/** a pick made on this phone: offline straight in; online the host applies it, the guest asks the host */
function sec(t, id, slot) {
  if (!mine(t)) return false;
  if (NET.on && !NET.host) { NET.send({ c: 'try', id, slot: slot || null, n: S.pick }); S.selected = null; kartKapat(); bekle(true); return true; }
  if (OT.on) return odaSec(t, id, slot);
  const placed = place(t, id, slot);
  if (placed === false) window.NXFX?.playSound('invalid');
  return placed;
}
document.addEventListener('click', (e) => {
  const y = e.target.closest('[data-yer]'); if (!y || !S?.selected) return;
  sec(cur(), S.selected, y.dataset.yer);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.closest?.('[data-yer]')) e.target.click(); });

// ── drag & drop (mouse / trackpad only; touch keeps tap → card → pitch) ──
// pool row → pitch: drop on a glowing slot, or anywhere on your pitch for the best free slot.
// slot → slot inside your own team: move to a free fitting slot or swap two players (offline modes; online picks
// stay host-authoritative and team layouts are not synced, so rearranging is off there).
const DRAG = { kind: null, id: null, from: null, t: null };
function dragTemizle() {
  document.querySelectorAll('.birak-uygun,.birak-ust,.surukleniyor').forEach((el) => el.classList.remove('birak-uygun', 'birak-ust', 'surukleniyor'));
  document.querySelectorAll('.saha.birak-alan').forEach((el) => el.classList.remove('birak-alan'));
  Object.assign(DRAG, { kind: null, id: null, from: null, t: null });
}
const sahaOf = (t) => document.querySelector(`.saha[data-takim="${t}"]`);
function uygunHedef(el) {
  if (!DRAG.kind || !el) return false;
  const tm = S.teams[DRAG.t], slot = el.dataset.slot, mevki = el.dataset.mevki;
  if (DRAG.kind === 'havuz') return !tm.slots[slot] && uygun(HAVUZ_BY_ID[DRAG.id], mevki);
  if (slot === DRAG.from) return false;
  const p = HAVUZ_BY_ID[tm.slots[DRAG.from]], q = tm.slots[slot] && HAVUZ_BY_ID[tm.slots[slot]];
  const fromM = FORMATIONS[tm.formation].find((x) => x[0] === DRAG.from)[2];
  return uygun(p, mevki) && (!q || uygun(q, fromM));
}
function hedefleriYak() {
  const saha = sahaOf(DRAG.t); if (!saha) return;
  saha.classList.add('birak-alan');
  saha.querySelectorAll('.slot').forEach((el) => { if (uygunHedef(el)) el.classList.add('birak-uygun'); });
}
/** move or swap two slots of one team (formation change already reshuffles freely, so this is within the rules) */
function tasi(t, from, to) {
  const sl = S.teams[t].slots, a = sl[from], b = sl[to];
  if (b) sl[from] = b; else delete sl[from];
  sl[to] = a;
  S.last = { t, slot: to };
  render();
}
document.addEventListener('dragstart', (e) => {
  if (!S) return;
  const li = e.target.closest?.('.oy[draggable="true"]');
  const sl = e.target.closest?.('.slot[draggable="true"]');
  if (li) {
    const t = cur();
    if (isBot(t) || !mine(t) || !bestSlot(t, HAVUZ_BY_ID[li.dataset.id])) { e.preventDefault(); return; }
    Object.assign(DRAG, { kind: 'havuz', id: li.dataset.id, t });
    kartKapat();
  } else if (sl) {
    const t = Number(sl.closest('.saha').dataset.takim);
    Object.assign(DRAG, { kind: 'saha', from: sl.dataset.slot, t });
  } else return;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', DRAG.id || DRAG.from);
  (li || sl).classList.add('surukleniyor');
  requestAnimationFrame(hedefleriYak);
});
document.addEventListener('dragover', (e) => {
  if (!DRAG.kind) return;
  const saha = e.target.closest?.('.saha'); if (!saha || Number(saha.dataset.takim) !== DRAG.t) return;
  const el = e.target.closest('.slot');
  document.querySelectorAll('.birak-ust').forEach((x) => { if (x !== el) x.classList.remove('birak-ust'); });
  if (el ? uygunHedef(el) : DRAG.kind === 'havuz') { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el?.classList.add('birak-ust'); }
});
document.addEventListener('drop', (e) => {
  if (!DRAG.kind) return;
  const saha = e.target.closest?.('.saha'); if (!saha || Number(saha.dataset.takim) !== DRAG.t) { dragTemizle(); return; }
  e.preventDefault();
  const el = e.target.closest('.slot'), d = { ...DRAG };
  dragTemizle();
  if (d.kind === 'havuz' && (d.t !== cur() || done())) return;   // the pick clock ran out mid-drag: that turn is gone
  if (d.kind === 'havuz') sec(d.t, d.id, el && uygun(HAVUZ_BY_ID[d.id], el.dataset.mevki) && !S.teams[d.t].slots[el.dataset.slot] ? el.dataset.slot : undefined);
  else if (el) { Object.assign(DRAG, d); const ok = uygunHedef(el); dragTemizle(); if (ok) tasi(d.t, d.from, el.dataset.slot); }
});
document.addEventListener('dragend', dragTemizle);
document.addEventListener('change', (e) => {
  const sel = e.target.closest('[data-dizilis]'); if (!sel) return;
  const t = Number(sel.dataset.dizilis), old = S.teams[t].formation;
  if (!mine(t)) { sel.value = old; return; }
  if (OT.on) { const f = sel.value; sel.value = old; odaDiz(t, f); return; }
  if (!changeFormation(t, sel.value)) { uyar('Seçtiğin oyuncular bu dizilişe sığmıyor. Başka bir diziliş dene.'); sel.value = old; return; }
  if (NET.on) NET.send({ c: 'form', t, f: sel.value });
  S.last = null; render();
});
$('cipler').addEventListener('click', (e) => {
  if (e.target.closest('[data-sirala]')) { S.sirala = S.sirala === 'kimya' ? 'guc' : 'kimya'; S.listeAnim = true; render(); return; }
  const b = e.target.closest('[data-filtre]'); if (!b) return; S.filter = b.dataset.filtre; S.listeLimit = 150; render();
});
$('serit').addEventListener('click', (e) => {
  const b = e.target.closest('[data-serit]'); if (!b || !S) return;
  S.filter = S.filter === b.dataset.serit ? 'Tümü' : b.dataset.serit; S.listeLimit = 150; S.listeAnim = true; render();
});
$('ara').addEventListener('input', (e) => { S.query = e.target.value; S.listeLimit = 150; $('liste').innerHTML = poolList(); });
document.querySelectorAll('[data-sekme]').forEach((b) => b.addEventListener('click', () => { S.tab = b.dataset.sekme; render(); }));
$('otomatik').addEventListener('click', () => { const t = cur(); if (!mine(t)) return; const c = choose(t, 'orta'); if (c) sec(t, c.p.id, c.slot); });

// tournament: how many picks until your turn
function siradaki() { for (let k = 1; k <= 2 * NT(); k++) { if (teamAt(S.pick + k) === 0) return k === 1 ? 'hemen sonra' : `${k} seçim sonra`; } return '—'; }

// ── end: the tactics screen (bot keeps the plan of its draft style), then the match ──
// Only public portrait keys can arrive from another client.
const publicAvatar = id => /^a(0[1-9]|1[0-6])$/.test(String(id)) ? String(id) : '';
function myAvatar() {
  const social = window.NEON_SOCIAL, id = social?.profile?.avatar;
  return social?.profileUid ? window.NEON_AVATARS.resolve(id, social.profileUid) : publicAvatar(id);
}
function finish() {
  if (OT.on) { OT.bitti = true; clearTimeout(OT.gorevH); clearInterval(NET.saatI); render(); setTimeout(() => { OT.api?.kapat(); location.href = './turnuva.html?oda=1'; }, 1200); return; }
  if (S.mod === 'turnuva') {   // the bracket page takes over: every team with its bot plan, the player's team first
    const turnuva = { zor: S.zor, teams: S.teams.map((tm, i) => ({ ...tm, avatar: i ? '' : myAvatar(), bot: i !== 0, plan: i ? STYLE[S.styles[i]].plan : undefined })) };
    try { sessionStorage.setItem('draftxi-turnuva-yeni', JSON.stringify(turnuva)); } catch { /* the bracket page shows a link back */ }
    location.href = './turnuva.html?yeni=1'; return;
  }
  const data = { mod: S.mod, home: { ...S.teams[0], bot: false }, away: { ...S.teams[1], bot: isBot(1), plan: STYLE[S.style].plan },
    online: NET.on ? { ...NET.info, me: NET.me } : null };
  const sides = [data.home, data.away];
  sides[NET.on ? NET.me : 0].avatar = myAvatar();
  if (NET.on) {
    sides[1-NET.me].avatar = NET.peerAvatar;
    sides[1-NET.me].portraitUid = NET.info.opponent || NET.peerUid;
  }
  try { sessionStorage.setItem('draftxi-mac', JSON.stringify(data)); } catch { /* the tactics screen shows a link back */ }
  if (!NET.on) { location.href = './taktik.html'; return; }
  NET.bitti = true; clearTimeout(NET.saatH);
  window.NEON_FORFEIT?.handover?.();   // the match goes on in taktik.html and mac.html: leaving this page is not leaving the match
  render();
  setTimeout(() => { NET.room?.close(); location.href = './taktik.html'; }, 900);   // let the last pick reach the other phone
}

// ── online (host authoritative) ──
const PICK_SURE = 45;   // seconds per pick online; the host auto-picks when it runs out
const NET = { on: false, host: false, me: 0, info: null, room: null, send() {}, started: false, bitti: false, saatH: 0, saatBas: 0 };
const saatYazi = () => ((NET.on && NET.started) || OT.on) && S && !done() ? ` · ${Math.max(0, (OT.on ? ODA_SURE : PICK_SURE) - Math.floor((Date.now() - NET.saatBas) / 1000))} sn` : '';
function saat() {
  if (OT.on) { odaSaat(); return; }
  if (!NET.on || !S || done()) return;
  NET.saatBas = Date.now(); clearInterval(NET.saatI);
  NET.saatI = setInterval(() => { if (!S || done()) { clearInterval(NET.saatI); return; } const el = $('saatEl'); if (el) el.textContent = saatYazi(); }, 1000);
  clearTimeout(NET.saatH);
  if (NET.host) {
    const n = S.pick;
    NET.saatH = setTimeout(() => { if (!S || done() || S.pick !== n) return; const t = cur(); const c = choose(t, 'orta'); if (c) place(t, c.p.id, c.slot); }, PICK_SURE * 1000 + (cur() === 1 ? 1500 : 0));
  }
}
function bekle(on) { S.bekliyor = on; render(); }
function oda(liste, not, hata = false) {
  $('modlar').hidden = true; $('nasil').hidden = true; $('ayar').hidden = true; $('oda').hidden = false;
  $('odaBaslik').textContent = hata ? 'BAĞLANTI SORUNU' : 'MAÇ ODASI';
  $('odaListe').innerHTML = liste.map((x, i) => `<li class="${x ? 'in' : ''}"><i></i><b>${x ? esc(x) : 'bekleniyor…'}</b>${i === 0 ? '<small>KURUCU</small>' : ''}</li>`).join('');
  $('odaNot').textContent = not; $('odaGeri').hidden = !hata;
}
function koptu(text) {
  if (NET.bitti) return;
  clearTimeout(NET.saatH); clearInterval(NET.saatI);
  if (!NET.started) { oda([NET.info.name, null], text, true); return; }
  $('draft').hidden = true; $('kur').hidden = false;
  oda([S.teams[0].name, S.teams[1].name], `${text} Draft yarıda kaldı.`, true);
}
$('odaGeri').addEventListener('click', () => { NET.room?.close(); clearOnline(); location.href = '../index.html'; });
function hostData(m) {
  if (m.c === 'hello') {
    if(m.pool!==POOL_VERSION){NET.send({c:'reject',reason:'Aynı NeonXI oyuncu verisi sürümü gerekli.'});koptu('Rakibin uygulamasını güncellemesi gerekiyor.');return;}
    NET.peerAvatar = publicAvatar(m.avatar) || NET.peerAvatar;
    if (NET.started) { NET.send({ c: 'start', pool: POOL_VERSION, uid: NET.info.uid, avatar: publicAvatar(myAvatar()), names: S.teams.map((x) => x.name), state: durum() }); return; }   // repeat (lost reply / reconnect)
    NET.started = true;
    const names = [NET.info.name, String(m.name || 'Rakip').replace(/[\u0000-\u001f<>]/g, '').slice(0, 16) || 'Rakip'];
    NET.info.opponent = NET.info.opponent || String(m.uid || '').slice(0, 64);
    start({ names });
    NET.send({ c: 'start', pool: POOL_VERSION, uid: NET.info.uid, avatar: publicAvatar(myAvatar()), names, state: durum() });
    return;
  }
  if (!NET.started || !S) return;
  if (m.c === 'try') {
    if (cur() !== 1 || m.n !== S.pick || !HAVUZ_BY_ID[m.id] || S.taken.has(m.id) || !place(1, m.id, m.slot || undefined)) NET.send({ c: 'nope', state: durum() });
    return;
  }
  if (m.c === 'form' && m.t === 1 && FORMS.includes(m.f)) { if (changeFormation(1, m.f)) { S.last = null; render(); } NET.send({ c: 'state', state: durum() }); }
}
// the whole draft state, so a guest that missed something is put right
const durum = () => ({ pick: S.pick, forms: S.teams.map((x) => x.formation), slots: S.teams.map((x) => x.slots) });
function uygulaDurum(st) {
  if (!st || !S) return;
  S.pick = st.pick; S.teams.forEach((x, i) => { x.formation = st.forms[i]; x.slots = Object.fromEntries(Object.entries(st.slots[i]).map(([slot,id])=>[slot,canonicalPlayerId(id)||id])); });
  S.taken = new Set(S.teams.flatMap((x) => Object.values(x.slots)));
  S.bekliyor = false;
  if (done()) { finish(); return; }
  render(); saat();
}
function guestData(m) {
  if(m.c==='reject'){koptu(m.reason||'Oyuncu havuzu sürümleri farklı.');return;}
  if (m.c === 'start') {
    if(m.pool!==POOL_VERSION){koptu('Aynı NeonXI oyuncu verisi sürümü gerekli.');return;}
    NET.peerAvatar = publicAvatar(m.avatar) || NET.peerAvatar;
    NET.peerUid = String(m.uid || '').slice(0, 64);
    if (!NET.started) { NET.started = true; start({ names: m.names }); }
    uygulaDurum(m.state); return;
  }
  if (!NET.started || !S) return;
  if (m.c === 'pick') {
    if (m.n === S.pick && HAVUZ_BY_ID[m.id]) { S.bekliyor = false; place(cur(), m.id, m.slot); }
    else if (m.n > S.pick) NET.send({ c: 'hello', pool: POOL_VERSION, avatar: publicAvatar(myAvatar()), name: NET.info.name, uid: NET.info.uid });   // missed one: ask for the state
    return;
  }
  if (m.c === 'nope') { uygulaDurum(m.state); return; }
  if (m.c === 'state') { uygulaDurum(m.state); return; }
  if (m.c === 'form' && m.t === 0 && FORMS.includes(m.f)) { if (changeFormation(0, m.f)) { S.last = null; render(); } }
}
// ── party tournament (3–8 players, bots fill to 4 or 8): the shared room (./oda.mjs). Every phone replays the room's
// draft log and shows it from its own side (own team = 0); picks and formation changes go to the room and come back
// through the log. The duty phone (first online human) picks for bots and for a player whose clock ran out. ──
const OT = { on: false, info: null, api: null, meta: null, map: null, n: 0, oda: null, gorevH: 0, lobiH: 0, kuraH: 0, saatKey: -1, bitti: false };
const G = (l) => OT.map.G[l], Lc = (g) => OT.map.L[g];
function odaStart(meta) {
  OT.meta = meta; mod = 'turnuva';
  const teams = OT.map.G.map((g) => ({ name: meta.teams[g].name, formation: meta.teams[g].formation, slots: {} }));
  S = { mod: 'turnuva', zor: 'orta', pick: 0, selected: null, filter: 'Tümü', query: '', tab: 'havuz', teams,
    style: meta.teams[G(0)].style, styles: OT.map.G.map((g) => meta.teams[g].style), lastBot: 1, taken: new Set(), order: meta.order.map((g) => Lc(g)) };
  $('oda').hidden = true; $('kur').hidden = true; kuraGoster();
  OT.kuraH = setTimeout(() => { if (!$('kura').hidden) $('kuraBasla').click(); }, 9000);   // the draft goes on meanwhile
}
/** new log events → this phone's draft (in order; a log that went back or skipped means the room was reset: reload) */
function odaUygula(room) {
  const list = logDizi(room.log);
  if (list.length < OT.n) { location.reload(); return; }
  for (; OT.n < list.length && !OT.bitti; OT.n++) {
    const e = list[OT.n], t = Lc(e.t);
    if (e.k === 'p') {
      if (S.pick !== e.n) { location.reload(); return; }
      S.bekliyor = false; place(t, e.id, e.slot);
      if (S.pick !== e.n + 1) { location.reload(); return; }
    } else if (e.k === 'f' && changeFormation(t, e.f)) { S.last = null; render(); }
  }
}
function odaSec(t, id, slot) {
  const p = HAVUZ_BY_ID[id];
  const target = slot ? emptySlots(t).find((x) => x.slot === slot && uygun(p, x.mevki)) : bestSlot(t, p);
  if (!target || S.taken.has(id) || S.bekliyor) { window.NXFX?.playSound('invalid'); return false; }
  const n = S.pick; S.selected = null; kartKapat(); bekle(true);
  OT.api.olay(OT.meta, { k: 'p', n, t: G(t), id, slot: target.slot })
    .then((ok) => { if (!ok && S.pick === n) { bekle(false); window.NXFX?.playSound('invalid'); } })
    .catch(() => { if (S.pick === n) bekle(false); });
  return true;
}
function odaDiz(t, f) {
  OT.api.olay(OT.meta, { k: 'f', t: G(t), f }).then((ok) => { if (!ok) uyar('Seçtiğin oyuncular bu dizilişe sığmıyor. Başka bir diziliş dene.'); }).catch(() => {});
}
function odaSaat() {
  if (!S || done() || OT.bitti) return;
  if (OT.saatKey !== S.pick) { OT.saatKey = S.pick; NET.saatBas = Date.now(); }
  clearInterval(NET.saatI);
  NET.saatI = setInterval(() => { if (!S || done()) { clearInterval(NET.saatI); return; } const el = $('saatEl'); if (el) el.textContent = saatYazi(); }, 1000);
  odaGorev();
}
/** duty phone: a bot's pick after a moment, a human's when his clock ran out */
function odaGorev() {
  clearTimeout(OT.gorevH);
  if (!S || done() || OT.bitti || !gorevliMi(OT.oda, OT.api.uid)) return;
  const n = S.pick, t = cur(), bot = OT.meta.teams[G(t)].bot;
  const ms = bot ? 700 : Math.max(0, ODA_SURE * 1000 + 2500 - (Date.now() - NET.saatBas));
  OT.gorevH = setTimeout(() => {
    if (!S || done() || S.pick !== n) return;
    const c = choose(t, 'orta'); if (!c) return;
    OT.api.olay(OT.meta, { k: 'p', n, t: G(t), id: c.p.id, slot: c.slot }).catch(() => {});
  }, ms);
}
const insanlar = (room) => Object.entries(room.players || {}).map(([uid, p]) => ({ uid, name: p?.name || 'NEON Oyuncu', at: Number(p?.at) || 0 }))
  .sort((a, b) => (a.uid === room.hostUid ? -1 : b.uid === room.hostUid ? 1 : a.at - b.at));
/** the leader draws the tournament once everyone is in (or after a wait, with whoever came; bots fill the rest) */
function odaKur(zaman) {
  const room = OT.oda; if (!room || room.meta || !OT.info.host) return;
  const h = insanlar(room);
  if(Object.values(room.players||{}).some(p=>p?.on&&p.pool!==POOL_VERSION)){odaHata('Partide eski oyuncu havuzu sürümü var. Herkes uygulamasını güncellemeli.');return;}
  if (h.length < OT.info.size && !zaman) return;
  clearTimeout(OT.lobiH);
  OT.api.kur(metaKur(h.slice(0, 8), (Date.now() % 1000003) + 1, OT.api.uid)).catch((e) => odaHata(e?.message || 'Turnuva kurulamadı.'));
}
function odaHata(text) { clearTimeout(OT.gorevH); oda([OT.info?.name || ''], text, true); }
function odaGuncel(room) {
  if (!room) { if (!OT.bitti) odaHata('Turnuva odasıyla bağlantı kesildi.'); return; }
  if (OT.info.match && room.match && room.match !== OT.info.match) { oda([OT.info.name], 'Parti liderinin turnuva odasını açması bekleniyor…'); return; }
  OT.oda = room;
  if (!room.meta) {
    const h = insanlar(room);
    oda(h.map((x) => x.name).concat(Array(Math.max(0, OT.info.size - h.length)).fill(null)),
      `${h.length}/${OT.info.size} oyuncu odada. Herkes gelince seçim sırası çekilir; boş kalan yerlere bot girer.`);
    $('odaBaslik').textContent = 'PARTİ TURNUVASI';
    odaKur(false); return;
  }
  if(room.meta.poolVersion!==POOL_VERSION){odaHata('Turnuvanın oyuncu havuzu sürümü farklı. Yeni turnuva açın.');return;}
  if (!S) {
    OT.map = sirala(room.meta, OT.api.uid);
    if (!OT.map) { odaHata('Turnuva sen gelmeden başladı. Partinle bir sonraki turnuvaya katılabilirsin.'); return; }
    odaStart(room.meta);
  }
  odaUygula(room);
  if (S && !done() && !OT.bitti) { render(); odaGorev(); }
}
async function odaGiris(info) {
  Object.assign(OT, { on: true, info });
  oda([info.name], 'Turnuva odasına bağlanılıyor…'); $('odaBaslik').textContent = 'PARTİ TURNUVASI';
  try {
    OT.api = await odaAc(info);
    if (info.host) await OT.api.ac();
    await OT.api.katil(info.name);
  } catch (e) { odaHata(e?.message || 'Turnuva odasına bağlanılamadı.'); return; }
  OT.api.izle(odaGuncel);
  if (info.host) OT.lobiH = setTimeout(() => odaKur(true), 35000);
}
{
  const parti = odaBilgiUrl();
  if (parti) odaGiris(parti);
}
{
  const info = odaBilgiUrl() ? null : autoFromUrl();
  if (info) {
    Object.assign(NET, { on: true, host: info.role === 'host', me: info.me, info });
    oda(NET.host ? [info.name, null] : ['Maçı kuran', info.name], NET.host ? 'Rakibin bekleniyor…' : 'Maç odasına bağlanılıyor…');
    NET.room = connectRoom(info, {
      onOpen() {
        if (NET.host) return;
        const hello = () => { if (NET.started || NET.bitti) return; NET.send({ c: 'hello', pool: POOL_VERSION, avatar: publicAvatar(myAvatar()), name: info.name, uid: info.uid }); setTimeout(hello, 3000); };
        hello();
      },
      onData: (m) => (NET.host ? hostData(m) : guestData(m)),
      onLost: koptu,
    }, 60000);
    NET.send = (m) => NET.room.send(m);
    if (NET.host) setTimeout(() => { if (!NET.started) { NET.room.close(); koptu('Rakibin maça bağlanamadı. Yeniden eşleşebilirsin.'); } }, 75000);   // the guest gives up after 60 s
  }
}

// first screen is set: show the page (see the dx-hazir guard in the page's <head>)
document.documentElement.classList.add('dx-hazir');
