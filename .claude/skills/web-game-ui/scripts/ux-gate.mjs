// NEON XI UX gate: screenshots a page at phone, desktop and ultrawide sizes and reports layout problems.
//
//   node .claude/skills/web-game-ui/scripts/ux-gate.mjs <url> [more urls…] [--out <dir>] [--click "<selector>"]…
//
// Serve the repo first (npm run dev, or python3 -m http.server 4173) and pass local URLs such as
// http://127.0.0.1:4173/draft-xi/draft.html. Every --click is pressed in order before measuring, so a later screen can be
// checked (e.g. --click '[data-mod="bot"]' --click '#basla'). Requests to other hosts are blocked, so the result does
// not depend on Firebase, ads or fonts from the network.
//
// Checks, per viewport:
//   FAIL  horizontal overflow: document.scrollingElement.scrollWidth > clientWidth
//   FAIL  two visible controls overlap each other (neither contains the other); a pinned bar over scrolling content
//         only counts if the page cannot scroll the content out from under it
//   FAIL  a page error was thrown
//   WARN  a visible control is smaller than 44×44 px (phone only; inline links in running text are skipped)
//   WARN  fixed/absolute layers over a <canvas> cover more of it than the HUD budget (phone 15 %, wider 20 %)
// Exit code 1 if any FAIL.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const urls = [], clicks = [];
let out = 'ux-gate-shots';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--out') out = args[++i];
  else if (args[i] === '--click') clicks.push(args[++i]);
  else urls.push(args[i]);
}
if (!urls.length) { console.error('usage: ux-gate.mjs <url> [--out dir] [--click selector]…'); process.exit(2); }
mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { name: 'phone', width: 375, height: 812, hud: 0.15, touch: true },
  { name: 'desktop', width: 1440, height: 900, hud: 0.2 },
  { name: 'ultrawide', width: 2560, height: 1080, hud: 0.2 },
];

function measure({ hud, touch, edge }) {
  const vis = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05
      && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  };
  const label = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''))
    + ' "' + (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28) + '"';
  const res = { fail: [], warn: [] };
  const se = document.scrollingElement;
  if (!edge && se.scrollWidth > se.clientWidth + 1) res.fail.push(`horizontal overflow: scrollWidth ${se.scrollWidth} > clientWidth ${se.clientWidth}`);

  const controls = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[tabindex]:not([tabindex="-1"])')].filter(vis);
  const top = (el, r) => { const e = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))); return e && (el === e || el.contains(e) || e.contains(el)); };
  // Where an element scrolls: its nearest pinned (fixed/sticky) ancestor, or else its nearest scrolling ancestor.
  const scrolls = (e) => { const s = getComputedStyle(e); return /(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1; };
  const home = (el) => {
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const p = getComputedStyle(e).position;
      if (p === 'fixed' || p === 'sticky') return { e, pinned: true };
      if (e !== el && scrolls(e)) return { e, pinned: false };
    }
    return { e: document.scrollingElement, pinned: false };
  };
  const view = (e) => (e === document.scrollingElement || e === document.body ? { top: 0, bottom: innerHeight } : e.getBoundingClientRect());
  const boxes = controls.map((el) => ({ el, r: el.getBoundingClientRect(), h: home(el) }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    // A bar over scrolling content is normal: the content scrolls out from under it. It only counts when the content
    // cannot scroll any further: a bottom bar at the end of the scroll, a top bar at the start.
    const mixed = a.h.e !== b.h.e;
    if (edge ? !mixed : mixed) continue;
    if (edge) {
      // content: the one in a plain scroller that the other (the bar) is not inside
      const aContent = b.h.pinned || (!a.h.pinned && b.h.e !== a.h.e && b.h.e.contains(a.h.e));
      const [content, bar] = aContent ? [a, b] : [b, a];
      if (content.h.pinned) continue;
      const v = view(content.h.e);
      if (edge === 'end' ? bar.r.bottom < v.bottom - 2 : bar.r.top > v.top + 2) continue;
    }
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 2 && h > 2 && w * h > 16) res.fail.push(`overlap ${Math.round(w)}×${Math.round(h)}px: ${label(a.el)} ↔ ${label(b.el)}`);
  }
  if (edge) return res;
  if (touch) for (const { el, r } of boxes) {
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.parentElement?.closest('p,li');
    if (!inline && top(el, r) && (r.width < 44 || r.height < 44)) res.warn.push(`small touch target ${Math.round(r.width)}×${Math.round(r.height)}: ${label(el)}`);
  }

  for (const c of [...document.querySelectorAll('canvas')].filter(vis)) {
    const cr = c.getBoundingClientRect(), area = cr.width * cr.height;
    if (area < innerWidth * innerHeight * 0.25) continue;   // only a canvas that is the playfield
    // sample a grid of points on the canvas and count those covered by another visible element
    let n = 0, covered = 0;
    for (let x = cr.left + 4; x < cr.right; x += cr.width / 24) for (let y = cr.top + 4; y < cr.bottom; y += cr.height / 24) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      n++;
      const e = document.elementFromPoint(x, y);
      if (e && e !== c && !e.contains(c)) {
        const s = getComputedStyle(e);
        if (s.backgroundColor !== 'rgba(0, 0, 0, 0)' || e.textContent.trim() || e.tagName === 'IMG' || e.tagName === 'svg') covered++;
      }
    }
    const share = n ? covered / n : 0;
    if (share > hud) res.warn.push(`HUD covers ${(share * 100).toFixed(0)} % of the playfield canvas (budget ${hud * 100} %)`);
  }
  return res;
}

