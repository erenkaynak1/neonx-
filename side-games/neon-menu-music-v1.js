// The top-level player survives same-origin menu and lobby navigations.
(() => {
  if (self !== top) return;
  const frame = document.createElement('iframe');
  frame.title = 'NEON XI';
  frame.allow = 'autoplay; fullscreen; microphone; clipboard-write';
  frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;background:#050708';
  const home = new URL(location.href);
  home.searchParams.set('nxShell', '1');
  frame.src = home.href;
  const track = new Audio();
  // nothing is downloaded until the music actually starts (first tap): the home screen stays light
  track.preload = 'none';
  track.src = new URL('audio/stadium-run-v2.mp3', document.currentScript.src).href;
  track.loop = true;
  // A game can start from an online lobby without another tap in the new document.
  let effects;
  function unlock() {
    sync();
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    effects ||= new Context();
    if (effects.state !== 'running') effects.resume().catch(() => {});   // iOS also says 'interrupted' (a phone call)
  }
  // Nothing keeps the sound engine busy while the app is in the background
  document.addEventListener('visibilitychange', () => {
    if (!effects) return;
    if (document.hidden) effects.suspend().catch(() => {}); else effects.resume().catch(() => {});
  });
  window.nxEffectContext = () => effects;
  let playing = false, pending = false, fade = 0, observer;
  function level() {
    let s;
    try { s = JSON.parse(localStorage.getItem('neon-xi-settings-v1')); } catch {}
    const percent = (v, fallback) => Math.min(100, Math.max(0, Number.isFinite(v) ? v : fallback)) / 100;
    return .3 * percent(s?.masterVolume,85) * percent(s?.menuMusicVolume,30);
  }
  function sync() {
    const volume = level();
    if (document.hidden || !volume) {
      cancelAnimationFrame(fade);
      track.pause();
      return;
    }
    if (playing) return;
    track.volume = volume;
    if (track.paused && !pending) {
      pending = true;
      track.play().catch(() => {}).finally(() => { pending = false; });
    }
  }
  function setPlaying(next) {
    if (next === playing) return;
    playing = next;
    cancelAnimationFrame(fade);
    if (!playing) return sync();
    const start = performance.now(), initial = track.volume;
    function step(now) {
      const fraction = Math.max(0, 1 - (now - start) / 450);
      track.volume = initial * fraction * fraction;
      if (fraction) fade = requestAnimationFrame(step);
      else track.pause();
    }
    if (!track.paused) fade = requestAnimationFrame(step);
  }
  // The address bar shows the page inside the frame (/draft-xi/draft.html, /side-games/...), so a link can be shared,
  // a refresh opens the same page and the browser's back button moves through the frame's pages. Only the visible
  // URL of the current history entry is replaced: the frame's own navigations already add the history entries.
  function mirror() {
    let inner;
    try { inner = new URL(frame.contentWindow.location.href); } catch { return; }
    if (inner.origin !== location.origin || inner.protocol === 'about:') return;
    for (const key of [...inner.searchParams.keys()]) if (/^nx/i.test(key)) inner.searchParams.delete(key);   // shell / one-off launch params
    if (/\/index\.html$/.test(inner.pathname)) inner.pathname = inner.pathname.replace(/index\.html$/, '');
    const next = inner.pathname + inner.search + inner.hash;
    if (next !== location.pathname + location.search + location.hash) {
      try { history.replaceState(history.state, '', next); } catch { /* ignore */ }
    }
    try { if (frame.contentDocument?.title) document.title = frame.contentDocument.title; } catch { /* ignore */ }
  }
  frame.addEventListener('load', () => {
    observer?.disconnect();
    mirror();
    const doc = frame.contentDocument;
    if (!doc) { track.pause(); return; }
    // in-page navigations inside the frame (history API, #hash) update the address bar too
    const win = doc.defaultView;
    if (win?.history) for (const name of ['pushState', 'replaceState']) {
      const original = win.history[name];
      if (typeof original === 'function') win.history[name] = function (...args) { const out = original.apply(this, args); mirror(); return out; };
    }
    win?.addEventListener?.('popstate', mirror);
    win?.addEventListener?.('hashchange', mirror);
    const root = doc.documentElement;
    const update = () => {
      const phase = root.dataset.nxMusic;
      if (phase) setPlaying(phase === 'game');
      else if (doc.getElementById('bootHome')) setPlaying(false);
    };
    observer = new MutationObserver(update);
    observer.observe(root, { attributes:true, attributeFilter:['data-nx-music'] });
    for (const type of ['pointerdown','click','keydown','touchend'])
      doc.addEventListener(type, unlock, {capture:true, passive:true});
    doc.defaultView.addEventListener('nx-audio-settings', sync);
    update();
    sync();
  });
  window.addEventListener('storage', sync);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', () => track.pause());
  window.addEventListener('pageshow', sync);
  document.body.replaceChildren(frame);
})();
