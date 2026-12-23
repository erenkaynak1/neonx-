/* NEON XI — shared interface motion. v1, 2026-12-22. Loaded once by neon-arcade-ui-v1.js on every page.
   Small interaction effects that make the menus feel physical; none of them changes what a button does.

   - Tab pill glide: the active-tab marker of the friend drawer and of the leaderboard slides to the new tab
   - Hold to confirm: leaving the party and signing out need a short press-and-hold (a tap shows how)
   - Button to progress: a button that waits for the network shows a running bar until it is done
   - Toggle squash: the settings switches stretch while they travel and squash under the finger
   - Origin-aware popovers: settings, friend menus and player cards grow out of what was tapped
   - Magnetic buttons: the main buttons lean towards a mouse pointer (mouse only)

   Motion follows the device setting (prefers-reduced-motion) and the in-game "Efektleri azalt" switch:
   then the markers jump and nothing grows or leans; hold-to-confirm still asks for the hold. */
(() => {
  'use strict';
  if (window.NXMOTION) return;
  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reduceQuery.matches || document.documentElement.classList.contains('nx-reduced-effects') || document.body?.classList.contains('nx-reduced-effects');
  const EASE = 'cubic-bezier(.22,1,.36,1)';
  const vibrate = ms => { try { if (JSON.parse(localStorage.getItem('neon-xi-settings-v1') || '{}').haptics !== false) navigator.vibrate?.(ms); } catch { /* not allowed */ } };

  /* ---------- tab pill glide ---------- */
  const LISTS = [
    { list: '.nx-drawer-tabs', item: '.nx-drawer-tab', on: '.active', kind: 'line' },
    { list: '.nx-lb-tabs', item: 'button', on: '.on', kind: 'box' },
    { list: '.nx-social-tabs', item: 'button[data-tab]', on: '.active', kind: 'line' },
  ];
  const LIST_SEL = LISTS.map(c => c.list).join(',');
  const pending = new Map();   // list selector → the marker's place on screen just before a tab was tapped
  const configFor = list => LISTS.find(c => list.matches(c.list));
  function place(list, cfg) {
    const items = [...list.children].filter(x => x.matches(cfg.item));
    const active = items.find(x => x.matches(cfg.on));
    items.forEach(x => x.classList.toggle('nxm-on', x === active));
    if (!active || !active.offsetWidth) return null;
    return { x: active.offsetLeft, y: cfg.kind === 'line' ? active.offsetTop + active.offsetHeight - 2 : active.offsetTop, w: active.offsetWidth, h: cfg.kind === 'line' ? 2 : active.offsetHeight, el: active };
  }
  function syncList(list) {
    const cfg = configFor(list); if (!cfg) return;
    let pill = list.querySelector(':scope > .nxm-pill');
    const fresh = !pill;
    if (fresh) {
      // the marker takes the active tab's own look once (colour, border, corner), then the tab's own marker is hidden
      const active = [...list.children].find(x => x.matches(cfg.item) && x.matches(cfg.on));
      if (!active) return;
      const cs = getComputedStyle(active);
      pill = document.createElement('i');
      pill.className = 'nxm-pill ' + cfg.kind; pill.setAttribute('aria-hidden', 'true');
      pill.style.setProperty('--nxm-c', cfg.kind === 'line' ? cs.borderBottomColor : cs.borderTopColor);
      if (cfg.kind === 'box') { pill.style.setProperty('--nxm-bg', cs.backgroundColor); pill.style.setProperty('--nxm-r', cs.borderTopLeftRadius); }
      list.prepend(pill); list.classList.add('nxm-glide', cfg.kind);
    }
    // nothing to do while the same tab stays active (no layout read); a size change is reported by the ResizeObserver
    const activeNow = [...list.children].find(x => x.matches(cfg.item) && x.matches(cfg.on)) || null;
    if (!fresh && pill.__active === activeNow && !pill.__stale) return;
    pill.__active = activeNow; pill.__stale = false;
    if (fresh) resizer?.observe(list);
    const to = place(list, cfg); if (!to) { pill.style.opacity = '0'; return; }
    const key = `${to.x}|${to.y}|${to.w}|${to.h}`;
    if (pill.dataset.at === key) return;
    let from = pill.dataset.at ? pill.dataset.at.split('|').map(Number) : null;
    const was = pending.get(cfg.list);
    let lag = 0;
    if (!from && was && performance.now() - was.t < 900) {
      // the tabs were drawn again (a new list): start from where the old marker was on screen. A list drawn
      // again mid-glide (the board re-renders as names arrive) carries on from the same moment, not from the start.
      const r = list.getBoundingClientRect();
      from = [was.left - r.left - list.clientLeft + list.scrollLeft, was.top - r.top - list.clientTop, was.w, was.h];
      if (was.start) lag = performance.now() - was.start; else was.start = performance.now();
    }
    pill.dataset.at = key;
    const end = { transform: `translate(${to.x}px,${to.y}px)`, width: to.w + 'px', height: to.h + 'px' };
    pill.getAnimations().forEach(a => a.cancel());
    Object.assign(pill.style, end, { opacity: '1' });
    if (!from || still()) return;
    const [fx, fy, fw, fh] = from;
    // the marker stretches over the gap on its way, then settles (a short liquid glide, not a slide)
    const left = Math.min(fx, to.x), right = Math.max(fx + fw, to.x + to.w);
    const mid = { transform: `translate(${fx < to.x ? left + (right - left) * 0.18 : left}px,${(fy + to.y) / 2}px)`, width: Math.max(fw, to.w, (right - left) * 0.72) + 'px', height: (fh + to.h) / 2 + 'px', offset: 0.42 };
    if (lag >= 320) return;
    pill.animate([{ transform: `translate(${fx}px,${fy}px)`, width: fw + 'px', height: fh + 'px' }, mid, end], { duration: 320, delay: -lag, easing: EASE });
  }
  function syncAll() { document.querySelectorAll(LIST_SEL).forEach(syncList); }
  function rememberTab(target) {
    const list = target.closest(LIST_SEL); if (!list) return;
    const cfg = configFor(list), pill = list.querySelector(':scope > .nxm-pill');
    if (!cfg || !pill || !pill.dataset.at) return;
    const r = pill.getBoundingClientRect();
    pending.set(cfg.list, { left: r.left, top: r.top, w: r.width, h: r.height, t: performance.now() });
  }

  /* ---------- hold to confirm ---------- */
  const HOLD_SEL = '[data-nx-party-leave],[data-act="leave-party"],[data-act="logout"]';
  const HOLD_MS = 850;
  let hold = null, lastIntent = 0, swallowUntil = 0;
  function holdLabel(btn) { return (btn.textContent || '').replace(/\s+/g, ' ').trim() || 'Onayla'; }
  function prepareHold(btn) {
    if (btn.dataset.nxmHold) return;
    btn.dataset.nxmHold = '1'; btn.classList.add('nxm-hold');
    btn.setAttribute('aria-description', 'Onaylamak için basılı tut');
    const fill = document.createElement('i'); fill.className = 'nxm-hold-fill'; fill.setAttribute('aria-hidden', 'true');
    btn.prepend(fill);
  }
  function startHold(btn, via) {
    prepareHold(btn); cancelHold(true);
    document.getElementById('nxm-hold-tip')?.classList.remove('show'); btn.classList.remove('nxm-hint');
    const fill = btn.querySelector(':scope > .nxm-hold-fill');
    btn.classList.add('nxm-holding');
    const anim = fill.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: HOLD_MS, easing: 'cubic-bezier(.45,0,.75,1)', fill: 'forwards' });
    hold = { btn, via, anim, x: 0, y: 0 };
    anim.finished.then(() => { if (hold?.anim === anim) completeHold(); }).catch(() => {});
    vibrate(8);
  }
  function cancelHold(quiet) {
    if (!hold) return;
    const { btn, anim } = hold; hold = null;
    btn.classList.remove('nxm-holding');
    if (anim.playState === 'finished' || quiet) { anim.cancel(); return; }
    // let go early: the fill runs back
    const p = Math.min(1, (anim.currentTime || 0) / HOLD_MS); anim.cancel();
    const fill = btn.querySelector(':scope > .nxm-hold-fill');
    if (fill && p > 0.04) fill.animate([{ transform: `scaleX(${p})` }, { transform: 'scaleX(0)' }], { duration: 180, easing: 'ease-out' });
  }
  function completeHold() {
    const { btn } = hold; hold = null;
    btn.classList.remove('nxm-holding');
    vibrate([14, 40, 22]);
    if (!still()) btn.animate([{ scale: '1' }, { scale: '.94' }, { scale: '1' }], { duration: 220, easing: EASE });
    swallowUntil = performance.now() + 700;
    btn.querySelector(':scope > .nxm-hold-fill')?.getAnimations().forEach(a => a.cancel());
    if (!btn.isConnected) return;
    btn.__nxmConfirmed = true;
    btn.click();
  }
  let hintTimer = 0;
  function hintHold(btn) {
    prepareHold(btn);
    btn.classList.remove('nxm-hint'); void btn.offsetWidth; btn.classList.add('nxm-hint');
    let tip = document.getElementById('nxm-hold-tip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'nxm-hold-tip'; tip.setAttribute('role', 'status'); document.body.append(tip); }
    tip.textContent = `${holdLabel(btn)}: onaylamak için basılı tut`;
    const r = btn.getBoundingClientRect();
    tip.style.left = Math.round(Math.min(innerWidth - 12, Math.max(12, r.left + r.width / 2))) + 'px';
    tip.style.top = Math.round(r.top > 64 ? r.top - 10 : r.bottom + 46) + 'px';
    tip.classList.add('show');
    clearTimeout(hintTimer); hintTimer = setTimeout(() => { tip.classList.remove('show'); btn.classList.remove('nxm-hint'); }, 1600);
  }

  /* ---------- button to progress ---------- */
  const BUSY_SCOPE = '.nx-social-shade,.nx-social-drawer-layer,.nx-pc-shade,.sgm,#nxEntry';
  function watchBusy(btn) {
    if (btn.classList.contains('nxm-busy') || !btn.matches('button') || !btn.closest(BUSY_SCOPE)) return;
    const busy = () => btn.disabled || btn.getAttribute('aria-busy') === 'true';
    if (!busy()) return;
    const text = btn.textContent;
    btn.classList.add('nxm-busy');
    if (!btn.querySelector(':scope > .nxm-bar')) { const bar = document.createElement('i'); bar.className = 'nxm-bar'; bar.setAttribute('aria-hidden', 'true'); btn.append(bar); }
    const done = () => { mo.disconnect(); clearTimeout(limit); btn.classList.remove('nxm-busy'); btn.querySelector(':scope > .nxm-bar')?.remove(); };
    // done when the button is enabled again or its text changes (a "sent" label stays disabled on purpose)
    const mo = new MutationObserver(() => { if (!busy() || btn.textContent !== text) done(); });
    mo.observe(btn, { attributes: true, attributeFilter: ['disabled', 'aria-busy'], childList: true, characterData: true, subtree: true });
    const limit = setTimeout(done, 20000);
  }

  /* ---------- toggle squash ---------- */
  function squash(sw) {
    if (still()) return;
    sw.classList.remove('nxm-flip'); void sw.offsetWidth; sw.classList.add('nxm-flip');
    setTimeout(() => sw.classList.remove('nxm-flip'), 420);
  }

  /* ---------- origin-aware popovers ---------- */
  const POPS = ['.nxSettingsPanel', '.nx-drawer-menu', '.nx-drawer-confirm', '.nx-pc'];
  const POP_SEL = POPS.join(',');
  const visible = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  function growFrom(point) {
    if (still()) return;
    const before = new Set([...document.querySelectorAll(POP_SEL)].filter(visible));
    const look = n => {
      const fresh = [...document.querySelectorAll(POP_SEL)].filter(el => !before.has(el) && visible(el) && !el.dataset.nxmGrown);
      fresh.forEach(el => {
        el.dataset.nxmGrown = '1';
        const r = el.getBoundingClientRect();
        const ox = Math.max(0, Math.min(r.width, point.x - r.left)), oy = Math.max(0, Math.min(r.height, point.y - r.top));
        el.style.animation = 'none';
        el.style.transformOrigin = `${ox}px ${oy}px`;
        const small = r.width * r.height > innerWidth * innerHeight * 0.5 ? 0.9 : 0.82;
        el.animate([{ opacity: 0, transform: `scale(${small})` }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE })
          .finished.then(() => { el.style.transformOrigin = ''; }).catch(() => {});
      });
      if (!fresh.length && n < 3) requestAnimationFrame(() => look(n + 1));
    };
    requestAnimationFrame(() => look(0));
    // a reopened popover (same element) grows again
    setTimeout(() => document.querySelectorAll(POP_SEL).forEach(el => { if (!visible(el)) delete el.dataset.nxmGrown; }), 0);
  }
  function clearGrown() { document.querySelectorAll('[data-nxm-grown]').forEach(el => { if (!visible(el)) delete el.dataset.nxmGrown; }); }

  /* ---------- magnetic buttons (mouse only) ---------- */
  const MAG_SEL = '.nxh-cta,.sgm-btn.primary,.nx-nav-primary';
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  let magnet = null;
  function onMove(e) {
    if (!finePointer.matches || e.pointerType !== 'mouse') return;
    const btn = e.target.closest?.(MAG_SEL);
    if (magnet && magnet !== btn) { magnet.style.translate = ''; magnet.classList.remove('nxm-magnet'); magnet = null; }
    if (!btn || still() || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    magnet = btn; btn.classList.add('nxm-magnet');
    btn.style.translate = `${(dx * 5).toFixed(1)}px ${(dy * 3).toFixed(1)}px`;
  }

  /* ---------- wiring ---------- */
  window.addEventListener('pointerdown', e => {
    lastIntent = performance.now();
    rememberTab(e.target);
    const hb = e.target.closest?.(HOLD_SEL);
    if (hb && e.button === 0 && !hb.disabled) { startHold(hb, 'pointer'); hold.x = e.clientX; hold.y = e.clientY; }
  }, true);
  window.addEventListener('pointermove', e => {
    if (hold?.via === 'pointer' && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 14) cancelHold();
    onMove(e);
  }, { capture: true, passive: true });
  ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, () => { if (hold?.via === 'pointer') cancelHold(); }, true));
  window.addEventListener('contextmenu', e => { if (e.target.closest?.(HOLD_SEL)) e.preventDefault(); }, true);
  window.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    lastIntent = performance.now();
    const hb = e.target.closest?.(HOLD_SEL);
    if (!hb) return;
    if (!e.repeat && !hold) startHold(hb, 'key');
    if (e.key === ' ') e.preventDefault();
  }, true);
  window.addEventListener('keyup', e => { if ((e.key === 'Enter' || e.key === ' ') && hold?.via === 'key') cancelHold(); }, true);
  // capture on window runs before every page handler, so an unconfirmed tap never reaches the real action
  window.addEventListener('click', e => {
    const hb = e.target.closest?.(HOLD_SEL);
    if (hb) {
      if (hb.__nxmConfirmed) { delete hb.__nxmConfirmed; return; }
      e.preventDefault(); e.stopImmediatePropagation();
      if (performance.now() < swallowUntil || hold) return;
      // a screen reader or switch control "click" has no press to hold: ask once instead
      if (e.detail === 0 && performance.now() - lastIntent > 600) {
        if (confirm(`${holdLabel(hb)}?`)) { hb.__nxmConfirmed = true; hb.click(); }
        return;
      }
      hintHold(hb); return;
    }
    rememberTab(e.target);
    const point = e.detail === 0 ? (() => { const r = e.target.getBoundingClientRect?.(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; })() : { x: e.clientX, y: e.clientY };
    clearGrown();
    growFrom(point);
  }, true);
  window.addEventListener('click', e => {
    const btn = e.target.closest?.('button');
    if (btn?.matches('[role="switch"]')) squash(btn);
    // async actions disable their button inside the click; look right after the page handlers ran
    if (btn) queueMicrotask(() => watchBusy(btn));
  });
  document.addEventListener('focusout', e => { if (hold?.btn === e.target) cancelHold(); });
  document.addEventListener('pointerleave', () => { if (magnet) { magnet.style.translate = ''; magnet.classList.remove('nxm-magnet'); magnet = null; } });

  const resizer = 'ResizeObserver' in window ? new ResizeObserver(entries => entries.forEach(e => { const p = e.target.querySelector(':scope > .nxm-pill'); if (p) { p.__stale = true; delete p.dataset.at; syncList(e.target); } })) : null;
  // new or redrawn tab lists get their marker before the next paint, so the old marker never flashes.
  // Only changes that touch a tab list count; everything else on the page (games, timers) is skipped without layout.
  const ITEM_SEL = LISTS.map(c => `${c.list} > ${c.item}`).join(',');
  const touches = n => n.nodeType === 1 && (n.matches(LIST_SEL) || n.matches(ITEM_SEL) || (n.firstElementChild && n.querySelector(LIST_SEL)));
  let queued = false;
  const mo = new MutationObserver(records => {
    if (queued) return;
    const hit = records.some(r => r.type === 'attributes' ? (r.target.matches(ITEM_SEL) || r.target.matches(LIST_SEL)) : (touches(r.target) && r.target.closest(LIST_SEL)) || [...r.addedNodes].some(touches));
    if (!hit) return;
    // measured in the next frame, before it is painted: the browser lays the page out once for both
    queued = true; requestAnimationFrame(() => { queued = false; syncAll(); });
  });
  const startObserving = () => { mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-selected'] }); syncAll(); };
  if (document.body) startObserving(); else document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  let resizeTimer = 0;
  addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { document.querySelectorAll('.nxm-pill').forEach(p => { delete p.dataset.at; p.__stale = true; }); syncAll(); }, 120); });

  window.NXMOTION = { version: '20261222-v1', syncTabs: syncAll, hint: hintHold };
})();
