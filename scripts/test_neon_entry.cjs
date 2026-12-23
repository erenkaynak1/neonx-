'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const image=fs.readFileSync(path.join(root,'assets/entry/first-login-v1.png'));
assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Approved image must be a PNG');
assert.equal(image.readUInt32BE(16),941,'Approved artwork width changed');
assert.equal(image.readUInt32BE(20),1672,'Approved artwork height changed');
assert(image.length>200000,'Only the exact full-resolution artwork may be used');
const code=read('side-games/neon-entry-v1.js');
const css=read('side-games/neon-entry-v1.css');
const social=read('social/neon-social.js');
const index=read('neon-shell.html');   // the menu document index.html loads
// the page shows a lossless WebP of the approved PNG (same pixels, smaller download); the PNG stays the source
const webp=fs.readFileSync(path.join(root,'assets/entry/first-login-v1.webp'));
assert.equal(webp.subarray(0,4).toString(),'RIFF','Entry art must be a WebP file');
assert.equal(webp.subarray(8,16).toString(),'WEBPVP8L','Entry art must be lossless WebP (the approved pixels, unchanged)');
{const b=webp.readUInt32LE(21);assert.equal((b&0x3fff)+1,941,'WebP width must match the approved artwork');assert.equal(((b>>14)&0x3fff)+1,1672,'WebP height must match the approved artwork')}
assert(code.includes("new URL('./assets/entry/first-login-v1.webp',document.baseURI)"),'Image asset path missing');
assert(code.includes('viewBox="0 0 941 1672"'),'Image and SVG controls must share source coordinates');
for(const action of ['google','guest','help'])assert(code.includes('data-entry-action="'+action+'"'),'Missing image control '+action);
assert(css.includes('width:min(100vw,56.2799dvh)'),'Responsive image ratio changed');
assert(css.includes('#nxEntry[hidden]'),'Signed-in screen must be hidden');
// the bridge from the Firebase session to the welcome screen lives in social/ or in its own module (neon-entry-auth-v1.js)
const entryAuth=fs.readFileSync(path.join(root,'side-games/neon-entry-auth-v1.js'),'utf8');
assert(social.includes('window.NEON_XI_ENTRY?.resolveAuth?.(user)')||(entryAuth.includes('onAuthStateChanged(auth,user=>entry.resolveAuth(user)')&&!entryAuth.includes('signInAnonymously')),'Entry screen must reuse the primary Firebase auth observer');
// one observer only: either social/ resolves the entry, or the bridge module is loaded exactly once (never both)
assert(social.includes('window.NEON_XI_ENTRY?.resolveAuth?.(user)') ? !index.includes('neon-entry-auth-v1.js') : index.split('neon-entry-auth-v1.js').length - 1 === 1,'Do not load a second delayed Firebase auth observer');
const guestFlow=social.slice(social.indexOf('async function continueAsGuest()'),social.indexOf('async function signOutGoogle()'));
assert(guestFlow.indexOf('await signOut(auth)')<guestFlow.indexOf('await signInAnonymously(auth)'),'Every explicit guest login must replace the previous Firebase identity');
assert(code.includes("api[method]()"),'Buttons must delegate to existing social auth implementation');
assert(code.includes("window.NEON_XI_ENTRY={"),'Welcome controller bridge missing');
assert(code.includes("if(!wasGuest&&!social?.profile)"),'New Google accounts must see the username chooser; guests land on the home screen');
assert(code.includes("guide.hidden=false"),'Help button must open real guide');
for(const file of ['neon-entry-v1.css','neon-entry-v1.js'])assert(index.includes('./side-games/'+file+"?v=20"),'Root must load '+file);
assert(/const VERSION='20\d{6}-[a-z0-9-]+'/.test(read('index.html'))&&/neon-entry-v1\.js\?v=20\d{6}-[a-z0-9-]+/.test(index),'A dated and explicit cache token is required for the menu document and its assets');
new Function(code);
console.log('PASS: approved artwork resolution, pixel-aligned login controls, single auth restoration observer, fresh guest identity per login, persistent sessions and guidance.');
// no sign-in wall: the home opens at once; sign-in is asked only in the social sheet (online, friends, party)
assert(code.includes("entry.dataset.phase='idle';entry.hidden=true;"),'The welcome must start hidden (no sign-in wall)');
assert(!/document\.body\.appendChild\(entry\);\s*document\.body\.classList\.add\('nx-entry-open'\)/.test(code),'The page must not be locked behind the welcome on load');
assert(!/}else{\s*intent='';setBusy\(false\);showWelcome\(\);/.test(code),'A signed-out visitor must not be sent to the welcome');
assert(social.includes("if(window.NEON_IN_APP===true||/; wv\\)/.test(navigator.userAgent||'')){message('Uygulamada Google ile giriş yakında geliyor."),'The social sign-in must explain Google is not available in the app yet');
const homeJs=read('side-games/neon-home-v2.js');
assert(homeJs.includes('profile.classList.toggle("is-pending",pending)')&&read('side-games/neon-home-v2.css').includes('.nxh-profile.is-pending .nxh-profile-copy{visibility:hidden}'),'The profile chip must wait for the saved session instead of flashing "Misafir"');
console.log('neon entry: no sign-in wall OK');
