import assert from 'node:assert/strict';
import {format,notify,summary} from '../bot-worker/moderation.js';
const env={MOD_BOT_EMAIL:'bot@example.invalid',MOD_BOT_PASSWORD:'fake',MOD_FIREBASE_API_KEY:'fake',TELEGRAM_CHAT_ID:'123'};
let cursor=null,sent=[],writes=0;
globalThis.fetch=async (url,opts={})=>{
 const u=new URL(url);if(u.hostname==='identitytoolkit.googleapis.com')return Response.json({idToken:'fake'});
 if(u.pathname.endsWith('/cursor.json')){if(opts.method==='PUT'){cursor=JSON.parse(opts.body);writes++;}return Response.json(cursor);}
 if(u.pathname.endsWith('/reports.json'))return Response.json({a:{kind:'player',reason:'name',name:'private',text:'private text',at:0},b:{kind:'bug',at:1}});
 if(u.pathname.endsWith('/reviews.json'))return Response.json({a:{e:{status:'resolved',at:5}}});
 throw Error('unexpected fetch');
};
assert(!format('a',{name:'private',text:'private text'}).includes('private'));
await assert.rejects(notify(env,async()=>false));assert.equal(writes,0);
await notify(env,async msg=>{sent.push(msg);return true;});assert.equal(cursor,'b');assert.equal(sent.length,2);
await notify(env,async()=>{throw Error('duplicate');});assert.equal(writes,2);
assert.match(await summary(env,'/hatalar'),/1/);
assert.match(await summary(env,'/istatistik'),/1 çözüldü/);
await notify({},async()=>{throw Error('disabled');});
console.log('Moderation mock tests passed');
