import { hybridIdentityRequired } from './age.js';
import { runBrowserCore } from './browser-route.js';
import { chmod, lstat, readdir, realpath, rm } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { credentialPattern, sha256, UserError } from './domain.js';
import { json, jsonBody, text } from './http.js';
import { agentSocket } from './local-agent.js';
import { handleBridge, McpHttp } from './mcp.js';
import { verifyHome } from './store.js';
import { handleProxy, isProxyPath, type ProxyRoutes } from './proxy.js';
import { BrowserConnections } from './browser-connections.js';
import { ownerCommand, OwnerSessions, runOwner, type OwnerCommand } from './owner-commands.js';
import { Wallet } from './wallet.js';
import { acquireWriterLock } from './writer-lock.js';
import { browserCommand, pairingCode, type BrowserCommand } from './browser-memory.js';

const browserCaller = z.string().regex(/^(?:bleib@bleib\.dev|chrome-extension:\/\/[a-p]{32}\/)$/);
const socketPath = (home: string) => join(home, 'owner.sock');
const retiredHandoff = /^\.owner-open-[0-9a-f-]{36}\.html$/;

function walletOrigin(home: string) {
  const port = home === join(homedir(), '.bleib') ? 8847 : 20000 + parseInt(sha256(home).slice(0, 8), 16) % 25000;
  return `http://127.0.0.1:${port}`;
}

const redeemSchema = z.object({ code: pairingCode }).strict();

async function runBrowser(wallet: Wallet, connections: BrowserConnections, req: IncomingMessage, res: ServerResponse) {
  const parsed = z.strictObject({ caller: browserCaller, command: browserCommand }).safeParse(await jsonBody(req, 145 * 1024));
  if (!parsed.success) return json(res, 400, { value: { state: 'invalid' } });
  const { caller, command: cmd } = parsed.data;
  let value: unknown;
  switch (cmd.action) {
    case 'begin-connect': value = connections.begin(caller, cmd.request); break;
    case 'connection': value = connections.take(caller, cmd.request); break;
    case 'wallet': value = { state: (await wallet.ownerStatus()).unlocked ? 'online' : 'locked' }; break;
    default: value = await runBrowserCore(wallet, cmd);
  }
  if ('credential' in cmd && 'state' in (value as { state?: unknown }) &&
      (value as { state?: unknown }).state === 'denied') {
    const status = await wallet.browserStatus(cmd.credential);
    if (status.state === 'consent_withdrawn') value = status;
  }
  return json(res, 200, { value });
}

function handle(handler: (req: IncomingMessage, res: ServerResponse) => Promise<unknown>) {
  return (req: IncomingMessage, res: ServerResponse) => {
    void handler(req, res).catch((error: unknown) => {
      if (res.destroyed) return;
      if (res.headersSent) return res.end();
      if (error instanceof UserError) json(res, 400, { error: error.message });
      else json(res, 503, { error: 'The wallet could not complete that request.' });
    });
  };
}

function listen(server: Server, options: { host: string; port: number } | { path: string }) {
  return new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
}

function close(server: Server) {
  return new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  });
}