const browser = await chromium.launch();
let failed = false;
for (const url of urls) {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: !!vp.touch, isMobile: !!vp.touch });
    await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => r.abort());
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    for (const sel of clicks) { await page.click(sel, { timeout: 5000 }); await page.waitForTimeout(700); }
    // The page itself, and any same-origin frame that fills most of it (the home page runs inside ?nxShell=1).
    const frames = [page.mainFrame()];
    for (const f of page.frames().slice(1)) {
      const box = await (await f.frameElement()).boundingBox().catch(() => null);
      if (box && box.width * box.height > vp.width * vp.height * 0.5 && /^https?:\/\/(127\.0\.0\.1|localhost)/.test(f.url())) frames.push(f);
    }
    const res = { fail: [], warn: [] };
    for (const f of frames) {
      const tag = f === page.mainFrame() ? '' : '[frame] ';
      const one = await f.evaluate(measure, { hud: vp.hud, touch: !!vp.touch });
      const start = await f.evaluate(measure, { edge: 'start' });
      await f.evaluate(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('*')]) if (e.scrollHeight > e.clientHeight + 1) e.scrollTop = e.scrollHeight; });
      await page.waitForTimeout(200);
      const end = await f.evaluate(measure, { edge: 'end' });
      await f.evaluate(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; });
      res.fail.push(...one.fail.map((x) => tag + x), ...[...start.fail, ...end.fail].map((x) => tag + x.replace('overlap', 'hidden under a pinned bar')));
      res.warn.push(...one.warn.map((x) => tag + x));
    }
    // errors caused by the blocked outside hosts (Firebase, ads, fonts) are the test setup, not the page
    for (const e of errors) if (!/https?:\/\/(?!127\.0\.0\.1|localhost)/.test(e)) res.fail.push('page error: ' + e.slice(0, 160));
    const slug = url.replace(/^https?:\/\/[^/]+\//, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'index';
    const file = join(out, `${slug}-${vp.name}.png`);
    await page.screenshot({ path: file });
    const status = res.fail.length ? 'FAIL' : res.warn.length ? 'WARN' : 'OK';
    console.log(`${status.padEnd(4)} ${vp.name.padEnd(9)} ${vp.width}×${vp.height}  ${url}  → ${file}`);
    for (const f of res.fail) console.log('       FAIL ' + f);
    for (const w of res.warn.slice(0, 12)) console.log('       warn ' + w);
    if (res.warn.length > 12) console.log(`       … ${res.warn.length - 12} more warnings`);
    failed ||= res.fail.length > 0;
    await page.close();
  }
}
await browser.close();
process.exit(failed ? 1 : 0);
