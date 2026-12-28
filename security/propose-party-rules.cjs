// Offline proposal only. Generate a candidate rules file with Node and stdout.
// Never grant a parent write hoping to restrict it at a child in RTDB.
const original = require('./database.rules.json');
function propose(){
  const candidate = structuredClone(original);
  const {social:s,rooms,reverseXI} = candidate.rules;
  const party = s.parties.$pid, pending = s.partyPending.$pid;
  const gate = pending['.write'].split(" && (root.child('social/parties/' + $pid).child('leaderUid')")[0]; // includes suspension, rename and maintenance gates
  const allow = condition => '(' + gate + ') && (' + condition + ')';
  const group = "root.child('social/parties/' + $pid)";
  const leader = group + ".child('leaderUid').val() === auth.uid";
  const member = group + ".child('members').hasChild(auth.uid)";
  const invite = "root.child('social/partyInvites/' + auth.uid + '/' + $pid + '/fromUid')";
  const read = s.matchQueues.$mode['.read'];
  const restricted = condition => '(' + read + ') && (' + condition + ')';
  party['.read'] = restricted("!data.exists() || "+member+" || "+invite+".val() === data.child('leaderUid').val()");
  party['.write'] = allow("(!data.exists() && newData.child('leaderUid').val() === auth.uid && newData.child('members').hasChild(auth.uid)) || ("+leader+" && (!newData.exists() || newData.child('members').hasChild(newData.child('leaderUid').val())))");
  party.members.$uid['.write'] = allow("auth.uid === $uid && "+group+".exists() && ((data.exists() && (newData.exists() || !("+leader+"))) || ("+invite+".val() === "+group+".child('leaderUid').val() && "+invite+".exists()))");
  s.partyInvites.$uid.$pid['.write'] = allow("(!newData.exists() && auth.uid === $uid) || ("+leader+" && (!newData.exists() || newData.child('fromUid').val() === auth.uid))");
  pending['.read'] = restricted(member);
  pending['.write'] = allow(leader+" && (!newData.exists() || (newData.child('hostUid').val() === auth.uid && newData.child('partyId').val() === $pid))");
  pending.acks = {$uid:{'.write':allow("auth.uid === $uid && "+member+" && data.parent().parent().exists() && newData.val() === now")}};
  // Only a trusted matcher may change another ticket or issue a matched ticket.
  for(const queue of [s.matchQueues,s.universalQueuesV2]){
    const mode = queue.$mode;
    delete mode['.write']; delete mode['.read'];
    mode.$uid = {
      '.read':restricted("auth.uid === $uid"),
      '.write':allow("auth.uid === $uid && (!newData.exists() || ((!data.exists() || data.child('status').val() === 'waiting') && newData.child('uid').val() === auth.uid && newData.child('status').val() === 'waiting'))"),
      '.validate':"newData.hasChildren(['uid','username','status','joinedAt','seenAt'])",
      uid:{'.validate':"newData.val() === $uid"},username:{'.validate':"newData.isString() && newData.val().length <= 40"},
      status:{'.validate':"newData.val() === 'waiting'"},
      joinedAt:{'.validate':"newData.isNumber() && ((!data.exists() && newData.val() === now) || newData.val() === data.val())"},
      seenAt:{'.validate':"newData.isNumber() && newData.val() === now"},'$other':{'.validate':false}
    };
  }
  for(const room of [rooms.$room, reverseXI.rooms.$room]){
    const host = "data.child('hostUid').val() === auth.uid";
    room['.read'] = restricted("!data.exists() || "+host+" || data.child('members').hasChild(auth.uid)");
    room['.write'] = allow("(!data.exists() && newData.child('hostUid').val() === auth.uid) || ("+host+" && (!newData.exists() || newData.child('hostUid').val() === auth.uid))");
    room.inputs = {$uid:{'.write':allow("auth.uid === $uid && data.parent().parent().child('members').hasChild(auth.uid)")}};
  }
  return candidate;
}
module.exports = propose;
if(require.main === module)console.log(JSON.stringify(propose(),null,2));
