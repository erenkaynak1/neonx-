const fs=require('node:fs'),path=require('node:path');
const src=path.resolve(__dirname,'../side-games/higher-lower');
const dest=path.resolve(__dirname,'../backend/hl-assets');
fs.mkdirSync(dest,{recursive:true});
for(const file of ['hl-rules.js','data/players.json','data/meta.json'])
  fs.copyFileSync(path.join(src,file),path.join(dest,path.basename(file)));

// Stage the same compact pool, supplemental clubs and verified overrides used by XOX.
const master=path.resolve(src,'../data/master');
const {mergeSupplement,mergeVerifiedCorrections}=require('../side-games/football-xox/xox-data-integrity-v1.js');
const {keys,rows}=require(path.join(master,'xox-players.slim.json'));
const players=rows.map(row=>Object.fromEntries(keys.map((k,i)=>[k,row[i]])));
mergeSupplement(players,require(path.join(master,'xox-club-supplement.json')));
mergeVerifiedCorrections(players,require(path.join(master,'xox-player-corrections.json')));
const rules=require(path.join(master,'xox-rules.json'));
const conditions=[
  ...Object.values(rules.clubs).flat().map(value=>({type:'club',value})),
  ...rules.leagues.map(value=>({type:'league',value})),
  ...rules.nationalities.map(value=>({type:'nationality',value}))
];
const indices=new Map(conditions.map((c,i)=>[c.type+':'+c.value,i]));
const roster=players.filter(p=>p.id&&p.name).map(p=>[Number(p.id),p.name,p.recognitionScore>=200,
  [...new Set(['nationality:'+p.nationality,...(p.clubs||[]).map(v=>'club:'+v),
    ...(p.leagues||[]).map(v=>'league:'+v)].map(k=>indices.get(k)).filter(Number.isInteger))]]);
if(roster.length<rules.audience_profile.minimum_runtime_players)throw Error('Incomplete XOX pool');
fs.writeFileSync(path.join(dest,'xox.json'),JSON.stringify({conditions,roster}));
