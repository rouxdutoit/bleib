import { spawn } from 'node:child_process';
import type { BrowserCode } from './owner-handoff.js';

export function browserCodeInstructions({ url, code }: BrowserCode) {
  const instruction = /^de/i.test(process.env.LANG || '')
    ? 'Gib diesen Einmalcode im Browser ein.' : 'Enter this one-time code in your browser.';
  return `${instruction}\n\n${url}\n${code}\n`;
}

export function openBrowser(address: string) {
  const command = process.platform === 'darwin' ? '/usr/bin/open' : '/usr/bin/xdg-open';
  const child = spawn(command, [address], { stdio: 'ignore', detached: true });
  child.on('error', () => {});
  child.unref();
}
