const { execFileSync } = require('node:child_process');
const { copyFileSync, mkdirSync, rmSync } = require('node:fs');
const { dirname, join, resolve } = require('node:path');

const root = resolve(__dirname, '..');
const output = join(root, 'android-web');
const runtimeDirectories = new Set(['assets', 'draft-xi', 'side-games', 'social']);
const runtimeExtensions = /\.(html|js|mjs|css|json|webmanifest|csv|txt|svg|webp|png|jpe?g|woff2?|ttf|mp[34]|wav|ogg)$/i;
const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' });

rmSync(output, { recursive: true, force: true });
let count = 0;
for (const file of tracked.split('\0')) {
  const [top] = file.split('/');
  if (!runtimeExtensions.test(file)) continue;
  if (file.includes('/') && !runtimeDirectories.has(top)) continue;
  if (/^(package(-lock)?|capacitor\.config|firebase)\.json$/.test(file)) continue;

  const destination = join(output, file);
  mkdirSync(dirname(destination), { recursive: true });
  copyFileSync(join(root, file), destination);
  count++;
}
console.log(`Prepared ${count} local web assets for Android.`);
