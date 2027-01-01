// node --import ./scripts/kurallar/emulatorsuz.mjs <emülatör için yazılmış kural testi>
// Firebase paketlerinin yerine sahte-emulator.mjs'i koyar; testin kendisi değişmez.
import { registerHooks } from 'node:module';
const SAHTE = new URL('./sahte-emulator.mjs', import.meta.url).href;
registerHooks({ resolve: (ad, baglam, sonraki) => (ad === '@firebase/rules-unit-testing' || ad === 'firebase/database' ? { url: SAHTE, shortCircuit: true } : sonraki(ad, baglam)) });
