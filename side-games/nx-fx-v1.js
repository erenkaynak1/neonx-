/* NEON XI — shared in-game effects for the side games (not Draft XI). v1, 2026-12-01.
   window.NXFX, called by the games at their key moments. Raster art (assets/fx/*.webp, AI-rendered light on a
   transparent background) instead of drawn shapes; every effect is skipped under prefers-reduced-motion and
   never touches game state.

   NXFX.roll(el, text, {dur, delay, letters})   slot-style reveal: digits (and with letters:true, letters) spin, then lock in left to right
   NXFX.count(el, to, {from, dur, format, delay, html})   eased number count-up
   NXFX.burst(el, {tone, size, delay})  spark burst centred on el (tone: gold | lime | cyan | red)
   NXFX.pop(el) / shake(el) / sweep(el) / stamp(el)   one-shot CSS classes
   NXFX.once(key)                       true the first time a key is seen (renders repeat; effects should not)
   NXFX.vibrate(pattern)                short haptic, where allowed
*/
(() => {
  'use strict';
  if (window.NXFX) return;
  const script = document.currentScript;
  const base = script ? new URL('.', script.src) : new URL('./', location.href);
  const asset = name => new URL('assets/fx/' + name, base).href;
  const SPARK = asset('fx-kivilcim-v1.webp');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => reduce.matches;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const seen = new Set();
  const audioFiles = {
    winner: 'kazanma.mp3', pick: 'oyuncu-sec.mp3', invalid: 'gecersiz-secim.mp3',
    lock: 'kadro-kilitle.mp3', shot: 'sut.mp3', post: 'direk.mp3', foul: 'hakem-faul.mp3',
    start: 'baslama-dudugu.mp3', finish: 'mac-sonu-dudugu.mp3', goal: 'gol-spiker.mp3',
    answer: 'dogru-cevap.mp3', wrong: 'yanlis-cevap.mp3', record: 'yeni-rekor.mp3', invite: 'parti-daveti.mp3', bid: 'teklif-yukselt.mp3', turn: 'sira-gecisi.mp3',
  };
  let winnerAudio;
  const soundBuffers = new Map();
  const soundLoads = new Map();
  const turnOwners = new Map();
  let goalVoice;

  function resultVolume() {
    try {
      const settings = JSON.parse(localStorage.getItem('neon-xi-settings-v1') || '{}');
      const level = (value, fallback) => Number.isFinite(value) ? Math.max(0, Math.min(100, value)) / 100 : fallback;
      return 0.6 * level(settings?.masterVolume, 0.85) * level(settings?.eventVolume, 1);
    } catch { return 0.51; }
  }

  function unlockSounds() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    winnerAudio ||= sharedContext() || new AudioContext();
    if (winnerAudio.state !== 'running') winnerAudio.resume().catch(() => {});
    for (const name of (script?.dataset?.sounds || '').split(' ')) loadSound(name);
  }

  function sharedContext() {
    try { return parent.nxEffectContext?.(); } catch { return null; }
  }
  if (sharedContext()) unlockSounds();
  document.addEventListener('pointerdown', unlockSounds, { passive: true });
  document.addEventListener('keydown', unlockSounds);
  document.addEventListener('visibilitychange', () => {
    if (!winnerAudio) return;
    if (document.hidden) winnerAudio.suspend().catch(() => {}); else winnerAudio.resume().catch(() => {});
  });

  function loadSound(name) {
    if (name === 'gavel' && winnerAudio) {
      if (!soundBuffers.has(name)) {
        // Original short wooden impact: decaying resonances plus a deterministic, filtered transient.
        const sr = winnerAudio.sampleRate, count = Math.ceil(sr * .23), buffer = winnerAudio.createBuffer(1, count, sr), data = buffer.getChannelData(0);
        let seed = 314159, filtered = 0;
        for (let i = 0; i < count; i++) { const t = i / sr; seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; const noise = seed / 2147483648 - 1; filtered = .74 * filtered + .26 * noise;
          const attack = Math.min(1, t * 1400), body = .51 * Math.sin(2 * Math.PI * 182 * t) * Math.exp(-29 * t) + .27 * Math.sin(2 * Math.PI * 436 * t) * Math.exp(-51 * t) + .1 * Math.sin(2 * Math.PI * 962 * t) * Math.exp(-85 * t);
          data[i] = attack * (body + .64 * filtered * Math.exp(-95 * t)) * .82;
        }
        soundBuffers.set(name, buffer);
      }
      return Promise.resolve();
    }
    if (!audioFiles[name] || !winnerAudio) return;
    if (!soundLoads.has(name)) {
      const url = new URL('audio/' + audioFiles[name], base);
      soundLoads.set(name, fetch(url).then((response) => response.ok ? response.arrayBuffer() : null)
        .then((bytes) => bytes && winnerAudio.decodeAudioData(bytes))
        .then((buffer) => { if (buffer) soundBuffers.set(name, buffer); }).catch(() => {}));
    }
    return soundLoads.get(name);
  }

  async function playSound(name, { key, rate = 1 } = {}) {
    if (!winnerAudio || document.hidden || !resultVolume()) return;
    if (!soundBuffers.has(name)) await loadSound(name);
    const buffer = soundBuffers.get(name);
    const volume = resultVolume();
    const soundKey = typeof key === 'string' ? name + '|' + key : key;
    if (!volume || document.hidden || !buffer || winnerAudio.state !== 'running' || (key !== undefined && !once(soundKey))) return;
    if (name === 'goal') {
      goalVoice ||= new Audio(new URL('audio/' + audioFiles.goal, base).href);
      goalVoice.currentTime = 0;
      goalVoice.volume = volume;
      goalVoice.playbackRate = 2;
      goalVoice.preservesPitch = true;
      try { await goalVoice.play(); } catch { return; }
      return buffer.duration / 2;
    }
    const source = winnerAudio.createBufferSource();
    const gain = winnerAudio.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    gain.gain.value = volume;
    source.connect(gain).connect(winnerAudio.destination);
    source.start();
    return buffer.duration / rate;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) goalVoice?.pause(); });
  window.addEventListener('pagehide', () => goalVoice?.pause());
  const winnerSound = (key) => playSound('winner', { key });

  function turnSound(game, owner, high) {
    if (owner == null) { turnOwners.delete(game); return; }
    const previous = turnOwners.get(game);
    turnOwners.set(game, owner);
    if (previous == null || previous === owner || document.hidden) return;
    try {
      const settings = JSON.parse(localStorage.getItem('neon-xi-settings-v1') || '{}');
      if (settings?.haptics !== false) vibrate(25);
    } catch { vibrate(25); }
    playSound('turn', { rate: high ? 1.12 : 0.89 });
  }
  let sparkReady = null;
  const preload = () => sparkReady || (sparkReady = new Promise(res => { const i = new Image(); i.onload = i.onerror = () => res(); i.src = SPARK; }));

  function once(key) { if (seen.has(key)) return false; seen.add(key); if (seen.size > 400) seen.delete(seen.values().next().value); return true; }

  function retrigger(el, cls, ms) {
    if (!el || still()) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    clearTimeout(el['_nxfx_' + cls]); el['_nxfx_' + cls] = setTimeout(() => el.classList.remove(cls), ms);
  }
  const pop = el => retrigger(el, 'nxfx-pop', 520);
  const shake = el => retrigger(el, 'nxfx-shake', 520);
  const sweep = el => retrigger(el, 'nxfx-sweep', 1100);
  const stamp = el => retrigger(el, 'nxfx-stamp', 700);

  // letters: names spin too (A–Z), for a name being revealed
  const ABC = 'ABCDEFGHIJKLMNOPRSTUVYZ';
  async function roll(el, text, { dur = 700, delay = 0, letters = false } = {}) {
    if (!el) return;
    text = String(text ?? el.textContent);
    const spin = letters ? /[0-9A-Za-zÇĞİÖŞÜçğıöşü]/ : /\d/;
    const any = (c) => /\d/.test(c) ? String((Math.random() * 10) | 0) : ABC[(Math.random() * ABC.length) | 0];
    if (still() || !spin.test(text)) { el.textContent = text; return; }
    el.textContent = [...text].map((c) => spin.test(c) ? any(c) : c).join('');
    if (delay) await wait(delay);
    el.classList.add('nxfx-rolling');
    const digits = [...text].map((c, i) => spin.test(c) ? i : -1).filter(i => i >= 0);
    const start = performance.now();
    await new Promise(done => {
      const step = now => {
        if (!el.isConnected) return done();
        const t = Math.min(1, (now - start) / dur), locked = Math.floor(t * (digits.length + 0.999));
        const out = [...text];
        digits.forEach((pos, k) => { if (k >= locked) out[pos] = any(text[pos]); });
        el.textContent = out.join('');
        if (t < 1) requestAnimationFrame(step); else { el.textContent = text; done(); }
      };
      requestAnimationFrame(step);
    });
    el.classList.remove('nxfx-rolling');
    pop(el);
  }

  async function count(el, to, { from = 0, dur = 800, format = n => String(Math.round(n)), delay = 0, html = false } = {}) {
    if (!el) return;
    // html: format returns markup the game builds itself (an icon after the number), never user text
    const put = v => { if (html) el.innerHTML = format(v); else el.textContent = format(v); };
    if (still() || !Number.isFinite(to)) { put(to); return; }
    put(from);
    if (delay) await wait(delay);
    const start = performance.now();
    await new Promise(done => {
      const step = now => {
        if (!el.isConnected) return done();
        const t = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - t, 3);
        put(from + (to - from) * e);
        if (t < 1) requestAnimationFrame(step); else { put(to); done(); }
      };
      requestAnimationFrame(step);
    });
  }

  async function burst(el, { tone = 'gold', size = 180, delay = 0 } = {}) {
    if (!el || still()) return;
    preload();
    if (delay) await wait(delay);
    await sparkReady;
    if (!el.isConnected) return;
    const r = el.getBoundingClientRect();
    const b = document.createElement('div');
    b.className = 'nxfx-burst nxfx-' + tone;
    b.setAttribute('aria-hidden', 'true');
    b.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${size}px;height:${size}px;--nxfx-spark:url("${SPARK}")`;
    document.body.appendChild(b);
    setTimeout(() => b.remove(), 900);
  }

  function vibrate(p) { try { navigator.vibrate?.(p); } catch { /* not allowed here */ } }

  const hasSound = (name) => soundBuffers.has(name);
  window.NXFX = { roll, count, burst, pop, shake, sweep, stamp, once, vibrate, preload, still, asset, winnerSound, playSound, turnSound, hasSound };
})();
