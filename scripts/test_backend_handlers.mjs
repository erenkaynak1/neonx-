import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../backend/index.cjs',import.meta.url));
const host=process.env.FIREBASE_DATABASE_EMULATOR_HOST;
assert.match(host||'',/^(127\.0\.0\.1|localhost):[0-9]+$/);
const projectId='demo-neonxi-moderation';
process.env.GCLOUD_PROJECT=projectId;
process.env.FIREBASE_CONFIG=JSON.stringify({projectId,databaseURL:'https://'+projectId+'-default-rtdb.firebaseio.com'});
process.env.NEON_WEB_APP_ID='demo-app';
const fn=require('./index.cjs');
const db=require('firebase-admin/database').getDatabase();
const read=async path=>(await db.ref(path).get()).val();
const event=async(uid)=>({data:{after:await db.ref('social/matchQueues/xox/'+uid).get()},params:{mode:'xox',uid}});
const request=(uid,data)=>({auth:{uid},data});
try{
  assert.equal(db.app.options.projectId,projectId);
  await db.ref().set(null);
  for(const uid of ['one','two']){
    await db.ref('social/profiles/'+uid).set({username:uid});
    const now=Date.now();
    await db.ref('social/matchQueues/xox/'+uid).set({uid,status:'waiting',username:uid,joinedAt:now,seenAt:now});
    await fn.matchPlayers.run(await event(uid));
    assert.equal(await read('social/queueCounts/matchQueues/xox/count'),uid==='one'?1:0);
  }
  const first=await read('social/matchQueues/xox/one');
  assert.equal(first.status,'matched');
  await fn.matchPlayers.run(await event(first.hostUid));
  const match=first.matchId;
  const data={matchId:match+':board1',result:'wins'};
  await assert.rejects(fn.submitMatchResult.run({data}),{code:'unauthenticated'});
  await assert.rejects(fn.submitMatchResult.run(request('third',data)),{code:'failed-precondition'});
  assert.equal((await fn.submitMatchResult.run(request('one',data))).status,'pending');
  assert.equal((await fn.submitMatchResult.run(request('two',{...data,result:'losses'}))).status,'confirmed');
  await fn.applyMatchResult.run({params:{match,round:'board1'}});
  assert.equal(await read('social/leaderboards/allTime/one/wins'),1);
  assert.equal(await read('social/stats/two/losses'),1);
  const game=await fn.higherLowerTurn.run(request('one',{action:'start',question:'caps'}));
  assert.equal(game.score,0);
  assert.notEqual(game.stay,game.chal);
  await assert.rejects(async()=>fn.verifyJudgeApp.run({app:{appId:'other'}}),{code:'permission-denied'});
  assert.equal((await fn.verifyJudgeApp.run({app:{appId:'demo-app'}})).allowed,true);
  console.log('Backend handler integration passed');
}finally{
  await require('firebase-admin/app').deleteApp(db.app);
}
