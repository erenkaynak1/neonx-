const {randomInt,randomUUID}=require('node:crypto');
const {conditions,roster}=require('./hl-assets/xox.json');
const players=new Map();
const compatible=conditions.map(()=>new Set());
for(const [id,name,known,tags] of roster){
  players.set(id,{name,tags});
  if(known)for(const i of tags)for(const j of tags)if(i!==j)compatible[i].add(j);
}
const keys=new Map(conditions.map((c,i)=>[c.type+':'+c.value,i]));
const pool=Array.from(keys.values());
function shuffle(items){
  const a=items.slice();
  for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}
  return a;
}
function fresh(){
  for(let i=0;i<500;i++){
    const rows=shuffle(pool).slice(0,3);
    const cols=shuffle(pool.filter(c=>rows.every(r=>compatible[r].has(c)))).slice(0,3);
    if(cols.length!==3)continue;
    const challenge={rows:rows.map(r=>conditions[r]),cols:cols.map(c=>conditions[c])};
    return {challenge,turn:'X',board:Array(9).fill(null),used:[],over:false,winner:null,
      notice:'Boş bir hücreye dokun ve futbolcu ara.',matchRound:randomUUID(),revision:1};
  }
  throw Error('XOX board generation failed');
}
function fits(player,condition){
  return player.tags.includes(keys.get(condition.type+':'+condition.value));
}
const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function play(game,mark,action){
  if(game.over||game.revision!==action.revision||game.matchRound!==action.round)return;
  const g=structuredClone(game),other=mark==='X'?'O':'X';
  if(action.type==='resign'){
    g.winner=other;g.over=true;g.notice='⚑ '+mark+' pes etti.';
  }else{
    if(g.turn!==mark)return;
    if(action.type==='pass')g.notice='↠ '+mark+' turu pas geçti.';
    else if(action.type==='attempt'){
      const {cell,playerId}=action,p=players.get(playerId);
      if(!Number.isInteger(cell)||cell<0||cell>8||g.board[cell]||!p||g.used.includes(playerId))return;
      g.attemptCell=cell;
      if(fits(p,g.challenge.rows[Math.floor(cell/3)])&&fits(p,g.challenge.cols[cell%3])){
        g.board[cell]={mark,player:p.name,playerId};g.used.push(playerId);
        g.notice='✓ '+p.name+' doğru cevap.';
        if(lines.some(line=>line.every(i=>g.board[i]?.mark===mark)))g.winner=mark;
        g.over=!!g.winner||g.board.every(Boolean);
      }else g.notice='✕ '+p.name+' bu iki koşulu birlikte sağlamıyor. Sıra rakibe geçti.';
    }else return;
    if(!g.over)g.turn=other;
  }
  g.revision++;
  return g;
}

// The entire board and score receipt change in one transaction. Never accept a client board or winner.
function transition(ticket,uid,name,input,now){
  if(!ticket||ticket.mode!=='xox'||ticket.expires<=now||ticket.at>now||!ticket.members.includes(uid))return;
  const mark=ticket.members[0]===uid?'X':'O';
  const x={...ticket.xox};
  let game=x.game?JSON.parse(x.game):null;
  if(input.type==='join'){
    x[mark]=name;
    if(!game&&x.X&&x.O)game=fresh();
  }else{
    if(!game||x.offline?.[mark])return;
    if(input.type==='again'){
      if(mark!=='X'||x.offline?.O||!game.over||game.matchRound!==input.round||game.revision!==input.revision||
        Object.keys(ticket.rounds||{}).length>=100)return;
      game=fresh();
    }else{
      if(input.type==='claim'){
        const other=mark==='X'?'O':'X',offline=x.offline?.[other];
        if(!Number.isFinite(offline)||now-offline<45000||x.offline?.[mark])return;
        game=play(game,other,{...input,type:'resign'});
        if(game)game.notice='Rakip 45 saniye içinde geri dönmedi.';
      }else game=play(game,mark,input);
      if(!game)return;
      if(game.over){
        // An empty-board resignation must not manufacture ranked wins.
        game.ranked=!['claim','resign'].includes(input.type)||game.board.some(cell=>cell?.mark===game.winner);
        if(game.ranked){
          const votes=Object.fromEntries(ticket.members.map((member,i)=>
            [member,!game.winner?'draws':game.winner===(i?'O':'X')?'wins':'losses']));
          ticket={...ticket,rounds:{...ticket.rounds,[game.matchRound]:{final:now,votes}}};
        }
      }
    }
  }
  if(game)x.game=JSON.stringify(game);
  return {...ticket,xox:x};
}
async function turn(db,uid,input,now=Date.now()){
  if(typeof input?.match!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(input.match)||
    !['join','again','pass','resign','attempt','claim'].includes(input.type))return null;
  const ticket=db.ref('scoreTickets/'+input.match);
  const current=(await ticket.get()).val();
  if(current?.mode!=='xox'||!current.members.includes(uid))return null;
  const read=async path=>(await db.ref(path).get()).val();
  const [name,ban,rename,maintenance]=await Promise.all([read('social/profiles/'+uid+'/username'),
    read('moderation/suspensions/'+uid),read('moderation/renameRequests/'+uid),read('gameControl/settings/maintenance')]);
  if(!name||maintenance===true||(rename?.active&&rename.oldName===name)||
    (ban&&ban.durationMs!==0&&!(ban.durationMs>0&&ban.at+ban.durationMs<=now)))return null;
  const tx=await ticket.transaction(t=>t?transition(t,uid,name,input,now):null);
  const state=tx.snapshot.val();
  if(!tx.committed||!state)return null;
  return {role:state.members[0]===uid?'host':'guest'};
}
module.exports={turn,play,transition};
