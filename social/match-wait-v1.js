// Shared waiting logic for RAKİP ARA, used by both matchmaking layers (neon-social.js on game pages,
// neon-social-safe-v4.js on the home screen). Both write the same queues, so they must agree on who is
// still searching:
// - A waiting player refreshes `seenAt` on its queue entry every few seconds and re-runs the match
//   attempt each time. Before this, the match was tried only once on joining, so two players who
//   joined more than a minute apart never met and both waited forever.
// - An entry counts as searching while its `seenAt` is recent. Entries written by older app versions
//   have only `joinedAt` and keep the old two-minute window.
// The panel shows how long the search has run and how many others are searching. After 30 s it offers
// ways to play without waiting (bot or same phone, invite a friend) while the search keeps running.

export const WAIT_TICK_MS = 5000;
export const WAIT_FRESH_MS = 30000;
export const WAIT_HINT_MS = 30000;
const LEGACY_FRESH_MS = 120000;

export function isFresh(x, now = Date.now()) {
  if (!x || x.status !== 'waiting') return false;
  return x.seenAt ? now - Number(x.seenAt) < WAIT_FRESH_MS : now - Number(x.joinedAt || 0) < LEGACY_FRESH_MS;
}

export function countOthers(queue, uid, now = Date.now()) {
  return Object.values(queue || {}).filter((x) => x && x.uid !== uid && isFresh(x, now)).length;
}

// Calls attempt() every WAIT_TICK_MS until stopped; onQueue receives each attempt's result.
export function waitLoop(attempt, onQueue) {
  let stopped = false, timer = 0;
  const run = async () => {
    if (stopped) return;
    // A player whose app is in the background cannot answer a match: the entry is not refreshed and goes stale
    // (WAIT_FRESH_MS), so nobody is paired with a phone in a pocket. The search goes on when the app is back.
    if (!globalThis.document?.hidden) { try { const q = await attempt(); if (!stopped) onQueue?.(q); } catch { /* next tick retries */ } }
    if (!stopped) timer = setTimeout(run, WAIT_TICK_MS);
  };
  timer = setTimeout(run, WAIT_TICK_MS);
  return () => { stopped = true; clearTimeout(timer); };
}

// Ways to play without waiting: a bot where the game has one, otherwise the game's own menu (same phone).
const BOT = {
  draftxi: ['BOTA KARŞI OYNA', 'draft-xi/draft.html?mod=bot'],
  random: ['BOTA KARŞI DRAFT XI', 'draft-xi/draft.html?mod=bot'],
  fethet: ['BOTLARA KARŞI OYNA', 'side-games/fethet/index.html']
};
function fallback(mode, gamePath) {
  return BOT[mode] || (gamePath ? ['TEK TELEFONDA OYNA', gamePath] : null);
}

const CSS = `.nx-wait-time{margin:2px 0 0;color:var(--nxu-text-2,#aab6c0);font:600 14px/1.3 var(--nxu-body,system-ui);font-variant-numeric:tabular-nums}
.nx-wait-time b{display:inline;margin:0;color:var(--nxu-text,#f3f6f8);font:700 15px/1 var(--nxu-display,system-ui);font-style:normal;letter-spacing:.04em}
.nx-wait-hint{margin:14px 0 6px;padding:14px;border:1px solid var(--nxu-line,rgba(255,255,255,.1));border-radius:var(--nxu-radius,12px);background:rgba(255,255,255,.03);text-align:left;animation:nx-wait-in .22s cubic-bezier(.2,.8,.2,1)}
.nx-wait-hint p{margin:0 0 12px;color:var(--nxu-text-2,#aab6c0);font-size:14px;line-height:1.4}
.nx-wait-hint .nx-wait-acts{display:grid;gap:8px}
.nx-wait-hint .nx-social-btn{width:100%;margin:0}
@keyframes nx-wait-in{from{opacity:0;transform:translateY(6px)}}
@media (prefers-reduced-motion:reduce){.nx-wait-hint{animation:none}}`;
function ensureStyle() {
  if (document.getElementById('nx-wait-style')) return;
  const s = document.createElement('style'); s.id = 'nx-wait-style'; s.textContent = CSS; document.head.appendChild(s);
}

const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// Adds the timer, the searching count and (after WAIT_HINT_MS) the no-wait options to a searching view.
// root: the .nx-social-searching element; before: the node to insert in front of (the cancel button).
// Returns { setCount(n) } to update how many others are searching.
export function waitPanel(root, { mode, gamePath, startedAt, base, players = 2, count = null, cancel }) {
  if (!root) return { setCount() {} };
  ensureStyle();
  const before = root.querySelector('.nx-social-danger, [data-nx-safe-cancel], [data-act="cancel"]');
  const time = document.createElement('p'); time.className = 'nx-wait-time';
  const hint = document.createElement('div'); hint.className = 'nx-wait-hint'; hint.hidden = true;
  const fb = fallback(mode, gamePath);
  hint.innerHTML = `<p>Şu an çevrimiçi rakip az. Aramaya devam ediyoruz; istersen beklemeden oyna.</p><div class="nx-wait-acts">${fb ? '<button type="button" class="nx-social-btn primary" data-wait-play></button>' : ''}<button type="button" class="nx-social-btn" data-wait-invite>ARKADAŞINI DAVET ET</button></div>`;
  if (fb) {
    const b = hint.querySelector('[data-wait-play]'); b.textContent = fb[0];
    b.onclick = async () => { b.disabled = true; try { await cancel?.(); } finally { location.href = new URL(fb[1], base).href; } };
  }
  hint.querySelector('[data-wait-invite]').onclick = async () => { await cancel?.(); window.NEON_SOCIAL?.open?.('party'); };
  root.insertBefore(time, before || null); root.insertBefore(hint, before || null);
  let others = count;
  const need = players - 1;
  const paint = () => {
    if (!root.isConnected) { clearInterval(tick); return; }
    const ms = Date.now() - startedAt;
    const who = others == null ? '' : others ? ` · şu an ${others} kişi daha arıyor${need > 1 ? ` (${need} gerekli)` : ''}` : ' · şu an başka arayan yok';
    time.innerHTML = `<b>${clock(ms)}</b>${who}`;
    if (ms >= WAIT_HINT_MS && hint.hidden) hint.hidden = false;
  };
  const tick = setInterval(paint, 1000); paint();
  return { setCount(n) { others = n; paint(); } };
}
