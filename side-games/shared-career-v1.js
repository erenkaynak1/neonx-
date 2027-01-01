/* Scoped career facts shared by the side games. No league or national totals
   are substituted for full-club competition totals. */
(function(root){
  'use strict';
  const base='../data/master/career-v1/';
  const keys=['club_all_appearances','club_all_goals','club_all_assists',
    'club_all_yellow_cards','club_all_red_cards','height_cm','weight_kg'];
  const mappings={
    higher:{birth:'b',fields:['ap','g','a','yc','rc','h',null]},
    en11:{birth:'birthDate',fields:['careerAppearances','careerGoals','careerAssists','yellowCards','redCards','heightCm',null]},
    twin:{birth:'birth_date',fields:['career_appearances','career_goals','career_assists',null,null,'height_cm','weight_kg']}
  };
  let pending;
  async function get(path){
    const response=await fetch(base+path+'?v=20261231-1',{cache:'no-cache'});
    if(!response.ok)throw new Error('Kariyer verisi: '+path);
    return response.json();
  }
  function load(){
    if(!pending)pending=(async()=>{
      const m=await get('manifest.json');
      if(m.version!==1||JSON.stringify(m.keys)!==JSON.stringify(keys)||!Array.isArray(m.parts)||
        !m.parts.length||!m.parts.every(p=>/^part-\d{2}\.json$/.test(p)))throw new Error('Kariyer veri biçimi');
      const records=new Map();
      for(const part of await Promise.all(m.parts.map(get))){
        if(!Array.isArray(part))throw new Error('Kariyer veri bölümü');
        for(const row of part){
          if(!Array.isArray(row)||row.length!==10||!Number.isSafeInteger(row[0])||records.has(row[0])||
            !/^\d{4}-\d{2}-\d{2}$/.test(row[1])||!row.slice(2,9).every(v=>v===null||(Number.isSafeInteger(v)&&v>=0))||
            !/^[nads]{7}$/.test(row[9]))throw new Error('Kariyer veri kaydı');
          records.set(row[0],row);
        }
      }
      if(records.size!==m.count)throw new Error('Kariyer veri sayısı');
      return {records,manifest:m};
    })().catch(e=>{pending=null;throw e});
    return pending;
  }
  function apply(rows,kind,records){
    const mapping=mappings[kind];
    if(!mapping)throw new Error('Kariyer oyun türü');
    for(const player of rows){
      const row=records.get(Number(player.id));
      const identity=row&&player[mapping.birth]===row[1];
      // The game's own number covers fewer matches (league only, or official matches since 2012). A full-club total
      // below it is therefore incomplete: with matches missing none of the five counts can be shown, otherwise only
      // the field that contradicts is left out (Vardy: 586 "all" matches against 642 league matches).
      const known=i=>mapping.fields[i]&&Number.isFinite(player[mapping.fields[i]])?player[mapping.fields[i]]:0;
      const partial=identity&&row[2]!==null&&known(0)>row[2];
      const low=[0,1,2,3,4].map(i=>partial||(identity&&row[i+2]!==null&&known(i)>row[i+2]));
      mapping.fields.forEach((field,i)=>{
        if(!field)return;
        // The old five counting fields have a different scope. Always erase
        // them, including when an identity or measurement cannot be matched.
        if(i<5)delete player[field];
        if(identity&&row[i+2]!==null&&!low[i])player[field]=row[i+2];
      });
    }
    return rows;
  }
  async function enrich(rows,kind){return apply(rows,kind,(await load()).records)}
  root.NXCareer={load,apply,enrich};
})(window);
