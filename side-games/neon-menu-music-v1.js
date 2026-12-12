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
  const track = new Audio(new URL('audio/stadium-run.mp3', document.currentScript.src));
  track.loop = true;
  // A game can start from an online lobby without another tap in the new document.
  let effects;
  function unlock() {
    sync();
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    effects ||= new Context();
    if (effects.state === 'suspended') effects.resume().catch(() => {});
  }
  window.nxEffectContext = () => effects;
  let playing = false, pending = false, fade = 0, observer;
  function level() {
    let s;
    try { s = JSON.parse(localStorage.getItem('neon-xi-settings-v1')); } catch {}
    const percent = (v, fallback) => Math.min(100, Math.max(0, Number.isFinite(v) ? v : fallback)) / 100;
    return .3 * percent(s?.masterVolume,85) * percent(s?.menuMusicVolume,35);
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
  frame.addEventListener('load', () => {
    observer?.disconnect();
    const doc = frame.contentDocument;
    if (!doc) { track.pause(); return; }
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
