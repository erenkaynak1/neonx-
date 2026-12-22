// Every orderByChild query the game runs has a matching ".indexOn" in security/database.rules.json.
// Without it Firebase downloads the whole list to every phone and sorts it there (console: "Using an unspecified index").
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const root = new URL('../', import.meta.url);
const rules = JSON.parse(fs.readFileSync(new URL('security/database.rules.json', root), 'utf8')).rules;
const indexOn = (path) => { let n = rules; for (const k of path.split('/')) n = n?.[k] ?? n?.[Object.keys(n || {}).find((x) => x.startsWith('$'))]; return n?.['.indexOn'] || []; };
const QUERIES = [ // [rules path, child, where]
  ['social/leaderboards/allTime', 'wins', 'social/neon-social.js leaderboard'],
  ['social/leaderboards/weekly/$week', 'wins', 'social/neon-social.js weekly leaderboard'],
  ['social/leaderboards/allTime', 'hlBest', 'neon-social.js + hl-records-v1.js'],
  ['social/leaderboards/weekly/$week', 'hlBest', 'hl-records-v1.js weekly'],
  ['social/higherLower/allTime', 'best', 'hl-records-v1.js'],
  ['social/higherLower/weekly/$week', 'best', 'hl-records-v1.js weekly'],
];
for (const [path, child, where] of QUERIES) assert.ok(indexOn(path).includes(child), `${path} needs ".indexOn": ["${child}"] (${where})`);
// lines with orderByChild( (neon-social.js routes its four leaderboards through one top() helper); a new call must be added to QUERIES (and to the rules) — fail if the count changes
const calls = execSync("git grep -c 'orderByChild(' -- '*.js' '*.mjs' ':!scripts/' ':!android-app/'", { cwd: root, encoding: 'utf8' })
  .trim().split('\n').map((l) => l.split(':')).filter(([f]) => !f.endsWith('.min.js'));
const counts = Object.fromEntries(calls.map(([f, n]) => [f, Number(n)]));
assert.deepEqual(counts, { 'side-games/higher-lower/hl-records-v1.js': 4, 'social/neon-social.js': 1 }, 'orderByChild calls changed: update QUERIES and the rules');
console.log('rtdb indexes OK');
