// Adds the ".indexOn" entries of security/database.rules.json that the live neonxi rules lack — and nothing else.
// Every other live rule stays exactly as it is (the live rules differ from the repo file, so the repo file is never
// published wholesale here). Paths missing from the live rules are reported and skipped, never created.
//   node scripts/firebase_rules_sync_indexes.cjs            → dry run: prints what would be added
//   node scripts/firebase_rules_sync_indexes.cjs --apply    → publishes, reads back and verifies
// Auth: a service account via GOOGLE_APPLICATION_CREDENTIALS (see .github/workflows/firebase-rules.yml).
const fs = require('fs');
const path = require('path');
const URL = 'https://neonxi-default-rtdb.europe-west1.firebasedatabase.app/.settings/rules.json';

// Rules text may carry whole-line // comments; Firebase accepts them, JSON does not.
const parse = (text) => JSON.parse(String(text).split('\n').map((l) => (/^\s*\/\//.test(l) ? '' : l)).join('\n'));

function collect(node, at = [], out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node['.indexOn']) || typeof node['.indexOn'] === 'string') out.push({ path: at, fields: [].concat(node['.indexOn']) });
  for (const [k, v] of Object.entries(node)) if (!k.startsWith('.')) collect(v, at.concat(k), out);
  return out;
}

// Pure: returns the live rules object with the repo's missing indexes added, plus a report.
function addIndexes(live, repo) {
  const next = JSON.parse(JSON.stringify(live));
  const added = [], skipped = [];
  for (const { path: p, fields } of collect(repo.rules, ['rules'])) {
    let node = next;
    for (const k of p) { node = node && typeof node === 'object' ? node[k] : undefined; }
    if (!node || typeof node !== 'object') { skipped.push(p.slice(1).join('/')); continue; }
    const have = [].concat(node['.indexOn'] || []);
    const missing = fields.filter((f) => !have.includes(f));
    if (!missing.length) continue;
    node['.indexOn'] = have.concat(missing);
    added.push({ path: p.slice(1).join('/'), fields: missing });
  }
  return { rules: next, added, skipped };
}

async function main() {
  const apply = process.argv.includes('--apply');
  const { GoogleAuth } = require('google-auth-library');
  const client = await new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/firebase.database', 'https://www.googleapis.com/auth/userinfo.email'] }).getClient();
  const read = async () => (await client.request({ url: URL, responseType: 'text' })).data;
  const liveText = await read();
  const repo = parse(fs.readFileSync(path.join(__dirname, '..', 'security', 'database.rules.json'), 'utf8'));
  const { rules, added, skipped } = addIndexes(parse(liveText), repo);
  for (const s of skipped) console.log(`skip  ${s} (not in the live rules)`);
  if (!added.length) { console.log('Live rules already have every index. Nothing to do.'); return; }
  for (const a of added) console.log(`add   ${a.path}  .indexOn += ${JSON.stringify(a.fields)}`);
  if (!apply) { console.log('Dry run: nothing published. Run with action "indexes" to publish.'); return; }
  fs.writeFileSync('live-rules-after.json', JSON.stringify(rules, null, 2));
  await client.request({ url: URL, method: 'PUT', data: JSON.stringify(rules, null, 2), headers: { 'Content-Type': 'application/json' } });
  const check = addIndexes(parse(await read()), repo);
  if (check.added.length) throw new Error('published, but these indexes are still missing: ' + check.added.map((a) => a.path).join(', '));
  console.log(`Published ${added.length} index change(s); read back and verified.`);
}

module.exports = { addIndexes, parse, collect };
if (require.main === module) main().catch((e) => { console.error('index sync failed:', e.message); process.exit(1); });
