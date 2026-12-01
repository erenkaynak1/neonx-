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
const ctx={window:{},document:{currentScript:{src:'https://x/side-games/nx-fx-v1.js'},createElement:()=>({}),body:{appendChild(){}}},matchMedia:()=>({matches:true}),URL,location:{href:'https://x/'},Image:function(){},setTimeout,performance:{now:()=>0},requestAnimationFrame:f=>setTimeout(f,0),navigator:{}};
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
console.log('PASS: nx-fx — API, once-per-key, raster sprites with alpha, reduced motion; Kariyer İkizi gauge art and reveal/final effects wired.');
