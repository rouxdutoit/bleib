import { readFile } from 'node:fs/promises';
import { callOwner } from '../src/daemon.js';

export async function handoff(home: string, origin: string) {
  const file = new URL(await callOwner(home, { action: 'ui' }) as string);
  const html = await readFile(file, 'utf8');
  const token = /\/open#([A-Za-z0-9_-]{43})/.exec(html)![1]!;
  return { file, token, redeem: (headers: Record<string, string> = {}) => fetch(origin + '/open', {
    method: 'POST', redirect: 'manual',
    headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams({ ticket: token }),
  }) };
}
