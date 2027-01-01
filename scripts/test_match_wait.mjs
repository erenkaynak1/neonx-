// RAKİP ARA waiting: both matchmaking layers keep retrying while a player waits, agree on who is still
// searching, and show the timer and the no-wait options (social/match-wait-v1.js).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isFresh, countOthers, waitLoop, WAIT_FRESH_MS, WAIT_TICK_MS, WAIT_HINT_MS } from '../social/match-wait-v1.js';

const now = 1_000_000_000;
// a player who joined long ago but is still on the page (seenAt refreshed) is searching
assert.equal(isFresh({ status: 'waiting', joinedAt: now - 70_000, seenAt: now - 2_000 }, now), true);
// one whose page stopped refreshing is not
assert.equal(isFresh({ status: 'waiting', joinedAt: now - 70_000, seenAt: now - WAIT_FRESH_MS - 1 }, now), false);
// entries from older app versions (no seenAt) keep the old two-minute window
assert.equal(isFresh({ status: 'waiting', joinedAt: now - 90_000 }, now), true);
assert.equal(isFresh({ status: 'waiting', joinedAt: now - 130_000 }, now), false);
assert.equal(isFresh({ status: 'matched', joinedAt: now, seenAt: now }, now), false);
assert.equal(countOthers({ a: { uid: 'a', status: 'waiting', joinedAt: now, seenAt: now }, b: { uid: 'b', status: 'waiting', joinedAt: now - 70_000, seenAt: now - 1000 }, c: { uid: 'c', status: 'waiting', joinedAt: now - 200_000 } }, 'a', now), 1);
assert.ok(WAIT_TICK_MS <= WAIT_FRESH_MS / 3, 'a waiting player must refresh well inside the fresh window');
assert.ok(WAIT_HINT_MS >= 20_000 && WAIT_HINT_MS <= 60_000);

// the loop keeps calling attempt() until stopped
{
  let calls = 0, seen = 0;
  const realSet = globalThis.setTimeout; const queue = [];
  globalThis.setTimeout = (fn) => { queue.push(fn); return queue.length; };
  globalThis.clearTimeout = () => {};
  const stop = waitLoop(async () => { calls++; return { n: calls }; }, () => { seen++; });
  for (let i = 0; i < 3; i++) await queue.shift()();
  assert.equal(calls, 3); assert.equal(seen, 3);
  globalThis.document = { hidden: true }; await queue.shift()();
  assert.equal(calls, 3, 'an app in the background does not refresh its place in the queue');
  globalThis.document = { hidden: false }; await queue.shift()();
  assert.equal(calls, 4, 'the search goes on when the player is back'); delete globalThis.document;
  stop(); const pending = queue.shift(); if (pending) await pending();
  assert.equal(calls, 4, 'stopped loop must not call attempt again');
  globalThis.setTimeout = realSet;
}

// both layers use the shared module: retry loop, seenAt heartbeat, the same freshness rule, the panel
const social = fs.readFileSync(new URL('../social/neon-social.js', import.meta.url), 'utf8');
const safe = fs.readFileSync(new URL('../social/neon-social-safe-v4.js', import.meta.url), 'utf8');
for (const [name, src] of [['neon-social.js', social], ['neon-social-safe-v4.js', safe]]) {
  assert.match(src, /from '\.\/match-wait-v1\.js'/, `${name}: imports match-wait-v1.js`);
  assert.match(src, /waitLoop\(attempt/, `${name}: re-runs the match attempt while waiting`);
  assert.match(src, /seenAt:now/, `${name}: refreshes seenAt inside the attempt`);
  assert.match(src, /isFresh\(x,now\)/, `${name}: filters queue entries with isFresh`);
  assert.match(src, /waitPanel\(/, `${name}: shows the timer and the no-wait options`);
  assert.doesNotMatch(src, /x\.status==='waiting'&&(now-Number\(x\.joinedAt|Math\.abs\(joinedAt)/, `${name}: no one-shot joinedAt window left`);
}
// cancel removes the entry from the queue the player actually joined (imposter uses universalQueuesV2)
assert.match(social, /const queuePath=mode=>mode==='random'\?RANDOM_QUEUE:mode==='imposter'\?`social\/universalQueuesV2\/\$\{mode\}`/);
assert.match(social, /remove\(ref\(db,`\$\{q\.path\}\/\$\{q\.uid\}`\)\)/);
// the game-page layer must not repaint the home layer's searching view away
assert.match(social, /if\(window\.NX_SAFE_SEARCH\?\.\(\)\)return;/);
assert.match(safe, /window\.NX_SAFE_SEARCH=/);
console.log('match wait OK');
