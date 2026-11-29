import { spawn } from 'node:child_process';

export function openBrowser(address: string) {
  const command = process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open';
  const child = spawn(command, [address], { stdio: 'ignore', detached: true });
  child.on('error', () => {});
  child.unref();
}
