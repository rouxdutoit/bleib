import { realpath } from 'node:fs/promises';
import { z } from 'zod';
import type { BrowserConnections } from './browser-connections.js';
import { credentialPattern, secret, sha256, UserError } from './domain.js';
import { ownerLanguage, saveOwnerLanguage, writeOwnerFile } from './owner-files.js';
import { ownerCommand, runOwnerCore, type OwnerCommand } from './owner-core.js';
import type { Wallet } from './wallet.js';

export { ownerCommand, type OwnerCommand };

const browserFile = z.strictObject({ action: z.literal('owner-file'), session: z.string().regex(credentialPattern), language: z.enum(['en', 'de']),
  file: z.enum(['export-receipts', 'export-all', 'backup']), passphrase: z.string().max(1024) });
const browserRequest = z.strictObject({ action: z.literal('owner'), session: z.string().regex(credentialPattern).optional(), command: ownerCommand });
export const browserOwnerRequest = z.discriminatedUnion('action', [
  browserRequest, browserFile, z.strictObject({ action: z.literal('owner-device-unlock') }),
  z.strictObject({ action: z.literal('owner-restore'), language: z.enum(['en', 'de']) }),
]);

const installedOnly = new Set<OwnerCommand['action']>([
  'connections', 'approve-browser', 'decline-browser', 'disconnect-browsers', 'recover', 'migrate', 'finish-migration', 'import',
  'pair', 'redeem', 'recovery-kit', 'owner-language', 'set-language',
]);

export class OwnerSessions {
  private sessions = new Map<string, { caller: string; expires: number }>();
  constructor(private now = Date.now) {}

  start(caller: string) {
    for (const [key, item] of this.sessions) if (item.expires <= this.now()) this.sessions.delete(key);
    if (this.sessions.size >= 64) this.sessions.delete(this.sessions.keys().next().value!);
    const session = secret();
    this.sessions.set(sha256(session), { caller, expires: this.now() + 30 * 60_000 });
    return { session };
  }

  valid(caller: string, session?: string) {
    const entry = session && this.sessions.get(sha256(session));
    return !!entry && entry.caller === caller && entry.expires > this.now();
  }

  clear() { this.sessions.clear(); }
}

export async function runOwner(wallet: Wallet, connections: BrowserConnections, cmd: OwnerCommand,
  browser?: { caller: string; session?: string; sessions: OwnerSessions }) {
  const allowed = browser && (() => browser.sessions.valid(browser.caller, browser.session));
  if (browser && installedOnly.has(cmd.action)) throw new UserError('Open the bleib desktop app for this action.');
  if (cmd.action === 'owner-language') return ownerLanguage(wallet.home);
  if (cmd.action === 'set-language') return saveOwnerLanguage(wallet.home, cmd.language);
  if (cmd.action === 'unlock') return wallet.unlock(cmd.passphrase, browser && (() => browser.sessions.start(browser.caller)));
  return runOwnerCore(wallet, cmd, { allowed, paginate: !!browser, desktopActions: async fresh => {
    const save = (name: string) => (value: Uint8Array | string) => writeOwnerFile(wallet.home, name, value);
    switch (cmd.action) {
    case 'installed-tools': return wallet.installedClients(allowed);
    case 'connect-tool': return wallet.connectClient(cmd.client, cmd.digest, cmd.destination, await realpath(process.argv[1]!), fresh);
    case 'connections': {
      if (!(await wallet.ownerStatus()).unlocked) throw new UserError('Unlock your bleib to continue.');
      return connections.list();
    }
    case 'approve-browser': return connections.approve(wallet, cmd.id);
    case 'decline-browser': return connections.decline(wallet, cmd.id);
    case 'disconnect-browsers': return wallet.withdrawBrowserConsent(() => connections.clear());
    case 'export-receipts': {
      const output = cmd.path && save(cmd.path);
      if (browser && !output) throw new UserError('Choose where to save your receipts.');
      return wallet.exportReceipts(cmd.id, fresh, output ? data => output(JSON.stringify(data, null, 2) + '\n') : undefined);
    }
    case 'export-all': return wallet.exportEverything(fresh, save(cmd.path));
    case 'backup': return wallet.backup(fresh, save(cmd.path));
    case 'recovery-kit': return wallet.exportRecovery(cmd.passphrase, fresh, cmd.language);
    case 'recover': return wallet.recover(cmd.identity, cmd.passphrase);
    case 'migrate': return wallet.migrate(cmd.oldPassphrase, cmd.identity, cmd.newPassphrase);
    case 'finish-migration': return wallet.finishMigration();
    case 'import': return wallet.importWorkspace(cmd.path, cmd.dialect);
    case 'pair': return wallet.pair(cmd.name, cmd.destination, cmd.model, cmd.proxy, fresh);
    case 'redeem': return wallet.redeem(cmd.code);
      default: throw new UserError('This action is unavailable.');
    }
  } });
}
