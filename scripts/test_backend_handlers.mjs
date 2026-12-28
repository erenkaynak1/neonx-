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
  const rejected={code:'failed-precondition'};
  for(const [uid,result] of [['one','wins'],['two','losses']]){
    await assert.rejects(fn.submitMatchResult.run(request(uid,{...data,result})),rejected);
    await assert.rejects(fn.submitMatchResult.run(request(uid,{matchId:match+':forfeit',result})),rejected);
  }
  const send=(uid,type,extra={})=>fn.xoxTurn.run(request(uid,{match,type,...extra}));
  const board=async()=>JSON.parse(await read('scoreTickets/'+match+'/xox/game'));
  await assert.rejects(send('third','join'),rejected);
  assert.equal((await send('one','join')).role,'host');
  assert.equal((await send('two','join')).role,'guest');
  const {roster,conditions}=require('./hl-assets/xox.json');
  const index=c=>conditions.findIndex(item=>item.type===c.type&&item.value===c.value);
  let g=await board();
  const round=g.matchRound;
  // A completed grid with no line is a draw even when a client supplies a winner.
  const {play}=require('./xox.cjs');
  const drawGame=structuredClone(g);
  drawGame.board=[...'XOXXOOOX'].map(mark=>({mark})).concat(null);
  const lastCell=roster.find(p=>p[3].includes(index(g.challenge.rows[2]))&&p[3].includes(index(g.challenge.cols[2])));
  const draw=play(drawGame,'X',{type:'attempt',round,revision:g.revision,cell:8,playerId:lastCell[0],winner:'X'});
  assert.equal(draw.over,true);assert.equal(draw.winner,null);
  const move=(uid,type,extra={})=>send(uid,type,{round,revision:g.revision,...extra});
  const answers=Array.from({length:9},(_,i)=>roster.filter(p=>p[3].includes(index(g.challenge.rows[Math.floor(i/3)]))&&
    p[3].includes(index(g.challenge.cols[i%3]))).map(p=>p[0]));
  assert.ok(answers.every(ids=>ids.length));
  await assert.rejects(move('two','pass'),rejected);
  await assert.rejects(move('one','claim'),rejected);
  const offline=db.ref('scoreTickets/'+match+'/xox/offline/O');
  await offline.set(Date.now()-2000);
  await assert.rejects(move('one','claim'),rejected);
  await offline.remove();
  await assert.rejects(move('one','attempt',{cell:9,playerId:answers[0][0]}),rejected);
  await assert.rejects(move('one','attempt',{cell:0,playerId:-1}),rejected);
  await assert.rejects(move('one','again'),rejected);
  const wrong=roster.find(p=>!answers[0].includes(p[0]))[0];
  await move('one','attempt',{cell:0,playerId:wrong,winner:'X'});
  await assert.rejects(move('one','pass'),rejected);
  g=await board();
  assert.equal(g.board[0],null);assert.equal(g.turn,'O');assert.equal(g.winner,null);
  await move('two','pass');g=await board();
  const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  const cells=lines.map(l=>l.sort((a,b)=>answers[a].length-answers[b].length)).find(l=>{
    const ids=new Set();for(const i of l)ids.add(answers[i].find(id=>!ids.has(id)));
    return ids.size===3&&!ids.has(undefined);
  });
  assert.ok(cells);
  for(const cell of cells){
    const playerId=answers[cell].find(id=>!g.used.includes(id));
    const action={cell,playerId};
    const concurrent=await Promise.allSettled([move('one','attempt',action),move('one','attempt',action)]);
    assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1);
    g=await board();
    assert.equal(g.board[cell].mark,'X');
    if(!g.over){
      await assert.rejects(move('two','attempt',{cell,playerId:wrong}),rejected);
      await assert.rejects(move('two','attempt',{cell:(cell+1)%9,playerId}),rejected);
      await move('two','pass');g=await board();
    }
  }
  assert.equal(g.winner,'X');assert.equal(g.over,true);
  await assert.rejects(move('two','again'),rejected);
  await assert.rejects(move('one','pass'),rejected);
  await fn.applyMatchResult.run({params:{match,round}});
  await fn.applyMatchResult.run({params:{match,round}});
  assert.equal(await read('social/leaderboards/allTime/one/wins'),1);
  assert.equal(await read('social/stats/two/losses'),1);
  await move('one','again');
  await assert.rejects(move('one','pass'),rejected);
  const second=await board();
  assert.notEqual(second.matchRound,round);
  await send('two','resign',{round:second.matchRound,revision:second.revision});
  assert.equal((await board()).ranked,false);
  assert.equal(await read('scoreTickets/'+match+'/rounds/'+second.matchRound),null);
  await send('one','again',{round:second.matchRound,revision:2});
  const third=await board();
  const valid=roster.find(p=>p[3].includes(index(third.challenge.rows[0]))&&p[3].includes(index(third.challenge.cols[0])));
  await send('one','attempt',{round:third.matchRound,revision:1,cell:0,playerId:valid[0]});
  await offline.set(Date.now()-46000);
  await send('one','claim',{round:third.matchRound,revision:2});
  assert.equal((await board()).winner,'X');
  assert.equal((await board()).ranked,true);
  const game=await fn.higherLowerTurn.run(request('one',{action:'start',question:'caps'}));
  assert.equal(game.score,0);
  assert.notEqual(game.stay,game.chal);
  await assert.rejects(async()=>fn.verifyJudgeApp.run({app:{appId:'other'}}),{code:'permission-denied'});
  assert.equal((await fn.verifyJudgeApp.run({app:{appId:'demo-app'}})).allowed,true);
  console.log('Backend handler integration passed');
}finally{
  await require('firebase-admin/app').deleteApp(db.app);
}
