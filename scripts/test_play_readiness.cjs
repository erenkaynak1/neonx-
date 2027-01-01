// Google Play readiness (static): installable app (manifest, icons, service worker), privacy policy and account
// deletion pages, in-app account deletion / report / block on every page with the social layer, database rules for
// reports and blocks, and no Google e-mail written to the public profile.
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8'), exists = (f) => fs.existsSync(path.join(root, f));

const man = JSON.parse(read('manifest.webmanifest'));
assert.ok(man.name && man.short_name && man.start_url && man.display === 'standalone', 'manifest basics');
for (const ic of man.icons) assert.ok(exists(ic.src), 'icon exists: ' + ic.src);
assert.ok(man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'any') && man.icons.some((i) => i.purpose === 'maskable'), '512 and maskable icons');
const png = (f) => { const b = fs.readFileSync(path.join(root, f)); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
assert.deepEqual(png('assets/app/icon-512.png'), [512, 512]); assert.deepEqual(png('assets/app/icon-192.png'), [192, 192]);

const idx = read('index.html');
const shell = read('neon-shell.html');   // the app document index.html loads into the app frame
assert.ok(idx.includes('rel="manifest"') && shell.includes('rel="manifest"') && shell.includes('register("./sw.js")'), 'index: manifest and service worker');
const sw = read('sw.js');
assert.ok(sw.includes("req.mode !== 'navigate'") && sw.includes('offline.html'), 'service worker: page loads only, offline fallback');
assert.ok(exists('offline.html'), 'offline page');

for (const f of ['gizlilik.html', 'hesap-silme.html']) assert.ok(exists(f), f);
assert.ok(read('gizlilik.html').includes('hesap-silme.html') && read('gizlilik.html').includes('Google Analytics'), 'privacy policy links deletion and names analytics');

const safety = read('social/neon-safety-v1.js');
for (const k of ['data-safe-delete', 'deleteUser', 'data-safe-report', 'data-safe-block', 'social/reports', 'social/blocks', 'gizlilik.html'])
  assert.ok(safety.includes(k), 'safety module: ' + k);
const pages = ['index.html', 'draft-xi/draft.html', 'draft-xi/mac.html', 'side-games/index.html', 'side-games/futbol-imposter.html',
  ...fs.readdirSync(path.join(root, 'side-games')).map((d) => `side-games/${d}/index.html`).filter(exists)];
for (const p of pages) { const s = read(p); if (s.includes('social/neon-social.js')) assert.ok(s.includes('social/neon-safety-v1.js'), 'safety module loaded on ' + p); }

const rules = JSON.parse(read('security/database.rules.json').split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n')).rules.social;
assert.equal(rules.reports['.read'], "auth != null && (root.child('adminRoles/' + auth.uid).val() === 'admin' || root.child('adminRoles/' + auth.uid).val() === 'bot')", 'reports: admin/bot read only');
assert.ok(!rules.reports.$rid['.read'] && rules.reports.$rid['.write'].includes('!data.exists()'), 'reports: players may create only');
assert.ok(rules.blocks?.$uid?.['.write']?.includes('auth.uid === $uid'), 'blocks: owner only');

const social = read('social/neon-social.js');
assert.ok(!/googleEmail:\s*(state|result)\.user\.email/.test(social) && !/displayName:\s*(state|result)\.user\.displayName/.test(social), 'no e-mail / display name on the public profile');
assert.ok(read('side-games/acik-artirma/aa-ui.mjs').includes('data-aa-report'), 'AI judge verdict can be reported');
// invite links: the site names this app, the app claims only the home address, and both use the same package and upload key
const links = JSON.parse(read('.well-known/assetlinks.json'))[0].target;
const manifest = read('android-app/android/app/src/main/AndroidManifest.xml');
assert.equal(links.package_name, read('android-app/android/app/build.gradle').match(/applicationId "([^"]+)"/)[1]);
assert.ok(links.sha256_cert_fingerprints.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)), 'certificate fingerprints');
assert.ok(links.sha256_cert_fingerprints.includes(read('android-app/yukleme-sertifikasi.txt').match(/^[0-9A-F:]{95}$/m)[0]), 'upload key listed');
assert.ok(/include:.*\.well-known/.test(read('_config.yml')), 'GitHub Pages publishes .well-known');
assert.deepEqual([...manifest.matchAll(/<data android:path="([^"]+)"/g)].map((m) => m[1]), ['/', '/index.html'], 'privacy and account pages stay in the browser');

console.log('PASS: Play readiness — manifest + icons + service worker, privacy and deletion pages, delete/report/block on ' + pages.length + ' pages, rules, no public e-mail, AI report.');
