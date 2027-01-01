// Run the actual draft snapshot, match card and profile callbacks without Firebase.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const part = (path, start, end) => {
  const s = read(path), i = s.indexOf(start), j = s.indexOf(end, i);
  assert.ok(i >= 0 && j > i, path);
  return s.slice(i, j);
};
const state = { user: {uid:'local'}, profile: {avatar:'a17'}, userOffs: [] };
let data, faces = [], listener, calls = 0;
const context = vm.createContext({
  window: {NEON_SOCIAL:{profileUid:'local',profile:state.profile}},
  document: {currentScript:{src:'https://example.org/social/neon-avatars-v1.js'},querySelectorAll:()=>faces},
  URL, state, db:{}, ref:(_,path)=>path, onValue(path,fn) {
    assert.equal(path,'social/profiles/remote/avatar');
    calls++; listener=fn; return ()=>{};
  },
  Q:new Set(['draft']), sessionStorage:{getItem:()=>JSON.stringify(data)},
  planTaktik:()=>({}), HAVUZ_BY_ID:{},
});
vm.runInContext(read('social/neon-avatars-v1.js') +
  part('social/neon-social.js','const draftPeers =','function clearUserBindings') +
  part('draft-xi/ui/draft.mjs','const publicAvatar =','function finish()') +
  part('draft-xi/ui/mac.mjs','function fromDraft()', '// classic shirt numbers') +
  'globalThis.publicId=publicAvatar;',context);
const A=context.window.NEON_AVATARS;
assert.equal(context.myAvatar(),'a17');
assert.equal(context.publicId('a17'),'');
assert.equal(context.publicId('a18'),'');
assert.equal(context.publicId('a16'),'a16');
function cards(extra={},home={},away={}) {
  data={home:{slots:{},...home},away:{slots:{},...away},...extra};
  const d=context.fromDraft();
  faces=[d.home,d.away].map(t=>({dataset:{draftOwner:t.portraitOwner || ''},innerHTML:'initial'}));
  context.syncDraftFaces();
}
cards({online:{me:1,opponent:'remote'}});
assert.equal(faces[1].innerHTML,'initial');
state.profileReady=true;
context.syncDraftFaces();
assert.equal(faces[1].innerHTML,A.html('a17'));
listener({val:()=> 'a18'});
assert.equal(faces[0].innerHTML,A.html('a18'));
cards({online:{me:0,opponent:'remote'}});
assert.equal(faces[1].innerHTML,A.html('a18'));
assert.equal(calls,1);
listener({val:()=> 'a05'});
assert.equal(faces[1].innerHTML,A.html('a05'));
state.profile.avatar='';
context.syncDraftFaces();
assert.equal(faces[0].innerHTML,A.html(A.pick('local')));
assert.equal(context.myAvatar(),A.pick('local'));
cards({mod:'iki'});
assert.equal(faces[1].innerHTML,'initial');
cards({turnuva:{}},{bot:true},{bot:false});
assert.equal(faces[0].innerHTML,'initial');
assert.equal(faces[1].innerHTML,A.html(A.pick('local')));
cards({turnuva:{oda:{ben:1}}},{uid:'remote'},{uid:'local'});
assert.equal(faces[0].innerHTML,A.html('a05'));
assert.equal(faces[1].innerHTML,A.html(A.pick('local')));
cards({online:{me:1}},{portraitUid:'remote'});
assert.equal(faces[0].innerHTML,A.html('a05'));
cards({online:{me:1,opponent:'bad/path'}});
assert.equal(calls,1);
console.log('Draft XI avatar checks passed');
