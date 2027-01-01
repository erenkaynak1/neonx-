// The Android app shows every page inside the frame of the top page (side-games/neon-menu-music-v1.js), and Capacitor only
// accepts plugin calls that come from the top page. This test opens the real pages the same way, with a stand-in for the
// native side that applies the same rule, and checks that the ad bridge (neon-android-ads.js) really reaches the plugin.
// No network: everything outside the repository is blocked, no ad is requested.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2' };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'localhost') return route.abort();
    let file = decodeURIComponent(url.pathname); if (file.endsWith('/')) file += 'index.html';
    file = path.join(ROOT, file);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
  const page = await context.newPage();
  const calls = [], refused = [];
  await page.exposeBinding('__native', (source, name, method, args) => {
    // MessageHandler.java: "Plugin execution is allowed in Main Frame only" — the call is dropped, its promise never settles
    if (source.frame !== page.mainFrame()) { refused.push(method); return new Promise(() => {}); }
    calls.push({ method, args, at: new URL(page.mainFrame().url()).pathname });
    return method === 'policy' ? {} : { ok: true, privacy: true };
  });
  await page.addInitScript(() => {
    const read = Storage.prototype.getItem;   // the first-visit guide of each game has been seen
    Storage.prototype.getItem = function (key) { return /^nx\.tutorial\./.test(key) ? '1' : read.call(this, key); };
    window.Capacitor = { getPlatform: () => 'android', isNativePlatform: () => true, Plugins: {}, nativePromise: (name, method, args) => window.__native(name, method, args) };
  });
  const errors = []; page.on('pageerror', (e) => { if (!/gstatic\.com/.test(e.message)) errors.push(e.message); });
  const seen = (method, test = () => true) => calls.some((c) => c.method === method && test(c.args || {}));
  const wait = async (test, what) => { for (let i = 0; i < 60; i++) { if (test()) return; await page.waitForTimeout(100); } assert.fail(`${what} — reached the plugin: ${calls.map((c) => c.method).join(',') || 'nothing'}; refused (from a frame): ${refused.join(',') || 'nothing'}`); };

  await page.goto('https://localhost/');
  const frame = () => page.frames().find((f) => f.parentFrame() === page.mainFrame());
  await wait(() => frame()?.url().includes('nxShell'), 'the menu runs in a frame');
  // Ads wait for the player's own answer (neon-consent-v1.js). Signing in needs Firebase, which is blocked here: the
  // account is reported from the frame, as social/neon-social.js does after the first login.
  const signIn = (uid) => frame().evaluate((id) => window.top.NEON_CONSENT.account(id), uid);
  const answer = (name) => page.getByRole('button', { name, exact: true }).tap();
  await page.waitForTimeout(1500);
  await signIn('reddeden'); await page.waitForTimeout(300);
  assert.deepEqual(calls, [], 'nothing reaches the ad plugin before the player answers');
  await answer('Reddet'); await page.waitForTimeout(500);
  assert.deepEqual(calls, [], 'nothing reaches the ad plugin after a refusal');
  await signIn('kabul-eden'); await answer('Kabul et');
  await wait(() => seen('start'), 'consent and the ad SDK start from the menu');
  await frame().waitForSelector('#nxPrivacy', { state: 'attached', timeout: 8000 });
  assert(!seen('prepare', (a) => a.interstitial || a.rewarded), 'no ad is loaded on the menu');

  // a real tap on a game card, as in the app
  await frame().locator('a[href*="football-xox"]').first().tap();
  await wait(() => seen('prepare', (a) => a.interstitial === true && a.rewarded === true), 'Futbol XOX loads its ads');
  assert.equal(await frame().evaluate(() => window.NXAds?.rewards), true, 'reward buttons are on');
  // rewarded and interstitial calls also go through the top page
  calls.length = 0;
  await frame().evaluate(() => { const b = document.createElement('button'); b.id = 'denemeOdul'; b.style.cssText = 'position:fixed;inset:40% 10%;z-index:2147483647'; b.onclick = async (e) => { window.__odul = await window.NXAds.reward(e); }; document.body.append(b); });
  await frame().locator('#denemeOdul').tap();
  await wait(() => seen('show', (a) => a.reward === true), 'rewarded ad is asked for');
  await page.waitForTimeout(200);
  assert.equal(await frame().evaluate(() => window.__odul), true, 'the reward comes back to the game');

  // match screen: the banner is asked for when the match is watched, taken away when the page is left; the plugin only
  // shows it while the address of the top page is the match page
  calls.length = 0;
  await frame().goto('https://localhost/draft-xi/mac.html');
  await wait(() => !!calls.length, 'match page');
  await frame().evaluate(() => window.NXAds.watch(true));
  await wait(() => seen('banner', (a) => a.visible === true), 'banner while the match is on');
  assert.equal(calls.findLast((c) => c.method === 'banner').at, '/draft-xi/mac.html', 'NeonAdsPlugin.addBanner checks this address');
  await frame().evaluate(() => { location.href = 'https://localhost/side-games/'; });
  await wait(() => calls.findLast((c) => c.method === 'banner')?.args.visible === false, 'banner goes away with the match page');

  assert.deepEqual(refused, [], 'nothing is sent from inside the frame');
  assert.deepEqual(errors, []);
  await browser.close();
  console.log('android ads: consent, loading, reward and banner reach the plugin from inside the app frame');
})().catch((e) => { console.error(e.message || e); process.exit(1); });
