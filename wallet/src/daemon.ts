import { chmod, lstat, realpath, rm } from 'node:fs/promises';
import { createServer, request, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { sha256, UserError } from './domain.js';
import { json, jsonBody, text } from './http.js';
import { handleBridge, McpHttp } from './mcp.js';
import { clearAbandonedHandoffs } from './owner-handoff.js';
import { verifyHome } from './store.js';
import { handleProxy, isProxyPath, type ProxyRoutes } from './proxy.js';
import { Browser } from './ui.js';
import { Wallet } from './wallet.js';
import { acquireWriterLock } from './writer-lock.js';
import { browserCommand, pairingCode, type BrowserCommand } from './browser-memory.js';

const socketPath = (home: string) => join(home, 'owner.sock');

export function walletOrigin(home: string) {
  const port = home === join(homedir(), '.bleib') ? 8847 : 20000 + parseInt(sha256(home).slice(0, 8), 16) % 25000;
  return `http://127.0.0.1:${port}`;
}

const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('unlock'), passphrase: z.string().max(1024) }),
  z.object({ action: z.literal('lock') }),
  z.object({ action: z.literal('recover'), identity: z.string().max(100), passphrase: z.string().max(1024) }),
  z.strictObject({ action: z.literal('migrate'), identity: z.string().regex(/^AGE-SECRET-KEY-1[A-Z0-9]{58}$/),
    oldPassphrase: z.string().max(1024), newPassphrase: z.string().max(1024) }),
  z.strictObject({ action: z.literal('finish-migration') }),
  z.object({ action: z.literal('import'), path: z.string().max(4096), dialect: z.enum(['openclaw', 'hermes']) }),
  z.object({ action: z.literal('pair'), name: z.string().max(100), destination: z.string().max(115), model: z.string().max(100).optional(), proxy: z.enum(['openai', 'anthropic']).optional() }),
  z.object({ action: z.literal('redeem'), code: pairingCode }).strict(),
  z.object({ action: z.literal('revoke'), target: z.string().max(100) }),
  z.object({ action: z.literal('ui'), browserCode: z.boolean().optional() }),
  z.object({ action: z.literal('summary') }),
  z.object({ action: z.literal('verify-receipts') }),
  z.object({ action: z.literal('export-receipts'), id: z.string().max(100).optional() }),
  z.object({ action: z.literal('receipts'), id: z.string().max(100).optional() }),
]);

type OwnerCommand = z.infer<typeof command>;
const redeemSchema = z.object({ code: pairingCode }).strict();

async function runOwner(wallet: Wallet, browser: Browser, req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST' || req.url !== '/owner') return text(res, 404, 'Page not found.');
  const parsed = command.safeParse(await jsonBody(req));
  if (!parsed.success) throw new UserError('The wallet command was not understood.');
  const cmd = parsed.data;
  let value: unknown;
  switch (cmd.action) {
    case 'unlock': value = await wallet.unlock(cmd.passphrase); break;
    case 'lock': value = await wallet.lock(); break;
    case 'recover': value = await wallet.recover(cmd.identity, cmd.passphrase); break;
    case 'migrate': value = await wallet.migrate(cmd.oldPassphrase, cmd.identity, cmd.newPassphrase); break;
    case 'finish-migration': value = await wallet.finishMigration(); break;
    case 'import': value = await wallet.importWorkspace(cmd.path, cmd.dialect); break;
    case 'pair': value = await wallet.pair(cmd.name, cmd.destination, cmd.model, cmd.proxy); break;
    case 'redeem': value = await wallet.redeem(cmd.code); break;
    case 'revoke': value = await wallet.revoke(cmd.target); break;
    case 'ui': value = await browser.openFromCli(cmd.browserCode); break;
    case 'verify-receipts': value = await wallet.verifyReceipts(); break;
    case 'export-receipts': value = await wallet.exportReceipts(cmd.id); break;
    case 'summary': value = await wallet.summary(); break;
    case 'receipts': value = await wallet.receipts(cmd.id); break;
  }
  json(res, 200, { value: value ?? null });
}

