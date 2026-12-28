// Only invoked by the verified Auth deletion event. All operations are retryable.
async function eachPage(ref, visit) {
  let cursor;
  for (;;) {
    let q=ref.orderByKey();
    if(cursor) q=q.startAfter(cursor);
    const page=(await q.limitToFirst(50).get());
    if(!page.exists())return;
    const keys=[]; page.forEach(child=>{keys.push(child.key)});
    for(const key of keys)await visit(key,page.child(key).val());
    if(keys.length<50)return;
    cursor=keys.at(-1);
  }
}
async function cleanup(db,uid){
  if(!/^[a-zA-Z0-9_-]{1,128}$/.test(uid))throw Error('Unsupported UID');
  const social=db.ref('social'), changes={};
  for(const path of ['hlSessions','profiles','presence','stats','userParty','partyInvites','blocks','friends','friendRequests','headToHead','resultReceipts','leaderboards/allTime','higherLower/allTime'])changes[path+'/'+uid]=null;
  for(const path of ['leaderboards/weekly','higherLower/weekly','weeklyStats','matchQueues','universalQueuesV2','friends','friendRequests','headToHead','blocks']){
    await eachPage(social.child(path),async(key,row)=>{
      if(key===uid&&Object.hasOwn(changes,path+'/'+key))return;
      if(row&&Object.hasOwn(row,uid))changes[path+'/'+key+'/'+uid]=null;
    });
  }
  const names=(await social.child('usernames').orderByValue().equalTo(uid).get()).val()||{};
  for(const name of Object.keys(names))await social.child('usernames').child(name).transaction(v=>v==null||v===uid?null:undefined);
  const reports=(await social.child('reports').orderByChild('by').equalTo(uid).get()).val()||{};
  for(const id of Object.keys(reports))changes['reports/'+id]=null;
  await eachPage(social.child('partyInvites'),async(target,list)=>{
    if(target===uid)return;
    for(const [id,item] of Object.entries(list))if(item?.fromUid===uid){
      await social.child('partyInvites/'+target+'/'+id).transaction(v=>v==null||v?.fromUid===uid?null:undefined);
    }
  });
  await eachPage(social.child('parties'),async(id,party)=>{
    if(!party.members?.[uid]&&party.leaderUid!==uid)return;
    await social.child('parties/'+id).transaction(p=>{
      if(!p)return null;
      if(p.members)delete p.members[uid];
      const remaining=Object.keys(p.members||{});
      if(!remaining.length)return null;
      if(p.leaderUid===uid)p.leaderUid=remaining[0];
      return p;
    });
  });
  await social.update(changes);
}
module.exports={cleanup};

// Only dated reports qualify. Leave malformed legacy rows for manual review.
async function expireReports(db,now){
  const cutoff=new Date(now);
  const day=cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth()-6);
  const end=new Date(cutoff);
  end.setUTCMonth(end.getUTCMonth()+1,0);
  cutoff.setUTCDate(Math.min(day,end.getUTCDate()));
  const reports=db.ref('social/reports');
  const page=await reports.orderByChild('at').startAt(1).endAt(+cutoff).limitToFirst(500).get();
  const changes={};
  page.forEach(child=>{changes[child.key]=null});
  if(page.exists())await reports.update(changes);
  return Object.keys(changes).length;
}
module.exports.expireReports=expireReports;

// Paginated maintenance job. Return totals only, never usernames, IDs, or private values.
async function cleanLegacyProfiles(db,{apply=false}={}){
  const profiles=db.ref('social/profiles');
  const counts={scanned:0,affected:0,removed:0};
  await eachPage(profiles,async(uid,row)=>{
    counts.scanned++;
    if(!row||typeof row!=='object')return;
    const fields=['googleEmail','displayName'].filter(field=>Object.hasOwn(row,field));
    if(!fields.length)return;
    counts.affected++;
    if(apply===true){
      await profiles.child(uid).update(Object.fromEntries(fields.map(field=>[field,null])));
      counts.removed+=fields.length;
    }
  });
  return counts;
}
module.exports.cleanLegacyProfiles=cleanLegacyProfiles;
