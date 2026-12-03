// Mobile v4 regression checks: no network, no production accounts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const index=read('index.html'),entry=read('side-games/neon-entry-v1.js'),auth=read('side-games/neon-entry-auth-v1.js'),draft=read('draft-xi/draft.html'),css=read('draft-xi/ui/draft.css'),mic=read('side-games/reverse-xi/reverse-xi.js');
const noImports=s=>s.replace(/^import .*;$/gm,'');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
let passed=0;
function test(name,fn){fn();passed++;console.log('PASS '+name)}
test('index script syntax',()=>new Function(index.match(/<script>\s*(\(async\(\)=>\{[\s\S]*?)<\/script>/)[1]));
test('entry syntax',()=>new Function(entry));
test('auth bridge syntax',()=>new Function(noImports(auth)));
test('reverse module syntax',()=>new AsyncFunction(noImports(mic)));
test('live draft script syntax',()=>new Function(draft.match(/<script>([\s\S]*?)<\/script>/)[1]));
function authScenario({early,user,error,mobile=true}){
 const events={},calls=[],w={addEventListener:(n,cb)=>events[n]=cb};let onUser,onError;
 function mount(){w.NEON_XI_ENTRY={resolveAuth:u=>calls.push(['user',u]),authError:e=>calls.push(['error',e])};events['nx-entry-ready']?.()}
 if(!early)mount();
 new Function('window','document','performance','getApp','getApps','initializeApp','getAuth','onAuthStateChanged',noImports(auth))(w,{documentElement:{dataset:{nxMobileApp:mobile?'1':undefined}}},{mark(){}},()=>({}),()=>[],()=>({}),()=>({}),(a,b,c)=>{onUser=b;onError=c});
 if(error)onError(error);else onUser(user);if(early)mount();return calls;
}
test('returning account before entry mounts',()=>assert.deepEqual(authScenario({early:true,user:{uid:'test'}}),[['user',{uid:'test'}]]));
test('new account before entry mounts',()=>assert.deepEqual(authScenario({early:true,user:null}),[['user',null]]));
test('returning account after entry mounts',()=>assert.deepEqual(authScenario({early:false,user:{uid:'test'}}),[['user',{uid:'test'}]]));
test('network error before entry mounts',()=>assert.deepEqual(authScenario({early:true,error:{code:'auth/network-request-failed'}}),[['error',{code:'auth/network-request-failed'}]]));
test('web path unchanged',()=>assert.deepEqual(authScenario({early:false,mobile:false,user:null}),[['user',null]]));
test('no guest login on pending auth timeout',()=>assert.ok(entry.includes("if(mobile){showRetry('Bağlantı yavaş. Oturum kontrolü sürüyor.');}else{showWelcome()")));
test('live draft auto-pick uses safe area',()=>{assert.ok(draft.includes('id="otomatik"'));assert.ok(css.includes('max(24px,env(safe-area-inset-top,0px))'));assert.ok(css.includes('body.dx #otomatik{min-height:44px'))});
test('microphone retry both turns',()=>{assert.ok(mic.includes("showMicPermission('name',e)"));assert.ok(mic.includes("showMicPermission('imitation',e)"));assert.ok(mic.includes('button.click()'))});

const home=read('side-games/neon-home-v2.js'),draftJs=read('draft-xi/ui/draft.mjs');
const singleAction=home.match(/single:(\(\)=>\{[^}]+\})/)[1];
function route(mobile){const location={};new Function('location','document','DRAFT','('+singleAction+')();')(location,{documentElement:{dataset:{nxMobileApp:mobile?'1':undefined}}},'./draft-xi/draft.html');return location.href}
test('mobile quick play opens mode menu',()=>assert.equal(route(true),'./draft-xi/draft.html?kaynak=uygulama'));
test('web quick play still opens bot',()=>assert.equal(route(false),'./draft-xi/draft.html?mod=bot'));
test('no automatic mode selection on mobile CTA',()=>assert.ok(!route(true).includes('mod=')));
test('five distinct mode controls',()=>{const menu=draft.split('id="modlar"')[1].split('id="ayar"')[0];for(const attr of ['data-mod="iki"','data-mod="bot"','data-online','data-match','data-mod="turnuva"'])assert.ok(menu.includes(attr))});
test('local bot tournament controls registered',()=>assert.ok(draftJs.includes('openMode(b.dataset.mod)')));
test('web extra mode hidden and mobile card uses grid',()=>{assert.ok(css.includes('body.dx .dx-mobile-match{display:none!important}'));assert.ok(css.includes('body.dx .dx-mobile-match{display:grid!important}'))});
const mobileFn=draftJs.slice(draftJs.indexOf('async function mobileOnlineChoice'),draftJs.indexOf('onlineButton?.addEventListener'));
const calls=[],copy={textContent:'test'},button={disabled:false,querySelector:()=>copy},controls=[button,{disabled:false}];
await new AsyncFunction('mobileMenu','document','window','button',mobileFn+"\nawait mobileOnlineChoice(button,'friends');await mobileOnlineChoice(button,'match');")(true,{querySelectorAll:()=>controls},{NEON_ARCADE_UI:{choose:async(...args)=>calls.push(args)}},button);
test('online and matchmaking dispatch correct choices',()=>assert.deepEqual(calls,[['draftxi','friends'],['draftxi','match']]));
test('menu controls unlock after actions',()=>{assert.ok(controls.every(x=>!x.disabled));assert.equal(copy.textContent,'test')});

console.log(passed+' checks passed. Browser, Firebase network and real Android hardware are not covered.');
