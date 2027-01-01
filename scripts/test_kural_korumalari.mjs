// Veri tabanı kurallarının korumaları (scripts/kurallar/korumalar.mjs).
//   node --import ./scripts/kurallar/emulatorsuz.mjs scripts/test_kural_korumalari.mjs     emülatörsüz, yaklaşık 1 sn
//   npx firebase emulators:exec --only database --project demo-neonxi-korumalar 'node scripts/test_kural_korumalari.mjs'     gerçek emülatörde
import { readFileSync } from 'node:fs';
import * as test from '@firebase/rules-unit-testing';
import * as database from 'firebase/database';
import { korumalar } from './kurallar/korumalar.mjs';
const n = await korumalar({ ...database, ...test }, readFileSync(process.env.KURAL_DOSYASI || new URL('../security/database.rules.json', import.meta.url), 'utf8'));
console.log(`Veri tabanı kuralları: ${n} iddianın hepsi doğru.`);
process.exit(0);
