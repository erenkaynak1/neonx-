const fs = require('node:fs');
const assert = require('node:assert/strict');
const source = fs.readFileSync('neon-consent-v1.js', 'utf8');
const store = new Map();
function boot(android=false) {
  const ids={}, tags=[], dialogs=[];
  const element = () => ({
    style:{}, append(){}, setAttribute(){}, addEventListener(){},
    attachShadow:()=>({getElementById:id=>ids[id] ||= { hidden:id==='options',focus(){} }}),
    showModal(){ dialogs.push(this); }, close(){}, remove(){}
  });
  const document = {
    createElement:element, currentScript:{src:'https://example.test/neon-consent-v1.js'},
    documentElement:{appendChild(){}}, head:{appendChild:s=>tags.push(s.src)}
  };
  const win = {addEventListener(){}, dispatchEvent(){}, Capacitor:{
    isNativePlatform:()=>android, getPlatform:()=>android?'android':'web'
  }};
  const storage = {getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
  new Function('window','top','self','document','navigator','location','localStorage',source)(
    win,win,win,document,{userAgent:''},{hostname:'example.test',reload(){}},storage);
  return {api:win.NEON_CONSENT, dialogs, tags, ids};
}
const web=boot();
web.api.account(null);
assert.equal(web.dialogs.length,0);
assert.deepEqual(web.tags,[]);
web.api.account('guest');
web.api.account('guest');
assert.equal(web.dialogs.length,1);
web.ids.no.onclick();
assert.equal(web.api.get().ads,false);
assert.deepEqual(web.tags,[]);
const again=boot();
again.api.account('guest');
assert.equal(again.dialogs.length,0);
again.api.account('other');
assert.equal(again.dialogs.length,1);
again.ids.yes.onclick();
assert.equal(again.tags.length,2);
const saved=boot();
assert.deepEqual(saved.tags,[]);
saved.api.account('other');
assert.equal(saved.tags.length,2);
assert.equal(saved.dialogs.length,0);
saved.api.open();
assert.equal(saved.dialogs.length,1);
saved.ids.no.onclick();
assert.equal(saved.api.get().ads,false);
const granular=boot();
granular.api.account('granular');
granular.ids.more.onclick();
granular.ids.analytics.checked=true;
granular.ids.more.onclick();
assert.equal(granular.tags.length,1);
assert.match(granular.tags[0],/googletagmanager/);
const app=boot(true);
app.api.account('guest');
assert.equal(app.dialogs.length,1);
app.ids.yes.onclick();
assert.equal(app.api.get().ads,true);
assert.equal(app.api.get().analytics,false);
assert.deepEqual(app.tags,[]);
const next=boot(true);
next.api.account('guest');
assert.equal(next.dialogs.length,0);
assert.equal(next.api.get().ads,true);
next.api.account(null);
assert.equal(next.api.get(),null);
console.log('Account consent checks passed');
