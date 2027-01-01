'use strict';
// Contract test for the shared side-game effects (side-games/nx-fx-v1.*) and the games that use them. Runs offline.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const js=read('side-games/nx-fx-v1.js'),css=read('side-games/nx-fx-v1.css');
const webp=p=>{const b=fs.readFileSync(path.join(root,p));assert.equal(b.toString('ascii',0,4),'RIFF',p);assert.equal(b.toString('ascii',8,12),'WEBP',p);
  // the light sprites carry their own transparency (black was turned into alpha), so they sit on any background
  const kind=b.toString('ascii',12,16);assert(kind==='VP8X'&&(b[20]&0x10),'sprite must have an alpha channel: '+p);return b.length};

// the library loads in a page without errors and exposes its API
const ctx={window:{addEventListener(){}},document:{addEventListener(){},currentScript:{src:'https://x/side-games/nx-fx-v1.js'},createElement:()=>({}),body:{appendChild(){}}},matchMedia:()=>({matches:true}),URL,location:{href:'https://x/'},Image:function(){},setTimeout,performance:{now:()=>0},requestAnimationFrame:f=>setTimeout(f,0),navigator:{}};
vm.runInNewContext(js,ctx);
const F=ctx.window.NXFX;
for(const k of ['roll','count','burst','pop','shake','sweep','stamp','once','vibrate','preload','still'])assert.equal(typeof F[k],'function','NXFX.'+k+' missing');
assert.equal(F.once('a'),true);assert.equal(F.once('a'),false,'once() must fire one time per key');
assert(js.includes("assets/fx/")&&js.includes('fx-kivilcim-v1.webp'),'spark sprite path');
webp('side-games/assets/fx/fx-kivilcim-v1.webp');
// reduced motion: every animated piece is switched off, and the script checks it before animating
assert(/prefers-reduced-motion:reduce/.test(css),'CSS must honour reduced motion');
assert((js.match(/still\(\)/g)||[]).length>=4,'JS must skip effects under reduced motion');
assert(!/<svg|createElementNS/.test(js),'effects are raster, not drawn SVG');

// Kariyer İkizi: the gauge is raster art and the reveal / final effects are wired
const ct=read('side-games/career-twin/game.js'),ctCss=read('side-games/career-twin/ct-oyun-v2.css'),ctHtml=read('side-games/career-twin/index.html');
for(const a of ['ct-ray-v1.webp','ct-kure-lime-v1.webp','ct-kure-cyan-v1.webp','ct-hedef-isin-v1.webp']){assert(ct.includes('./assets/'+a),'gauge art not used: '+a);webp('side-games/career-twin/assets/'+a)}
assert(!ct.includes('ctv-cizelge')&&!ctCss.includes('ctv-cizelge'),'the old drawn chart is gone');
assert(ct.includes('revealFx(panel,v,w)')&&ct.includes('finalFx(c,v,hs,gs)'),'reveal and final effects are called');
assert(/F\.once\(key\)/.test(ct),'effects play once per round, not on every re-render');
assert(ctHtml.indexOf('nx-fx-v1.js')>0&&ctHtml.indexOf('nx-fx-v1.js')<ctHtml.indexOf('game-loader-v2.js'),'nx-fx loads before the game');
assert(ctHtml.includes('nx-fx-v1.css'),'nx-fx styles loaded');

