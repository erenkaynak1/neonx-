// Offline evaluation of the proposed predicates, including inherited grants.
// This is not an emulator. No SDK, credentials, or HTTP calls.
const assert=require('node:assert/strict');
const rules=require('../security/propose-party-rules.cjs')().rules;
const original=require('../security/database.rules.json').rules;
const db={social:{parties:{p:{leaderUid:'a',members:{a:true,b:true}}},partyPending:{p:{partyId:'p',hostUid:'a'}}},
          rooms:{r:{hostUid:'a',members:{b:true}}}};
db.reverseXI={rooms:db.rooms};
function snapshot(tree,path=[]){
  const val=()=>path.reduce((x,k)=>x?.[k],tree)??null;
  return {val, child:k=>snapshot(tree,path.concat(k.split('/'))),parent:()=>snapshot(tree,path.slice(0,-1)),
    exists:()=>val()!=null, hasChild:k=>val()?.[k]!=null};
}
let count=0;
function check(expect,uid,path,value,op='.write',schema=rules){
  const parts=path.split('/'),copy=structuredClone(db);
  const last=parts.at(-1);
  parts.slice(0,-1).reduce((x,k)=>x[k]??={},copy)[last]=value;
  const root=snapshot(db),vars={auth:uid?{uid}:null,now:1000,root};
  let node=schema, granted=false;
  for(let i=0;node&&i<=parts.length;i++){
    vars.data=snapshot(db,parts.slice(0,i));vars.newData=snapshot(copy,parts.slice(0,i));
    if(node[op])granted ||= Function(...Object.keys(vars),'return ('+node[op]+')')(...Object.values(vars));
    const key=parts[i],wild=Object.keys(node).find(k=>k.startsWith('$'));
    if(!node[key]&&wild)vars[wild]=key;
    node=node[key]||node[wild];
  }
  assert.equal(!!granted,expect,path+' '+uid+' '+op);count++;
}
for(const path of ['social/parties/p','social/partyPending/p','social/matchQueues/x','social/universalQueuesV2/x','rooms/r','reverseXI/rooms/r']){
  // the live file already keeps non-members out of an existing party; the other paths are still open to any player
  check(path!=='social/parties/p','c',path,null,'.write',original);
  check(false,'c',path,null);
  check(false,null,path,null);
}
check(true,'a','social/parties/p',null);
check(false,'b','social/parties/p',null);
check(false,'c','social/parties/p/members/c',true);
db.social.partyInvites={c:{p:{fromUid:'a'}}};
check(true,'c','social/parties/p/members/c',true);
check(false,'c','social/partyInvites/c/p',{fromUid:'c'});
check(true,'b','social/parties/p/members/b',null);
check(true,'b','social/partyPending/p/acks/b',1000);
check(false,'b','social/partyPending/p/acks/a',1000);
check(false,'b','social/partyPending/p/status','ready');
check(true,'a','social/partyPending/p/status','ready');
for(const path of ['social/matchQueues/x','social/universalQueuesV2/x']){
  const ticket={uid:'b',status:'waiting',username:'B',joinedAt:1000,seenAt:1000};
  check(true,'b',path+'/b',ticket);
  check(false,'a',path+'/b',ticket);
  check(false,'b',path+'/b',{...ticket,status:'matched'});
  check(false,'c',path+'/b',null,'.read');
  assert.equal(path.includes('universal')?rules.social.universalQueuesV2.$mode.$uid.$other['.validate']:rules.social.matchQueues.$mode.$uid.$other['.validate'],false);
}
for(const path of ['rooms/r','reverseXI/rooms/r']){
  check(true,'b',path+'/inputs/b','pick');
  check(false,'b',path+'/inputs/a','pick');
  check(false,'c',path+'/inputs/c','pick');
  check(false,'a',path+'/hostUid','c');
  check(false,'c',path,null,'.read');
  check(true,'a',path,null);
}
db.gameControl={settings:{maintenance:true}};
check(false,'a','rooms/r',null);
delete db.gameControl;
db.moderation={suspensions:{a:{durationMs:2000,at:1}}};
check(false,'a','rooms/r',null);
console.log('Çevrimdışı erişim kontrolleri',count);
