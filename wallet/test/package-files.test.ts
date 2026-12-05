import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, expect, it } from 'vitest';

const run = promisify(execFile);
const manifest = fileURLToPath(new URL('../package.json', import.meta.url));
let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

// Sync isn't reachable from the CLI, MCP or the Native Messaging host yet, so its compiled code stays out of the
// npm package until the release that turns it on. This packs the real package.json around stand-in files.
it('leaves compiled sync code out of the npm package', async () => {
  root = await mkdtemp(join(tmpdir(), 'bl-pack-'));
  await copyFile(manifest, join(root, 'package.json'));
  for (const file of ['dist/cli.js', 'dist/syncing.js', 'dist/sync/ops.js', 'dist/sync/nested/link.js', 'picker/model.json', 'docs/setup.md', 'README.md', 'LICENSE']) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), '\n');
  }
  const { stdout } = await run('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], {
    cwd: root, env: { ...process.env, npm_config_update_notifier: 'false', npm_config_fund: 'false' }, timeout: 60_000,
  });
  const files = (JSON.parse(stdout) as { files: { path: string }[] }[])[0]!.files.map(file => file.path);
  expect(files).toEqual(expect.arrayContaining(['dist/cli.js', 'dist/syncing.js', 'picker/model.json', 'docs/setup.md', 'package.json']));
  expect(files.filter(path => path.startsWith('dist/sync/'))).toEqual([]);
});
