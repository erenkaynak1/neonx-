// Which committed files go into the app (www/): used by stage-web.mjs and scripts/test_android_paket.mjs.
// Build tooling, servers, docs and test pages stay out, and so does data that no page of the app opens.
import { execFileSync } from 'node:child_process';

export const ROOT = new URL('..', import.meta.url).pathname;
const SKIP_DIRS = ['android-app/', 'scripts/', '.github/', 'docs/', 'admin/', 'artifacts/', 'worker/', 'bot-worker/', 'security/', 'node_modules/', '.claude/',
  'draft-xi/data/ozellik-kaynak/',   // where the Draft XI attributes come from
  'draft-xi/edge/'];                 // server code (Cloudflare)
const SKIP_FILES = new Set(['CNAME', '_config.yml', 'ads.txt', 'app-ads.txt', 'robots.txt', 'sitemap.xml', 'sw.js', 'offline.html', 'wrangler.jsonc',
  'firebase.json', 'package.json', 'package-lock.json', 'draft-xi/test.html', 'design-qa.md',
  // build-time source for the side-game pools; no page loads it (85 MB)
  'side-games/data/master/transfermarkt-players.json', 'side-games/data/master/league-seasons.json',
  // the full pools are only the site's second try when the slim file cannot be downloaded; here both would come from the
  // same package (23 MB). The test checks that the slim ones are in and whole
  'side-games/career-twin/data/players.json', 'side-games/data/master/xox-players.json',
  // the pool before NeonXI (scripts only) and its source
  'draft-xi/data/havuz.mjs', 'draft-xi/data/kaynak-havuz.json',
  // earlier versions of pictures; nothing shows them (7.8 MB)
  'side-games/assets/entry/first-login-v1.png', 'assets/entry/first-login-v1.png',
  'side-games/assets/premium-home/neon-xi-foreground-v4.png', 'side-games/assets/premium-home/neon-xi-background-v4.png', 'side-games/assets/premium-home/neon-xi-foreground-ice-v5.png']);
const SKIP_EXT = /\.(md|py|cjs|ts|map|psd|xcf|zip|xlsx|csv|log)$/i;

export const depodaki = () => execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString().split('\0').filter(Boolean);
export const pakete = (f) => !SKIP_DIRS.some((d) => f.startsWith(d)) && !SKIP_FILES.has(f) && !SKIP_EXT.test(f) && !/(^|\/)\./.test(f);
