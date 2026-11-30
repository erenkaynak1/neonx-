'use strict';
// Contract test for the OYNA sheet (social/neon-social.js renderPlay + social/neon-play-v1.css). Runs offline.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const js=fs.readFileSync(path.join(root,'social/neon-social.js'),'utf8');
const css=fs.readFileSync(path.join(root,'social/neon-play-v1.css'),'utf8');

const shelfSrc=js.slice(js.indexOf('const PLAY_SHELF=['),js.indexOf('];',js.indexOf('const PLAY_SHELF=['))+2);
const PLAY_SHELF=new Function(shelfSrc.replace('const PLAY_SHELF=','return '))();
const MODES=new Function(js.match(/const MODES=(\{.*?\});/)[0].replace('const MODES=','return ').replace(/;$/,''))();
const RETIRED=new Set(['draft']);
const webpSize=file=>{const b=fs.readFileSync(file);assert.equal(b.toString('ascii',0,4),'RIFF',file);assert.equal(b.toString('ascii',8,12),'WEBP',file);return true};

assert(PLAY_SHELF.length>=10,'the shelf should list every game');
assert.equal(PLAY_SHELF[0].mode,'random','Rastgele comes first');
const seen=new Set();
for(const g of PLAY_SHELF){
  assert(!seen.has(g.mode),'duplicate shelf entry: '+g.mode);seen.add(g.mode);
  assert(g.name&&g.tag,'name and tag needed: '+g.mode);
  if(g.mode==='random')continue;
  assert(g.art&&webpSize(path.join(root,g.art)),'picture missing: '+g.mode);
  if(g.solo){assert(fs.existsSync(path.join(root,g.solo)),'solo game page missing: '+g.solo);assert(!MODES[g.mode],'a solo entry must not be a matchable mode: '+g.mode);continue}
  assert(MODES[g.mode]?.matchable,'shelf game is not a matchable mode: '+g.mode);
  assert(!RETIRED.has(g.mode),'retired game on the shelf: '+g.mode);
  assert(fs.existsSync(path.join(root,MODES[g.mode].path)),'game page missing: '+MODES[g.mode].path);
}
// every matchable, not retired mode is on the shelf
for(const [k,m] of Object.entries(MODES))if(m.matchable&&!RETIRED.has(k))assert(seen.has(k),'matchable game missing from the shelf: '+k);
for(const a of js.match(/const RANDOM_ART=\[([^\]]*)\]/)[1].match(/'[^']+'/g).map(x=>x.slice(1,-1)))webpSize(path.join(root,a));

// the hidden select stays: safe-v4, the home ONLINE button and the bot lab read and set #nxMode
const render=js.slice(js.indexOf('function renderPlay(){'),js.indexOf('function renderFriends(){'));
for(const hook of ['id="nxMode"','data-act="match"','data-act="party-play"','.onchange=','class="nx-safe-match-hint"'])assert(render.includes(hook),'play view hook missing: '+hook);
assert(js.includes("neon-play-v1.css?v="),'the OYNA stylesheet must be loaded by neon-social.js');
assert(/\.nx-play-gizli\{position:absolute!important/.test(css),'the select is visually hidden, not removed');
assert(css.includes('.nx-play-bar.solo :is(.nx-social-choice,.nx-play-open,.nx-safe-match-hint){display:none!important}'),'solo games only offer OYUNU AÇ');
assert(css.includes('prefers-reduced-motion'),'reduced motion respected');
// the waiting counts only read the queues (never write), and only every 20 s
const waiting=js.slice(js.indexOf('async function refreshWaiting'),js.indexOf('function paintWaiting'));
assert(!/\b(set|update|remove|runTransaction)\(/.test(waiting),'the waiting counter must only read');
assert(waiting.includes('20000'),'the waiting counter is throttled');
console.log(`PASS: OYNA shelf — ${PLAY_SHELF.length} games with pictures, every matchable game listed, solo games open their page, #nxMode kept for the other layers, read-only waiting counts.`);
