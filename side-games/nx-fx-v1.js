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

  window.NXFX = { roll, count, burst, pop, shake, sweep, stamp, once, vibrate, preload, still, asset };
})();
