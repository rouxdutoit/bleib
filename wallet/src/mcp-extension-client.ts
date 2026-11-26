import { createConnection } from 'node:net';
import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ToolReply } from './domain.js';
import { readEndpoint } from './mcp-endpoint.js';
import { mcpClientSchema, mcpReply, openMcp, packetLifetime, recipientId, sealMcp, type McpRequest } from './mcp-protocol.js';
import { encodeNativeFrame, NativeFrames } from './native-frames.js';

function exchange(path: string, request: Buffer, timeout: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    const parser = new NativeFrames();
    const fail = () => {
      socket.destroy();
      reject(new Error('The browser connector is unavailable'));
    };
    const timer = setTimeout(fail, timeout);
    socket.once('close', () => clearTimeout(timer));
    socket.once('end', fail);
    socket.once('error', fail);
    socket.once('connect', () => socket.write(request));
    socket.on('data', bytes => {
      try {
        parser.push(bytes, value => {
          resolve(value);
          socket.destroy();
        });
      } catch {
        fail();
      }
    });
  });
}

export async function extensionRequest(root: string, client: string, request: McpRequest, timeout = 10_000): Promise<ToolReply> {
  const name = mcpClientSchema.parse(client);
  const keyPath = join(root, name + '.key');
  const stat = await lstat(keyPath);
  if (!stat.isFile() || stat.size !== 43 || (process.getuid && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) {
    return { state: 'denied' };
  }
  const key = await readFile(keyPath, 'utf8');
  if (!/^[A-Za-z0-9_-]{43}$/u.test(key)) return { state: 'denied' };
  const recipient = recipientId(key);
  const sealed = await sealMcp({ expires: Date.now() + packetLifetime, request }, key, recipient);
  const reply = mcpReply.parse(await exchange(await readEndpoint(root), encodeNativeFrame({ ...sealed, recipient }), timeout));
  if ('state' in reply) return reply;
  return await openMcp(reply, key, recipient, sealed.nonce) as ToolReply;
}
