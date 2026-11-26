import { lstat, realpath } from 'node:fs/promises';
import { request } from 'node:http';
import { join } from 'node:path';
import { UserError, type ToolReply } from './domain.js';
import { verifyHome } from './store.js';

export const agentSocket = (home: string) => join(home, 'agent.sock');

async function verifiedSocket(home: string) {
  const uid = process.getuid?.();
  const resolved = await realpath(home);
  await verifyHome(resolved);
  const path = agentSocket(resolved);
  const info = await lstat(path).catch(() => undefined);
  if (uid === undefined || !info?.isSocket() || info.uid !== uid || (info.mode & 0o077) !== 0) {
    throw new UserError('Start bleib serve in another terminal, then try again.');
  }
  return path;
}

export async function localAgentRequest(home: string, credential: string, input: unknown): Promise<ToolReply> {
  const socketPath = await verifiedSocket(home);
  const body = JSON.stringify(input);
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, path: '/stdio', method: 'POST', agent: false,
      signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, res => {
      const parts: Buffer[] = [];
      res.on('error', reject);
      res.on('data', (chunk: Buffer) => parts.push(chunk));
      res.on('end', () => {
        try {
          resolve(res.statusCode === 200 ? JSON.parse(Buffer.concat(parts).toString('utf8')) as ToolReply
            : { state: res.statusCode === 401 ? 'denied' : 'unavailable' });
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