async function runBrowser(wallet: Wallet, browser: Browser, origin: string, req: IncomingMessage, res: ServerResponse) {
  const parsed = browserCommand.safeParse(await jsonBody(req, 144 * 1024));
  if (!parsed.success) return json(res, 400, { value: { state: 'invalid' } });
  const cmd = parsed.data;
  let value: unknown;
  switch (cmd.action) {
    case 'begin-connect': value = browser.beginConnection(); break;
    case 'connection': value = browser.takeConnection(cmd.request); break;
    case 'wallet': value = { state: (await wallet.ownerStatus()).unlocked ? 'online' : 'locked', origin }; break;
    case 'pair': {
      try {
        value = await wallet.redeemBrowser(cmd.code);
      } catch (error) {
        if (!(error instanceof UserError)) throw error;
        value = { state: (await wallet.ownerStatus()).unlocked ? 'invalid_code' : 'locked' };
      }
      break;
    }
    case 'review-status': value = await wallet.reviewStatus(cmd.credential); break;
    case 'quiet': value = await wallet.quietBrowser(cmd); break;
    case 'undo-save': value = await wallet.undoCapture(cmd); break;
    case 'status': value = await wallet.browserStatus(cmd.credential); break;
    case 'propose':
    case 'import': value = await wallet.proposeBrowser(cmd); break;
    case 'preview': value = await wallet.previewBrowser(cmd); break;
    case 'release': value = await wallet.releaseBrowser(cmd); break;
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

export async function startDaemon(directory: string, options: Omit<ConstructorParameters<typeof Wallet>[2], 'onLock' | 'routes'> & { routes?: ProxyRoutes }) {
  await verifyHome(directory);
  const home = await realpath(directory);
  const origin = walletOrigin(home);
  const address = new URL(origin);
  const wallet = new Wallet(home, origin, { ...options, onLock: () => browser.clear() });
  const browser = new Browser(wallet, origin, options.now);
  const mcp = new McpHttp(wallet);
  let stopping = false;
  const ui = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, handle(async (req, res) => {
    if (stopping) return text(res, 503, 'The wallet is stopping.');
    if (req.headers.host !== address.host || (req.headers.origin && req.headers.origin !== origin)) {
      return text(res, 403, 'This address is blocked.');
    }
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return text(res, 400, 'Invalid address.');
    const { pathname, origin: requestOrigin } = new URL(req.url, origin);
    if (requestOrigin !== origin) return text(res, 400, 'Invalid address.');
    if (isProxyPath(pathname)) return handleProxy(wallet, options.routes ?? {}, req, res, pathname);
    if (pathname === '/stdio' && req.method === 'POST') return handleBridge(wallet, req, res);
    if (pathname === '/mcp') return mcp.handle(req, res);
    if (pathname === '/pair' && req.method === 'POST') {
      const parsed = redeemSchema.safeParse(await jsonBody(req));
      if (!parsed.success) throw new UserError('The pairing code is invalid.');
      return json(res, 200, await wallet.redeem(parsed.data.code));
    }
    return browser.handle(req, res, pathname);
  }));

  const owner = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 },
    handle(async (req, res) => {
      if (stopping) return text(res, 503, 'The wallet is stopping.');
      if (req.method === 'POST' && req.url === '/extension') return runBrowser(wallet, browser, origin, req, res);
      return runOwner(wallet, browser, req, res);
    }));
  const releaseWriter = await acquireWriterLock(home);
  try {
    await listen(ui, { host: '127.0.0.1', port: Number(address.port) });
    await clearAbandonedHandoffs(home);
    await rm(socketPath(home), { force: true });
    await listen(owner, { path: socketPath(home) });
    await chmod(socketPath(home), 0o600);
  } catch (error) {
    if (owner.listening) await close(owner);
    if (ui.listening) await close(ui);
    await releaseWriter();
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      throw new UserError('The wallet transport address is busy.');
    }
    throw error;
  }
  let shutdown: Promise<void> | undefined;
  return {
    origin,
    wallet,
    close() {
      stopping = true;
      return shutdown ??= (async () => {
        await close(owner);
        await mcp.close();
        await wallet.lock();
        await close(ui);
        await releaseWriter();
      })();
    },
  };
}

export function callOwner(home: string, input: OwnerCommand) {
  return callSocket(home, '/owner', input);
}

export function callBrowser(home: string, input: BrowserCommand) {
  return callSocket(home, '/extension', input);
}

async function callSocket(home: string, path: '/owner' | '/extension', input: OwnerCommand | BrowserCommand): Promise<unknown> {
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
    if (input.action !== 'migrate' && input.action !== 'finish-migration') req.setTimeout(15_000, () => req.destroy());
    req.on('error', () => reject(new UserError('Start bleib serve in another terminal, then try again.')));
    req.end(packet);
  });
}
