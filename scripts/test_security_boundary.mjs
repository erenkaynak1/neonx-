import results from '../backend/results.cjs';
import hl from '../backend/higher-lower.cjs';
const players=JSON.parse(readFileSync('side-games/higher-lower/data/players.json'));
import deletion from '../backend/cleanup.cjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {initializeTestEnvironment,assertFails as deny,assertSucceeds as ok} from '@firebase/rules-unit-testing';
import {ref,get,set,update,remove,serverTimestamp as time} from 'firebase/database';
import match from '../backend/match.cjs';
const env=await initializeTestEnvironment({projectId:'demo-neonxi-boundary',database:{rules:readFileSync('security/database.rules.json','utf8')}});
const db=id=>env.authenticatedContext(id).database();
const a=db('a'), b=db('b'), c=db('c');
const p='social/parties/team', invite='social/partyInvites/b/team',pending='social/partyPending/team';
const member={username:'Player',ready:false,joinedAt:1};
try{
 await env.clearDatabase();
 await ok(set(ref(a,p),{leaderUid:'a',members:{a:member},createdAt:time()}));
 await deny(get(ref(c,p)));
 await deny(remove(ref(c,p)));
 await deny(set(ref(c,p+'/members/c'),member));
 await deny(set(ref(c,'social/partyInvites/c/team'),{fromUid:'c',createdAt:time()}));
 await ok(set(ref(a,invite),{fromUid:'a',createdAt:time()}));
 await ok(get(ref(b,p)));
 await ok(update(ref(b),{[p+'/members/b']:member,[invite]:null}));
 await ok(set(ref(b,p+'/members/b/ready'),true));
 await deny(set(ref(b,p+'/leaderUid'),'b'));
 await deny(set(ref(b,p+'/launch'),{mode:'xox'}));
 await ok(set(ref(a,pending),{hostUid:'a'}));
 await ok(set(ref(b,pending+'/acks/b'),time()));
 await deny(remove(ref(b,pending)));
 await ok(remove(ref(b,p+'/members/b')));
 await deny(set(ref(b,p+'/members/b'),member));
 const identity=(db,uid,key,username)=>update(ref(db),{['social/profiles/'+uid]:{key,username},['social/usernames/'+key]:uid});
 await ok(identity(a,'a','cagri','Çağrı'));
 await deny(identity(b,'b','cagri','Cagri'));
 await deny(identity(b,'b','another','Çağrı'));
 await deny(set(ref(a,'social/usernames/extra'),'a'));
 await deny(remove(ref(a,'social/profiles/a')));
 await ok(update(ref(a),{'social/profiles/a/username':'Lime','social/profiles/a/key':'lime','social/profiles/a/usernameChangeUsed':true,'social/usernames/cagri':null,'social/usernames/lime':'a'}));
 await deny(remove(ref(a,'social/profiles/a/usernameChangeUsed')));
 await deny(set(ref(a,'social/profiles/a/googleEmail'),'old'));
 const live='rooms/CT-1234';
 await ok(set(ref(a,live),{hostUid:'a',roster:{a:true,b:true},status:'waiting'}));
 await deny(get(ref(c,live)));
 await deny(remove(ref(c,live)));
 await deny(set(ref(c,live+'/roster/c'),true));
 await deny(set(ref(b,live+'/hostUid'),'b'));
 await ok(set(ref(b,live+'/actions/one'),{uid:'b',kind:'connect'}));
 await deny(set(ref(b,live+'/actions/two'),{uid:'a',kind:'connect'}));
 await ok(remove(ref(a,live)));
 const room='reverseXI/rooms/ABCDEF';
 await ok(set(ref(a,room),{status:'waiting',hostUid:'a',players:{A:{uid:'a'}}}));
 await ok(get(ref(b,room)));
 await ok(update(ref(b,room),{'players/B':{uid:'b'},status:'playing'}));
 await ok(update(ref(b,room),{reverseOriginal:'test',phase:'imitate',answerBy:'b'}));
 await ok(get(ref(a,room)));
 await deny(get(ref(c,room)));
 await deny(set(ref(c,room+'/players/B'),{uid:'c'}));
 await deny(remove(ref(c,room)));
 await deny(remove(ref(b,room)));
 for(const queue of ['social/matchQueues/xox','social/universalQueuesV2/random']){
   await ok(set(ref(a,queue+'/a'),{uid:'a',username:'A',status:'waiting',joinedAt:time(),seenAt:time()}));
   await deny(get(ref(c,queue)));
   await deny(get(ref(c,queue+'/a')));
   await ok(get(ref(a,queue+'/a')));
   await ok(get(ref(c,'social/queueCounts')));
   await deny(set(ref(c,'social/queueCounts'),{count:999}));
   await deny(remove(ref(c,queue)));
   await deny(remove(ref(c,queue+'/a')));
   await deny(set(ref(a,queue+'/a/status'),'matched'));
   await ok(set(ref(a,queue+'/a/seenAt'),time()));
   await ok(remove(ref(a,queue+'/a')));
 }
 const report={kind:'content',by:'b',at:time(),text:'ok'};
 for(const extra of [{extra:true},{at:1},{target:'x'.repeat(129)},{name:5}])await deny(set(ref(b,'social/reports/bad'),{...report,...extra}));
 await ok(set(ref(b,'social/reports/good'),report));
 await env.withSecurityRulesDisabled(ctx=>set(ref(ctx.database(),'moderation/suspensions/c'),{at:1,durationMs:-1}));
 await deny(set(ref(c,'social/usernames/test'),'c'));
 await deny(set(ref(c,'social/profiles/c'),{username:'New'}));
 for(const mode of ['xox','random','imposter','reverse']){
   const q=Object.fromEntries(['a','b','c','d'].map((uid,i)=>[uid,{uid,joinedAt:i,seenAt:i?40000:1,status:'waiting'}]));
   const result=match.pair(q,mode,40000);
   assert.equal(result.b.hostUid,'b');assert.equal(result.b.roomCode,result.c.roomCode);
   assert.equal(result.a.status,'waiting');assert.equal(result.b.members.length,mode==='imposter'?3:2);
   assert.equal(match.pair(result,mode,40000),undefined);
 }
 const win={wins:1,games:1,losses:0,draws:0};
 for(const [stats,board] of [['stats','leaderboards/allTime'],['weeklyStats/2026-W53','leaderboards/weekly/2026-W53']]){
   const own=ref(a,'social/'+stats+'/a'), ranking=ref(a,'social/'+board+'/a');
   await deny(set(own,{...win,wins:100000,games:100000}));
   await deny(set(ranking,{username:'Player',wins:100000}));
   await deny(set(own,win));
   await deny(set(ranking,{username:'Player',...win}));
   await deny(update(own,{wins:2}));
   await deny(remove(own));
 }
 await env.withSecurityRulesDisabled(async context=>{
   const admin=context.database(), social=admin.ref('social');
   await social.update({'usernames/oldname':'old','leaderboards/weekly/2020-W01/old':1,'leaderboards/weekly/2020-W01/b':2,'partyInvites/b/oldparty':{fromUid:'old'},'reports/r1':{by:'old'},'profiles/old':{username:'oldname'}});
   await deletion.cleanup(admin,'old');
   await deletion.cleanup(admin,'old');
   for(const key of ['usernames/oldname','leaderboards/weekly/2020-W01/old','partyInvites/b/oldparty','reports/r1','profiles/old'])assert.equal((await social.child(key).get()).val(),null,key);
   await social.update({'reports/expired':{at:Date.UTC(2026,1,28)},'reports/new':{at:Date.UTC(2026,2,1)}});
   assert.equal(await deletion.expireReports(admin,Date.UTC(2026,7,31)),1);
   assert.equal((await social.child('reports/expired').get()).exists(),false);
   assert.equal((await social.child('reports/new').get()).exists(),true);
   assert.equal((await social.child('leaderboards/weekly/2020-W01/b').get()).val(),2);
 });
 await deny(set(ref(a,'social/hlSessions/a'),{score:9000}));
 await deny(set(ref(a,'social/higherLower/allTime/a'),{username:'Player',best:10000}));
 await deny(set(ref(a,'social/leaderboards/allTime/a/hlBest'),10000));
 await deny(set(ref(a,'social/leaderboards/weekly/2026-W53/a/hlBest'),10000));
 await env.withSecurityRulesDisabled(async context=>{
   const admin=context.database(), now=Date.UTC(2026,11,28,12);
   await admin.ref('social/profiles/ranked').set({username:'Ranked'});
   const send=(input,t)=>hl.turn(admin,'ranked',input,now+t);
   const start={action:'start',question:'caps'};
   assert.equal(await send({...start,score:10000},0),null);
   const first=await send(start,0);
   assert.equal(first.score,0);
   assert.equal(first.used,undefined);
   const answer=(t,correct)=>{
     const sorted=players.filter(p=>[t.stay,t.chal].includes(p.id)).sort((x,y)=>y.caps-x.caps);
     return {action:'pick',session:t.session,round:t.score,pick:sorted[correct?0:1].id};
   };
   const pick=answer(first,true);
   assert.equal(await send({...pick,session:'invalid'},1050),null);
   assert.equal(await send({...pick,pick:-1},1200),null);
   assert.equal(await send(pick,50),null);
   const replies=await Promise.all([send(pick,2000),send(pick,2000)]);
   assert.equal(replies.filter(Boolean).length,1);
   const next=replies.find(Boolean);
   assert.equal(next.score,1);
   assert.equal(await send(pick,4000),null);
   const last=await send(answer(next,false),6000);
   assert.equal(last.done,true);assert.equal(last.score,1);
   assert.equal(await send(answer(next,true),8000),null);
   for(const path of ['allTime','weekly/2026-12-28']){
     const row=admin.ref('social/higherLower/'+path+'/ranked');
     assert.equal((await row.get()).val().best,1);
     assert.equal((await row.get()).val().verified,true);
     await deny(update(ref(db('ranked'),'social/higherLower/'+path+'/ranked'),{best:10000}));
   }
   await admin.ref('moderation/suspensions/ranked').set({at:now,durationMs:60000});
   assert.equal(await send(start,9000),null);
 });
 await deny(set(ref(a,'social/resultReceipts/a/forged'),{result:'wins'}));
 await deny(set(ref(a,'social/headToHead/a/b'),win));
 await env.withSecurityRulesDisabled(async context=>{
   await context.database().ref('scoreTickets/board').set({mode:'xox',members:['a','b'],expires:Date.now()+60000,xox:{game:'{}'}});
 });
 await ok(get(ref(a,'scoreTickets/board/xox')));
 await ok(get(ref(b,'scoreTickets/board/xox')));
 await deny(get(ref(c,'scoreTickets/board/xox')));
 await deny(get(ref(a,'scoreTickets/board')));
 await deny(set(ref(a,'scoreTickets/board/xox/offline/O'),time()));
 await deny(set(ref(a,'scoreTickets/board/xox/offline/X'),1));
 await ok(set(ref(a,'scoreTickets/board/xox/offline/X'),time()));
 await deny(remove(ref(b,'scoreTickets/board/xox/offline/X')));
 await ok(remove(ref(a,'scoreTickets/board/xox/offline/X')));
 await deny(set(ref(a,'scoreTickets/board/xox/game'),'{}'));
 await deny(set(ref(a,'scoreTickets/test'),{members:['a','b']}));
 await env.withSecurityRulesDisabled(async context=>{
   const admin=context.database(), now=Date.UTC(2026,11,28,12);
   await admin.ref('social/profiles').update({'left/username':'Left','right/username':'Right'});
   const play=(uid,result,matchId='test:board1')=>results.submit(admin,uid,{result,matchId},now+3000);
   assert.equal(await play('left','wins'),null);
   assert.equal(await results.issue(admin,'test','twin',['left','right'],now),true);
   assert.equal(await results.issue(admin,'test','twin',['left','third'],now),false);
   assert.equal(await play('third','wins'),null);
   assert.equal((await play('left','wins')).status,'pending');
   assert.equal(await play('left','losses'),null);
   await results.settle(admin,'test','board1',now+3100);
   assert.equal((await admin.ref('social/stats/left').get()).exists(),false);
   assert.equal((await play('right','losses')).status,'confirmed');
   await Promise.all([1,2].map(()=>results.settle(admin,'test','board1',now+4000)));
   for(const key of ['stats/left/wins','weeklyStats/2026-12-28/right/losses','headToHead/left/right/games','leaderboards/allTime/left/wins','leaderboards/weekly/2026-12-28/right/games'])
     assert.equal((await admin.ref('social/'+key).get()).val(),1,key);
   await deny(update(ref(db('left'),'social/leaderboards/allTime/left'),{wins:2}));
   await deny(remove(ref(db('left'),'social/resultReceipts/left')));
   assert.equal(await results.issue(admin,'test2','draftxi',['left','right'],now),true);
   await play('left','wins','test2');
   assert.equal((await play('right','wins','test2')).status,'pending');
   await results.settle(admin,'test2','main',now+4000);
   assert.equal((await admin.ref('social/stats/left/games').get()).val(),1);
   assert.equal(await results.submit(admin,'right',{matchId:'test:board2',result:'wins'},now+results.TTL),null);
 });
 await env.withSecurityRulesDisabled(async context=>{
   const admin=context.database();
   await admin.ref('social/profiles/legacy').set({
     username:'Example',avatar:'cat',accountType:'guest',displayName:'Example User',
     googleEmail:'example@example.invalid',personalAvatarSet:{cat:true}
   });
 });
 for(const other of [db('other'),env.unauthenticatedContext().database()]){
   await deny(get(ref(other,'social/profiles')));
   await deny(get(ref(other,'social/profiles/legacy')));
   for(const field of ['googleEmail','displayName','personalAvatarSet'])
     await deny(get(ref(other,'social/profiles/legacy/'+field)));
   for(const field of ['username','avatar'])await ok(get(ref(other,'social/profiles/legacy/'+field)));
 }
 await ok(get(ref(db('legacy'),'social/profiles/legacy')));
 await env.withSecurityRulesDisabled(async context=>{
   const admin=context.database(),row=admin.ref('social/profiles/legacy');
   assert.equal((await deletion.cleanLegacyProfiles(admin)).affected,1);
   assert.ok((await row.child('googleEmail').get()).exists());
   assert.equal((await deletion.cleanLegacyProfiles(admin,{apply:true})).removed,2);
   assert.equal((await deletion.cleanLegacyProfiles(admin,{apply:true})).removed,0);
   assert.deepEqual((await row.get()).val(),{username:'Example',avatar:'cat',accountType:'guest',personalAvatarSet:{cat:true}});
 });
 console.log('Security boundary tests passed');
}finally{await env.cleanup()}