// Higher or Lower: stage art, holo players on the cards, plasma between them, raster bursts instead of drawn sparks
const hl=read('side-games/higher-lower/hl-game-v1.js'),hlCss=read('side-games/higher-lower/hl-sahne-v1.css'),hlHtml=read('side-games/higher-lower/index.html');
for(const a of ['hl-holo-lime-v1.webp','hl-holo-cyan-v1.webp'])webp('side-games/higher-lower/assets/'+a);
assert(fs.existsSync(path.join(root,'side-games/higher-lower/assets/hl-sahne-v1.webp')),'HL stage image');
assert(hl.includes('hl-holo-')&&hlCss.includes('hl-sahne-v1.webp')&&!hlCss.includes('hl-vs-v1.webp')&&!hl.includes('carpis'),'HL art wired, no plasma between the cards');
assert(!/Array\.from\(\{ length: 12 \}/.test(hl),'HL drawn sparks replaced by the raster burst');
assert(hl.includes("NXFX?.burst(el, { tone: good ? 'lime' : 'red'")&&hl.includes('NXFX.roll(el'),'HL bursts and date roll');
assert(hlHtml.indexOf('nx-fx-v1.js')>0&&hlHtml.indexOf('nx-fx-v1.js')<hlHtml.indexOf('hl-game-v1.js'),'nx-fx loads before the HL game');

// Futbol XOX: token marks (the letters stay live text), pitch art, play-fx uses the raster burst
const xCss=read('side-games/football-xox/xox-sahne-v1.css'),xHtml=read('side-games/football-xox/index.html'),pfx=read('side-games/sidegame-play-fx-v1.js'),xGame=read('side-games/football-xox/game-v2.js');
for(const a of ['xox-x-v1.webp','xox-o-v1.webp'])webp('side-games/football-xox/assets/'+a);
assert(/\.cell\.claimed \.cellMark\{[^}]*color:transparent/.test(xCss),'XOX token replaces the letter visually');
assert(xGame.includes('<span class="cellMark">\'+(b.mark===\'O\'?\'O\':\'X\')+\'</span>'),'the X/O letter stays in the DOM (only X or O, never room data)');
assert(pfx.includes('F.burst(')&&pfx.includes('lastClaimed'),'play-fx bursts on claims and results');
assert(xHtml.indexOf('nx-fx-v1.js')>0&&xHtml.indexOf('nx-fx-v1.js')<xHtml.indexOf('sidegame-play-fx-v1.js'),'nx-fx loads before play-fx');

// Açık Artırma: the gavel (cut-out, alpha) swings before SOLD; bid and money count; winner burst once
const aa=read('side-games/acik-artirma/aa-ui.mjs'),aaCss=read('side-games/acik-artirma/acik-artirma.css'),aaHtml=read('side-games/acik-artirma/index.html');
webp('side-games/acik-artirma/assets/tokmak-v1.webp');
assert(/async function tokmak\(/.test(aa)&&/await tokmak\(/.test(aa)&&aaCss.includes('.aa-tokmak{'),'gavel wired');
assert(aa.includes("html: true, format: (n) => np(Math.round(n))"),'money counts with its icon');
assert(js.includes('html = false')&&js.includes('el.innerHTML = format(v)'),'NXFX.count html option');
assert(aa.includes("window.NXFX?.once('aa-sonuc|'"),'winner effect plays once per result');
assert(aaHtml.indexOf('nx-fx-v1.js')>0&&aaHtml.indexOf('nx-fx-v1.js')<aaHtml.indexOf('src="./aa-ui.mjs'),'nx-fx loads before the auction');   // the head only preloads the module

// EN 11: AI pitch beats the skin's !important stripes; the roll lands with a burst; final effect once
const en=read('side-games/en11/index.html'),enCss=read('side-games/en11/en11-sahne-v1.css');
assert(fs.existsSync(path.join(root,'side-games/en11/assets/en11-saha-v1.webp')),'EN 11 pitch art');
assert(/html body\.sg-en11 #app \.pitch\{[\s\S]*en11-saha-v1\.webp[\s\S]*!important\}/.test(enCss),'pitch art outranks the skin');
assert(en.includes("window.NXFX.burst(el,{tone:'gold',size:150})")&&en.includes("F.once('en11-final|'+key)"),'EN 11 roll and final effects');
assert(en.indexOf('nx-fx-v1.js')>0&&en.indexOf('nx-fx-v1.js')<en.indexOf('en11-intro-v1.js'),'nx-fx loads in EN 11');

// Football Wordle: glass sphere tiles (alpha), LED scoreboard stage, the answer spins in letter by letter
const wd=read('side-games/football-wordle/index.html'),wdCss=read('side-games/football-wordle/wd-sahne-v1.css');
for(const a of ['wd-kure-yesil-v1.webp','wd-kure-altin-v1.webp','wd-kure-gri-v1.webp'])webp('side-games/football-wordle/assets/'+a);
assert(wdCss.includes('.tile.exact{background-image:url("./assets/wd-kure-yesil-v1.webp")'),'Wordle tiles are spheres');
assert(wd.includes('F.roll(resultAnswer,target.answer,{dur:750,letters:true})'),'Wordle answer letter roll');
assert(js.includes('letters = false')&&js.includes("ABC = 'ABCDEFGHIJKLMNOPRSTUVYZ'"),'NXFX.roll letters option');
assert(wd.indexOf('nx-fx-v1.js')>0&&wd.indexOf('nx-fx-v1.js')<wd.indexOf('players.js'),'nx-fx loads in Wordle');

// Futbol Imposter: AI cover on the role card; the reveal bursts through a wrapper (the card and its secret untouched)
const impJs=read('side-games/imposter-xox-family-v1.js'),impCss=read('side-games/imposter-xox-family-v1.css'),impHtml=read('side-games/futbol-imposter.html');
// the cover is redrawn from time to time (v1 → v2 in #328): the card must use a cover, and that very file must exist
const impKapak=[...impCss.matchAll(/assets\/imposter\/(imp-kapak-v\d+\.webp)/g)].map(m=>m[1]);
assert(impKapak.length>0,'cover used on the role card');
for(const k of new Set(impKapak)){const b=fs.readFileSync(path.join(root,'side-games/assets/imposter',k));assert(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP','Imposter cover art: '+k)}
assert(impJs.includes('const corePeel=buildPeelCard;')&&impJs.includes("tone:'red'")&&impJs.includes('onChange.apply(this,arguments)'),'reveal effect wraps the card and keeps its callback');
assert(impHtml.indexOf('nx-fx-v1.js')>0&&impHtml.indexOf('nx-fx-v1.js')<impHtml.indexOf('imposter-xox-family-v1.js'),'nx-fx loads before the Imposter layer');

// RE:VERSE: the DOĞRU / YANLIŞ moment bursts and spins the answer in; Saha Fethi: raster sparks over the map's own
const rx=read('side-games/reverse-xi/reverse-xi.js'),rxHtml=read('side-games/reverse-xi/index.html');
assert(rx.includes("F.burst(el.querySelector('.rx-fx-word')")&&rx.includes("letters:true,delay:200"),'RE:VERSE result effects');
assert(rxHtml.indexOf('nx-fx-v1.js')>0&&rxHtml.indexOf('nx-fx-v1.js')<rxHtml.indexOf('reverse-xi.js'),'nx-fx loads before RE:VERSE');
const ft=read('side-games/fethet/fethet-game-v2.js'),ftHtml=read('side-games/fethet/index.html');
assert(ft.includes('function rasterBurst(x, y, color)')&&ft.includes('rasterBurst(x, y, colors[0]);'),'Saha Fethi raster sparks');
assert(ftHtml.indexOf('nx-fx-v1.js')>0&&ftHtml.indexOf('nx-fx-v1.js')<ftHtml.indexOf('fethet-game-v2.js'),'nx-fx loads before Saha Fethi');
console.log('PASS: nx-fx — API, once-per-key, raster sprites with alpha, reduced motion; Kariyer İkizi gauge, Higher or Lower stage, Futbol XOX tokens, Açık Artırma gavel, EN 11 pitch, Wordle spheres, Imposter cover, RE:VERSE and Saha Fethi effects wired.');
