// firebase_rules_sync_indexes.cjs adds only the missing ".indexOn" entries; every other live rule is left untouched.
'use strict';
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { addIndexes, parse } = require('./firebase_rules_sync_indexes.cjs');
const repo = parse(fs.readFileSync(path.join(__dirname, '..', 'security', 'database.rules.json'), 'utf8'));

// live rules that differ from the repo: an extra live-only rule, a different write rule, no leaderboards indexes,
// and no reverseXI branch at all
const live = { rules: {
  liveOnly: { '.read': false },
  social: {
    leaderboards: {
      allTime: { '.read': true, $uid: { '.write': 'LIVE-WRITE-RULE' } },
      weekly: { $week: { '.read': true, $uid: { '.write': 'LIVE-WEEKLY' } } },
    },
    higherLower: { allTime: { '.read': true, '.indexOn': ['best'] }, weekly: { $week: { '.read': true, '.indexOn': 'best' } } },
  },
} };
const before = JSON.stringify(live);
const { rules, added, skipped } = addIndexes(live, repo);
assert.equal(JSON.stringify(live), before, 'input is not mutated');
assert.deepEqual(rules.rules.social.leaderboards.allTime['.indexOn'], ['wins', 'hlBest']);
assert.deepEqual(rules.rules.social.leaderboards.weekly.$week['.indexOn'], ['wins', 'hlBest']);
assert.deepEqual(added.map((a) => a.path).sort(), ['social/leaderboards/allTime', 'social/leaderboards/weekly/$week']);
assert.ok(skipped.includes('reverseXI/rooms'), 'a path missing live is skipped, not created');
assert.equal(rules.rules.reverseXI, undefined);
// everything except the two new keys is byte-identical
const strip = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.rules.social.leaderboards.allTime['.indexOn']; delete c.rules.social.leaderboards.weekly.$week['.indexOn']; return JSON.stringify(c); };
assert.equal(strip(rules), before);
// string .indexOn is respected; running again changes nothing
assert.equal(rules.rules.social.higherLower.weekly.$week['.indexOn'], 'best');
assert.equal(addIndexes(rules, repo).added.length, 0, 'idempotent');
// the repo file itself already has every index
assert.equal(addIndexes(repo, repo).added.length, 0);
// comment lines are tolerated
assert.deepEqual(parse('// note\n{"rules":{}}'), { rules: {} });
console.log('rules index sync OK');
