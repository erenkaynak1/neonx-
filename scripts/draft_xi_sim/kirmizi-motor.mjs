// Kırmızı kart deneyi: üretim motorunun kaynağına tek bir deney kancası ekleyip geçici bir kopya yükler. Üretim
// dosyasında test kodu bulunmaz; kancanın yerleştiği satırlar değişirse burada açık bir hata çıkar.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function kirmiziMotor() {
  const kok = new URL('../../draft-xi/engine/', import.meta.url);
  let s = readFileSync(fileURLToPath(new URL('match.mjs', kok)), 'utf8');
  const degis = (a, b) => { if (s.split(a).length !== 2) throw new Error('motor değişmiş, deney kancası yerleşmiyor: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
  s = s.replace(/from '\.\/([\w-]+\.mjs)(\?v=\d+)?'/g, (_, f) => `from '${new URL(f, kok).href}'`);
  degis('frames: wantFrames = false })', 'frames: wantFrames = false, kirmizi = [] })');
  degis('    layout();\n    const side = st.poss, h = st.holder;', `    for (const k of kirmizi) {
      if (k.oldu || clock() < k.dk * 600) continue;
      k.oldu = true; const g = teams[k.side].players.find((p) => p.slot === k.slot);
      if (!g || g.off) continue;
      g.off = true; onPitch[k.side] = teams[k.side].players.filter((p) => !p.off); stats[k.side].reds++; reorganize(k.side, g);
      log('foul', k.side, g, { on: null, card: 'red', kind: 'deney', row: 0 });
    }
    layout();
    const side = st.poss, h = st.holder;`);
  const f = join(mkdtempSync(join(tmpdir(), 'dxi-')), 'motor-kirmizi.mjs');
  writeFileSync(f, s);
  return (await import(pathToFileURL(f).href)).simulateMatch;
}
