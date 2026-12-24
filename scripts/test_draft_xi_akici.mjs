// Draft XI pages open straight on their first screen: no stale static markup (the mode list before the bot settings,
// the old quick-match form before the match intro) and no wait for the Firebase SDK unless a party room is opened.
import assert from 'node:assert/strict';
import fs from 'node:fs';

for (const page of ['draft', 'taktik', 'mac', 'turnuva']) {
  const html = fs.readFileSync(`draft-xi/${page}.html`, 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(head, /html:not\(\.dx-hazir\) body>main\{visibility:hidden\}/, `${page}.html: the page must stay hidden until its script is ready`);
  assert.match(head, /classList\.add\('dx-hazir'\)\},10000\)/, `${page}.html: a 10 s fallback must show the page if the script fails`);
  assert.match(html, /<body[^>]*>\n<script src="\.\.\/side-games\/sidegame-loader-v1\.js\?v=[^"]+" data-title="DRAFT XI" data-delay="700" data-ready="html\.dx-hazir"><\/script>/, `${page}.html: the shared loader must be the first thing in <body>`);
  const mod = fs.readFileSync(`draft-xi/ui/${page}.mjs`, 'utf8').trimEnd();
  assert(mod.endsWith("document.documentElement.classList.add('dx-hazir');"), `ui/${page}.mjs must mark the page ready at the end of its boot`);
}
const oda = fs.readFileSync('draft-xi/ui/oda.mjs', 'utf8');
assert(!/^import [^\n]*gstatic\.com/m.test(oda), 'ui/oda.mjs must not import the Firebase SDK statically (every Draft XI page imports it)');
for (const f of fs.readdirSync('draft-xi/ui').filter((x) => x.endsWith('.mjs'))) {
  assert(!/^import [^\n]*https?:\/\//m.test(fs.readFileSync(`draft-xi/ui/${f}`, 'utf8')), `ui/${f}: no static import from the network`);
}
const loader = fs.readFileSync('side-games/sidegame-loader-v1.js', 'utf8');
assert.match(loader, /nx-sgl-wait/, 'the shared loader must hide the half-built page while it waits');
console.log('PASS: Draft XI pages open on their first screen; Firebase loads only for a party room');
