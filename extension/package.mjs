import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const run = (file, args) => execFileSync(file, args, { stdio: 'inherit' });

run(process.execPath, ['build.mjs', '--release']);
run('python3', ['tools/store-archives.py']);
execFileSync(process.execPath, ['node_modules/web-ext/bin/web-ext.js', 'lint', '--source-dir', 'dist/firefox', '--no-config-discovery'], {
  stdio: 'inherit', env: { ...process.env, NO_UPDATE_NOTIFIER: '1' },
});
