import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });

const targets = process.argv.includes('--firefox-only') ? ['--firefox-only'] : [];
run(process.execPath, ['build.mjs', '--release', ...targets]);
// The source ZIP is archived from git, so it ships this checked-in copy; the package check keeps it current.
copyFileSync('dist/firefox/THIRD-PARTY-NOTICES.txt', 'THIRD-PARTY-NOTICES.txt');
execFileSync(process.execPath, ['node_modules/web-ext/bin/web-ext.js', 'lint', '--source-dir', 'dist/firefox', '--no-config-discovery'], {
  stdio: 'inherit', env: { ...process.env, NO_UPDATE_NOTIFIER: '1' },
});
run('python3', ['tools/store-archives.py', ...targets]);
