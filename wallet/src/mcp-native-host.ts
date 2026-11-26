import { createServer, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { endpointId, privateConnector, publishEndpoint, socketPath } from './mcp-endpoint.js';
import { encodeNativeFrame, NativeFrames } from './native-frames.js';
import { mcpEnvelope, mcpReply, nativeRuleUpdate } from './mcp-protocol.js';
import { syncManagedRuleFile } from './rules-file.js';

const browserReplyTimeout = 12_000;
const maxPeers = 16;

function trustedCaller(caller: string, args: string[]) {
  if (caller === 'bleib@bleib.dev') return args.length === 2 && args[1] === caller;
  return /^chrome-extension:\/\/[a-p]{32}\/$/u.test(caller) && args[0] === caller &&
    (process.platform === 'win32' ? args.length === 2 && /^--parent-window=\d+$/u.test(args[1]!) : args.length === 1);
}

export async function serveMcpNativeHost(root: string, caller: string, args: string[], home = homedir()) {
  if (!trustedCaller(caller, args)) throw new Error('Invalid browser caller');
  await privateConnector(root);
  const id = endpointId();
  const path = socketPath(root, id);
  const peers = new Set<Socket>();
  const pending = new Map<string, Socket>();

  function accept(peer: Socket) {
    if (peers.size >= maxPeers) return peer.destroy();
    peers.add(peer);
    const parser = new NativeFrames();
    let nonce: string | undefined;
    peer.setTimeout(browserReplyTimeout, () => peer.destroy());
    peer.on('error', () => peer.destroy());
    peer.once('close', () => {
      peers.delete(peer);
      if (nonce && pending.get(nonce) === peer) pending.delete(nonce);
    });
    peer.on('data', bytes => {
      try {
        parser.push(bytes, value => {
          const request = mcpEnvelope.parse(value);
          if (nonce || pending.has(request.nonce)) throw new Error('Duplicate request');
          nonce = request.nonce;
          pending.set(nonce, peer);
          process.stdout.write(encodeNativeFrame(request));
        });
      } catch {
        peer.destroy();
      }
    });
  }

  const server = createServer(accept);
  const close = () => {
    for (const peer of peers) peer.destroy();
    process.stdin.pause();
    server.close();
  };
  const parser = new NativeFrames();
  let updates = Promise.resolve();
  let connected = true;
  let writing = 0;
  process.stdin.on('data', bytes => {
    try {
      parser.push(bytes, value => {
        const control = nativeRuleUpdate.safeParse(value);
        if (control.success) {
          if (writing >= 8) return;
          writing++;
          const { id, client, content } = control.data;
          updates = updates.then(async () => {
            if (!connected) return;
            const outcome = await syncManagedRuleFile(client, home, content).catch(() => 'failed');
            if (connected) process.stdout.write(encodeNativeFrame({ type: 'working-rule-file-done', id, outcome }));
          }).catch(() => {}).finally(() => { writing--; });
          return;
        }
        const { request, reply } = value as { request?: string; reply?: unknown };
        const peer = request && pending.get(request);
        if (!peer || !request) return;
        pending.delete(request);
        peer.end(encodeNativeFrame(mcpReply.parse(reply)));
      });
    } catch {
      close();
    }
  });
  process.stdin.on('end', () => { connected = false; });
  process.stdin.on('error', () => { connected = false; });
  process.stdout.on('error', () => { connected = false; });
  process.stdin.on('end', close);
  process.stdin.on('error', close);
  process.stdout.on('error', close);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(path, resolve);
    });
    await publishEndpoint(root, id);
    process.stdout.write(encodeNativeFrame({ type: 'working-rule-file-ready' }));
  } catch (error) {
    close();
    throw error;
  }
}
