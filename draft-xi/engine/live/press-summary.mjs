// Read paired press-report CSV in any worker order. Reject missing counterparts.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const pairs = new Map();
for (const line of readFileSync(0, 'utf8').trim().split(/\r?\n/)) {
  const [seed, side, profile, rating, gf, ga, shots] = line.split(',');
  assert.ok(/^[1-9]\d*$/.test(seed) && ['0', '1'].includes(side));
  assert.ok(['pace', 'pass', 'both'].includes(profile) && ['65', '90'].includes(rating));
  assert.ok([gf, ga, shots].every((n) => /^\d+$/.test(n)));
  const key = [seed, side, profile].join('/');
  const pair = pairs.get(key) ?? { profile };
  assert.ok(!pair[rating], 'duplicate ' + line);
  pair[rating] = { gf: +gf, ga: +ga, shots: +shots };
  pairs.set(key, pair);
}
const rows = {};
for (const [key, pair] of pairs) {
  assert.ok(pair[65] && pair[90], 'unpaired ' + key);
  for (const rating of [65, 90]) {
    const { gf, ga, shots } = pair[rating];
    const label = pair.profile + ' ' + rating;
    const row = (rows[label] ??= { games: 0, wins: 0, draws: 0, losses: 0, gf: 0, ga: 0, shots: 0 });
    row.games++;
    row[gf > ga ? 'wins' : gf === ga ? 'draws' : 'losses']++;
    row.gf += gf;
    row.ga += ga;
    row.shots += shots;
  }
}
console.table(rows);
