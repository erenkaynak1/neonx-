const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../social/neon-social.js'), 'utf8');
const block = source.slice(source.indexOf('const friendNameBindings='), source.indexOf('// Custom player names'));
const db = {}, listeners = new Map(), writes = [], transactions = [];
const state = { user: { uid:'me' }, friends: { f: { username:'Old', since:12 } } };
const env = {
  state, db, ref: (_, p) => p,
  onValue: (p, cb) => { assert(!listeners.has(p));listeners.set(p, cb);return () => listeners.delete(p); },
  runTransaction: (p, cb) => { writes.push(p); transactions.push(cb); return Promise.resolve(); }
};
vm.runInNewContext(block, env);
env.bindFriendNames();
const callback = listeners.get('social/profiles/f/username');
const name = val => callback({ val: () => val });
env.bindFriendNames();
assert.equal(listeners.size,1);
name('Old');
assert.deepEqual(writes,[]);
name('First');
name('Latest');
assert.deepEqual(writes,['social/friends/me/f','social/friends/me/f']);
assert.equal(transactions[0](state.friends.f),undefined);
assert.equal(transactions[1](null),undefined);
assert.equal(JSON.stringify(transactions[1](state.friends.f)),JSON.stringify({username:'Latest',since:12}));
assert.equal(transactions[1]({username:'Latest'}),undefined);
name(null);
assert.equal(writes.length,2);
delete state.friends.f;
env.bindFriendNames();
assert.equal(listeners.size,0);
assert.equal(transactions[1]({username:'Old'}),undefined);
name('Late callback');
assert.equal(writes.length,2);
state.friends.f = {username:'Old'};
env.bindFriendNames();
env.clearFriendNameBindings();
assert.equal(listeners.size,0);
console.log('Live friend names: one listener per friend, stale update ignored, existing metadata retained, removal and logout unsubscribe.');
