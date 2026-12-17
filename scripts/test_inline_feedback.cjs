const fs=require('fs'),assert=require('assert'),read=p=>fs.readFileSync(p,'utf8');
const home=read('side-games/neon-home-v2.js'),safety=read('social/neon-safety-v1.js'),admin=read('admin/index.html');
assert.ok(home.includes('<details class="nx-feedback-section" data-nx-feedback>'));
assert.ok(home.includes('feedbackSection.dataset.nxFeedback'));
assert.ok(!home.includes('github.com/erenkaynak1/neonx-/issues/new'));
assert.ok(safety.includes("document.querySelectorAll('[data-feedback-mount]').forEach(mountFeedback)"));
const src=safety.slice(safety.indexOf('const FEEDBACK_KINDS='),safety.indexOf('function mountFeedback'));
let sent=[];const S={user:{uid:'demo'}},report=async data=>sent.push(data);
const submit=new Function('S','report',src+'\nreturn submitFeedback')(S,report);
(async()=>{for(const k of ['complaint','bug','suggestion','note']){await submit(k,' test ');assert.deepEqual(sent.at(-1),{kind:k,reason:'feedback',text:'test'});assert.ok(admin.includes('value="'+k+'"'))}
await assert.rejects(submit('note',' '));await assert.rejects(submit('note','x'.repeat(601)));await assert.rejects(submit('bad','test'));S.user=null;await assert.rejects(submit('note','test'));assert.equal(sent.length,4);console.log('Inline feedback contracts passed');})().catch(e=>{console.error(e);process.exit(1)});
