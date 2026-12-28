import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = file => fs.readFileSync('side-games/career-twin/'+file,'utf8');
const extra = JSON.parse(read('data/career-additions.json'));
let source;
await vm.runInNewContext(read('game-loader-v2.js'), {
  fetch:async()=>({ok:true,text:async()=>read('game.js')}),
  eval:code=>{source=code},console
});
const body=source.slice(source.indexOf('let master;'),source.indexOf('const all=new Map();master.forEach'));
const apply=vm.runInNewContext('(async(window,fetch)=>{'+body+'return master})',{console:{warn(){}}});
const {keys,rows}=JSON.parse(read('data/players.slim.json'));
const players=rows.map(row=>Object.fromEntries(keys.map((k,i)=>[k,row[i]])));
const fetchExtra=async url=>{
  assert.match(url,/^\.\/data\/career-additions\.json\?v=/);
  return {ok:true,json:async()=>extra};
};
const data=await apply({loadPlayerRows:async()=>players},fetchExtra);
const byId=new Map(data.map(p=>[p.id,p]));
for(const [id,fields] of Object.entries(extra)){
  const p=byId.get(+id);
  for(const [key,value] of Object.entries(fields))assert.equal(p[key],value,id+' '+key);
}
assert.equal(byId.get(3406).club_all_red_cards,0);
assert.equal(byId.get(46083).club_all_goals,53);
assert.equal(byId.get(46083).career_goals,rows.find(r=>r[0]===46083)[keys.indexOf('career_goals')]);
const fallback=[{id:743556,birth_date:'2004-01-10',height_cm:191},
  {id:3406,birth_date:'1990-01-01'},{id:1110867,birth_date:'2006-11-12'}];
const full=await apply({},async url=>url==='./data/players.json'?{ok:true,json:async()=>fallback}:fetchExtra(url));
assert.equal(full[0].height_cm,191);
assert.equal(full[1].club_all_red_cards,undefined);
assert.equal(full[2].height_cm,182);
const base=[{id:3406,birth_date:extra[3406].birth_date}];
assert.equal(await apply({loadPlayerRows:async()=>base},async()=>({ok:false})),base);
assert.equal(base[0].club_all_red_cards,undefined);
console.log('Kariyer ekleri',Object.keys(extra).length,'oyuncu, toplam havuz',data.length);
