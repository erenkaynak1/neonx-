import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=p=>JSON.parse(fs.readFileSync('side-games/'+p,'utf8'));
const window={};
const fetch=async url=>({ok:true,json:async()=>read(url.split('?')[0].replace('../',''))});
vm.runInNewContext(fs.readFileSync('side-games/shared-career-v1.js','utf8'),{window,fetch});
const api=window.NXCareer,{records,manifest}=await api.load();
assert.equal(records.size,manifest.count);
assert.ok(records.size>40000);
const {keys,rows}=read('career-twin/data/players.slim.json');
const twin=rows.map(r=>Object.fromEntries(keys.map((k,i)=>[k,r[i]])));
const higher=read('higher-lower/data/players.json');
const en=[];
for(const role of ['goalkeeper','defender','midfield','attack'])
  en.push(...read('en11/data/players-'+role+'.json'));
await Promise.all([api.enrich(twin,'twin'),api.enrich(higher,'higher'),api.enrich(en,'en11')]);
const maps=[twin,higher,en].map(rows=>new Map(rows.map(p=>[p.id,p])));
let cross=0;
for(const [id,row] of records){
  const a=maps[0].get(id),b=maps[1].get(id),c=maps[2].get(id);
  if(a?.birth_date===row[1]&&b?.b===row[1]&&c?.birthDate===row[1]){
    assert.equal(a.career_goals,b.g,id+' twin/HL');
    assert.equal(b.g,c.careerGoals,id+' HL/EN11');
    assert.equal(a.career_assists,b.a,id+' assists');
    assert.equal(b.a,c.careerAssists,id+' assists');
    assert.equal(a.career_appearances,b.ap,id+' matches');
    assert.equal(b.ap,c.careerAppearances,id+' matches');
    assert.equal(b.yc,c.yellowCards,id+' yellow');
    assert.equal(b.rc,c.redCards,id+' red');
    cross++;
  }
}
assert.ok(cross>2000);
for(const [id,goals] of [[8198,846],[28003,817],[3139,127]]){
  assert.equal(maps[0].get(id).career_goals,goals);
  assert.equal(maps[1].get(id).g,goals);
  assert.equal(maps[2].get(id).careerGoals,goals);
}
const mismatch=[{id:8198,b:'1900-01-01',g:613,ap:773,caps:234}];
api.apply(mismatch,'higher',records);assert.equal(mismatch[0].g,undefined);assert.equal(mismatch[0].ap,undefined);assert.equal(mismatch[0].caps,234);
// A full-club total below the game's own narrower number (league only) is incomplete and is never shown.
const partial=[{id:1,b:'1980-01-01',ap:300,g:50},{id:2,b:'1980-01-01',ap:300,g:50}];
api.apply(partial,'higher',new Map([[1,[1,'1980-01-01',290,60,5,1,0,180,70,'sssssss']],[2,[2,'1980-01-01',310,40,5,1,0,180,70,'sssssss']]]));
assert.equal(JSON.stringify(partial),JSON.stringify([{id:1,b:'1980-01-01',h:180},{id:2,b:'1980-01-01',ap:310,a:5,yc:1,rc:0,h:180}]));
for(const [game,rows,field] of [['twin',maps[0],'career_goals'],['HL',maps[1],'g'],['EN11',maps[2],'careerGoals']])
  assert.equal(rows.get(197838)?.[field],undefined,game+': Vardy 586 matches "in all competitions", 642 in the league');
for(const [rows,field] of [[twin,'career_goals'],[higher,'g'],[en,'careerGoals']])
  assert.ok(rows.filter(p=>Number.isFinite(p[field])).length>=150);
for(const role of ['Goalkeeper','Defender','Midfield','Attack'])
  assert.ok(en.filter(p=>p.position===role&&Number.isFinite(p.careerGoals)).length>=4);
console.log('Shared career',records.size,'identities;',cross,'cross-game rows; coverage',twin.filter(p=>Number.isFinite(p.career_goals)).length,higher.filter(p=>Number.isFinite(p.g)).length,en.filter(p=>Number.isFinite(p.careerGoals)).length);