export async function startDaemon(directory: string, options: Omit<ConstructorParameters<typeof Wallet>[2], 'onLock' | 'routes'> & { routes?: ProxyRoutes; localOnly?: boolean; ephemeralPort?: boolean }) {
  await verifyHome(directory);
  const home = await realpath(directory);
  const address = new URL(walletOrigin(home));
  const connections = new BrowserConnections(options.now);
  const sessions = new OwnerSessions(options.now);
  let wallet: Wallet;
  let mcp: McpHttp;
  let stopping = false;
  const agent = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, handle(async (req, res) => {
    if (stopping) return text(res, 503, 'The wallet is stopping.');
    const origin = address.origin;
    if (req.headers.host !== address.host || (req.headers.origin && req.headers.origin !== origin)) {
      return text(res, 403, 'This address is blocked.');
    }
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return text(res, 400, 'Invalid address.');
    const { pathname, origin: requestOrigin } = new URL(req.url, origin);
    if (requestOrigin !== origin) return text(res, 400, 'Invalid address.');
    if (isProxyPath(pathname)) return handleProxy(wallet, options.routes ?? {}, req, res, pathname);
    if (pathname === '/mcp') return mcp.handle(req, res);
    if (pathname === '/pair' && req.method === 'POST') {
      const parsed = redeemSchema.safeParse(await jsonBody(req));
      if (!parsed.success) throw new UserError('The pairing code is invalid.');
      return json(res, 200, await wallet.redeem(parsed.data.code));
    }
    return text(res, 404, 'Page not found.');
  }));

  const localAgent = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 },
    handle(async (req, res) => {
      if (stopping) return text(res, 503, 'The wallet is stopping.');
      if (req.method !== 'POST' || req.url !== '/stdio') return text(res, 404, 'Page not found.');
      return handleBridge(wallet, req, res);
    }));

  const owner = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 },
    handle(async (req, res) => {
      if (stopping) return text(res, 503, 'The wallet is stopping.');
      if (req.method !== 'POST') return text(res, 404, 'Page not found.');
      if (req.url === '/extension') return runBrowser(wallet, connections, req, res);
      if (req.url !== '/owner' && req.url !== '/browser-owner') return text(res, 404, 'Page not found.');
      const body = await jsonBody(req, 768 * 1024);
      if (req.url === '/owner') {
        const parsed = ownerCommand.safeParse(body);
        if (!parsed.success) {
          const invalidKey = parsed.error.issues.some(issue => issue.message === hybridIdentityRequired.en);
          throw new UserError(invalidKey ? hybridIdentityRequired.en : 'The wallet command was not understood.');
        }
        return json(res, 200, { value: await runOwner(wallet, connections, parsed.data) ?? null });
      }
      const parsed = z.strictObject({ caller: browserCaller, session: z.string().regex(credentialPattern).optional(),
        command: ownerCommand }).safeParse(body);
      if (!parsed.success) throw new UserError('The wallet command was not understood.');
      const { caller, session, command } = parsed.data;
      return json(res, 200, { value: await runOwner(wallet, connections, command, { caller, session, sessions }) ?? null });
    }));
  const releaseWriter = await acquireWriterLock(home);
  try {
    if (!options.localOnly) {
      await listen(agent, { host: '127.0.0.1', port: options.ephemeralPort ? 0 : Number(address.port) });
      if (options.ephemeralPort) {
        const bound = agent.address();
        if (!bound || typeof bound === 'string') throw new UserError('The wallet transport address could not be opened.');
        address.port = String(bound.port);
      }
    }
    wallet = new Wallet(home, address.origin, { ...options, onLock: () => { connections.clear(); sessions.clear(); } });
    mcp = new McpHttp(wallet);
    for (const name of await readdir(home)) {
      if (retiredHandoff.test(name)) await rm(join(home, name), { force: true });
    }
    await rm(socketPath(home), { force: true });
    await listen(owner, { path: socketPath(home) });
    await chmod(socketPath(home), 0o600);
    await rm(agentSocket(home), { force: true });
    await listen(localAgent, { path: agentSocket(home) });
    await chmod(agentSocket(home), 0o600);
  } catch (error) {
    if (owner.listening) await close(owner);
    if (localAgent.listening) await close(localAgent);
    if (agent.listening) await close(agent);
    await releaseWriter();
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new UserError('The wallet transport address is busy.');
    }
    throw error;
  }
  let shutdown: Promise<void> | undefined;
  return {
    origin: address.origin,
    wallet,
    close() {
      stopping = true;
      return shutdown ??= (async () => {
        try {
          await Promise.all([close(owner), close(localAgent)]);
          await mcp.close();
          await wallet.lock();
        } finally {
          if (agent.listening) await close(agent);
          await releaseWriter();
        }
      })();
    },
  };
}

export function callOwner(home: string, input: OwnerCommand) {
  return callSocket(home, '/owner', input);
}

export function callBrowser(home: string, input: BrowserCommand, caller = 'bleib@bleib.dev') {
  return callSocket(home, '/extension', { caller, command: input });
}

export function callBrowserOwner(home: string, caller: string, command: OwnerCommand, session?: string) {
  return callSocket(home, '/browser-owner', { caller, command, session });
}

async function callSocket(home: string, path: string, input: OwnerCommand | { caller: string; command: BrowserCommand | OwnerCommand; session?: string }): Promise<unknown> {
  await verifyHome(home);
  const socket = socketPath(home);
  const info = await lstat(socket).catch(() => undefined);
  if (!info?.isSocket() || (process.getuid && (info.uid !== process.getuid() || (info.mode & 0o077) !== 0))) {
    throw new UserError('Start bleib serve in another terminal, then try again.');
  }
  const packet = JSON.stringify(input);
  return new Promise((resolve, reject) => {
    const req = request({
      socketPath: socket, method: 'POST', path,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(packet) },
    }, res => {
      const parts: Buffer[] = [];
      res.on('data', chunk => parts.push(chunk));
      res.on('error', () => reject(new UserError('The daemon connection ended.')));
      res.on('end', () => {
        try {
          const report = JSON.parse(Buffer.concat(parts).toString('utf8')) as { value?: unknown; error?: string };
          if (res.statusCode === 200) resolve(report.value);
          else reject(new UserError(report.error ?? 'The wallet command failed.'));
        } catch {
          reject(new UserError('The daemon response could not be read.'));
        }
      });
    });
    const action = 'action' in input ? input.action : input.command.action;
    if (!['migrate', 'finish-migration', 'backup', 'export-all', 'delete-all'].includes(action)) req.setTimeout(15_000, () => req.destroy());
    req.on('error', () => reject(new UserError('Start bleib serve in another terminal, then try again.')));
    req.end(packet);
  });
}
