import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { UserError } from './domain.js';

function argument(value: string) {
  if (/[\p{Cc}\p{Cf}]/u.test(value)) throw new UserError('Choose a wallet path without control characters.');
  // Desktop Entry string escaping is applied after Exec quoting; percent codes must stay literal.
  const quoted = value.replace(/([\\\x22\x60\x24])/gu, '\\$1').replaceAll('\\', '\\\\').replaceAll('%', '%%');
  return '"' + quoted + '"';
}

export async function installStartup(home: string, cli: string,
  config = resolve(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'))) {
  const contents = `[Desktop Entry]
Type=Application
Name=bleib
Exec=${[process.execPath, cli, '--home', home, 'desktop', '--background'].map(argument).join(' ')}
Terminal=false
`;
  const folder = join(config, 'autostart');
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await writeFile(join(folder, 'bleib.desktop'), contents, { flag: 'wx', mode: 0o600 }).catch(error => {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  });
}
