import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const read = p => fs.readFileSync('side-games/'+p,'utf8');
const window = {};
const fetch = async url => {
  assert.ok(['data/master/xox-players.slim.json','career-twin/data/players.slim.json'].includes(url));
  return {ok:true,json:async()=>JSON.parse(read(url))};
};
vm.runInNewContext(read('player-pool-v1.js'),{window,fetch,performance,setTimeout});
for(const base of ['data/master/xox-players','career-twin/data/players']){
  const before=JSON.parse(read(base+'.json'));
  const data=await window.loadPlayerRows(base+'.slim.json');
  assert.equal(data.length,before.length);
  for(let i=0;i<data.length;i++){
    const expected={...before[i]};
    if(base.includes('xox')){delete expected.status;delete expected.nationalTeam}
    for(const k in expected)if(expected[k]==null)delete expected[k];
    assert.deepEqual(JSON.parse(JSON.stringify(data[i])),expected);
  }
  console.log('Tarayıcı veri eşitliği',base,data.length);
}
const en=read('en11/index.html');
const s=en.slice(en.indexOf('function loadRolePool'),en.indexOf('function metricReady'));
const roles={Goalkeeper:'goalkeeper',Defender:'defender',Midfield:'midfield',Attack:'attack'};
let n=0;
const prepare=vm.runInNewContext(s+';prepareRoles',{
  ROLE_POOL_FILE:roles,S:{poolByRole:{},poolLoads:{}},norm:x=>x,window:{NX_EN11:{applyCorrections:async()=>{}},NXCareer:{enrich:async()=>{}}},
  fetch:async path=>{
    const role=Object.keys(roles).find(k=>path.startsWith('./data/players-'+roles[k]+'.json?'));
    assert.ok(role); n++;
    return {ok:true,json:async()=>[{position:role,name:'player',id:n}]};
  }
});
await Promise.all([prepare(),prepare()]);
assert.equal(n,4);
assert.ok(en.indexOf('await prepareRoles()',en.indexOf('async function startLocal'))<en.indexOf('S.game=makeGame'));
assert.match(en,/if\(AUTO\)\{await prepareRoles\(\);pickRandomMetric\(\);if\(AUTO.role/);
console.log('EN 11 dört rol birer kez hazırlandı');

await import("./test_shared_career.mjs");
