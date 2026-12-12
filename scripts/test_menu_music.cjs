const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const events = {};
const listen = (name, fn) => { events[name] = fn; };
const root = {dataset:{nxMusic:'menu'}};
const doc = {documentElement:root,addEventListener:listen,defaultView:{addEventListener:listen}};
const frame = {style:{},contentDocument:doc,addEventListener:listen};
let track, update, next;
class Audio {
  constructor(){ assert.ok(!track); track=this; this.paused=true; this.currentTime=0; }
  play(){ this.paused=false; return Promise.resolve(); }
  pause(){ this.paused=true; }
}
const win = {addEventListener:listen};
const document = {createElement:()=>frame,body:{replaceChildren(){}},currentScript:{src:'https://example.org/side-games/player.js'},addEventListener:listen};
const ctx = {self:win,top:win,window:win,document,Audio,URL,location:{href:'https://example.org/'},
  performance:{now:()=>0},requestAnimationFrame:fn=>next=fn,cancelAnimationFrame:()=>next=null,
  MutationObserver:class {constructor(fn){update=fn;} observe(){} disconnect(){} }};
vm.runInNewContext(fs.readFileSync('side-games/neon-menu-music-v1.js','utf8'),ctx);
(async()=>{
  events.load();
  await new Promise(setImmediate);
  track.currentTime=42;
  events.load(); // next document, same music
  assert.equal(track.paused,false);
  root.dataset.nxMusic='game'; update();
  next(200);
  assert.ok(track.volume>0 && track.volume<.08);
  next(500);
  assert.ok(track.paused);
  events.pointerdown();
  assert.ok(track.paused);
  root.dataset.nxMusic='menu'; update();
  assert.equal(track.paused,false);
  assert.equal(track.currentTime,42);
  document.hidden=true; events.visibilitychange();
  assert.ok(track.paused);
  console.log('PASS: continuous track, fade, gameplay lock, menu resume and background pause');
})();
