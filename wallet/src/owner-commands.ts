import { realpath } from 'node:fs/promises';
import { z } from 'zod';
import type { BrowserConnections } from './browser-connections.js';
import { pairingCode } from './browser-memory.js';
import { credentialPattern, kindSchema, secret, sha256, UserError } from './domain.js';
import { ownerLanguage, saveOwnerLanguage, writeOwnerFile } from './owner-files.js';
import type { Wallet } from './wallet.js';

const passphrase = z.string().max(1024);
const proof = passphrase.optional();
const id = z.string().uuid();
const receiptId = z.string().min(1).max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const token = z.string().regex(credentialPattern);
const path = z.string().min(1).max(4096);
const place = z.string().min(1).max(115);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const title = z.string().max(120);
const version = z.number().int().positive();
const body = z.string().max(128 * 1024);
const offset = z.number().int().min(0).max(1_000_000).optional();
const language = z.enum(['en', 'de']);
const confirmation = z.enum(['DELETE EVERYTHING', 'ALLES LÖSCHEN']);
const recoveryIdentity = z.string().regex(/^AGE-SECRET-KEY-1[A-Z0-9]{58}$/);

export const ownerCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('owner-status') }),
  z.strictObject({ action: z.literal('owner-language') }),
  z.strictObject({ action: z.literal('set-language'), language: language.nullable() }),
  z.strictObject({ action: z.literal('unlock'), passphrase }),
  z.strictObject({ action: z.literal('lock') }),
  z.strictObject({ action: z.literal('entries'), offset }),
  z.strictObject({ action: z.literal('entry'), id }),
  z.strictObject({ action: z.literal('edit'), id, version, title, body, kind: kindSchema, sensitive: z.boolean(), ownerOnly: z.boolean().optional() }),
  z.strictObject({ action: z.literal('delete'), id, version }),
  z.strictObject({ action: z.literal('undo-delete'), token }),
  z.strictObject({ action: z.literal('delete-all'), confirmation, passphrase }),
  z.strictObject({ action: z.literal('proposals'), offset }),
  z.strictObject({ action: z.literal('review-seen') }),
  z.strictObject({ action: z.literal('reset-picker') }),
  z.strictObject({ action: z.literal('keep-all') }),
  z.strictObject({ action: z.literal('decide-proposal'), id, choice: z.enum(['save', 'dismiss']),
    share: z.boolean().optional(), edit: z.strictObject({ title, content: body, kind: kindSchema }).optional() }),
  z.strictObject({ action: z.literal('import-provider-export'), provider: z.enum(['ChatGPT', 'Claude', 'Gemini']),
    entries: z.array(z.strictObject({ content: z.string().trim().min(2).max(8000).regex(/^[^\p{Cc}\p{Cf}]+$/u),
      source: z.enum(['memory', 'chat']), observedAt: z.number().int().positive().max(8.64e15).optional() })).min(1).max(600)
      .refine(entries => Buffer.byteLength(JSON.stringify(entries)) <= 340 * 1024) }),
  z.strictObject({ action: z.literal('pending-imports') }),
  z.strictObject({ action: z.literal('import-review'), id, offset }),
  z.strictObject({ action: z.literal('decide-import'), id, item: id.optional(), choice: z.enum(['keep', 'remove']) }),
  z.strictObject({ action: z.literal('undo-import'), id }),
  z.strictObject({ action: z.literal('paste'), provider: z.enum(['ChatGPT', 'Claude', 'Gemini']), body: z.string().max(640 * 1024) }),
  z.strictObject({ action: z.literal('approvals'), id: id.optional(), offset }),
  z.strictObject({ action: z.literal('approve'), id, choice: z.enum(['once', 'introduce', 'no']), passphrase: proof }),
  z.strictObject({ action: z.literal('destination-alerts') }),
  z.strictObject({ action: z.literal('clear-alerts') }),
  z.strictObject({ action: z.literal('grants') }),
  z.strictObject({ action: z.literal('always-add-entries'), offset }),
  z.strictObject({ action: z.literal('always-add'), id, version: z.int().positive(), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('automatic'), id, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('revoke'), target: z.string().max(100) }),
  z.strictObject({ action: z.literal('private-kinds') }),
  z.strictObject({ action: z.literal('mark-private'), kinds: z.array(kindSchema).max(32) }),
  z.strictObject({ action: z.literal('rules') }),
  z.strictObject({ action: z.literal('preview-rule'), text: z.string().max(500) }),
  z.strictObject({ action: z.literal('save-rule'), text: z.string().max(500), fingerprint: digest }),
  z.strictObject({ action: z.literal('remove-rule'), id }),
  z.strictObject({ action: z.literal('installed-tools') }),
  z.strictObject({ action: z.literal('connect-tool'), client: z.string().max(40), digest, destination: place, passphrase }),
  z.strictObject({ action: z.literal('connections') }),
  z.strictObject({ action: z.literal('approve-browser'), id }),
  z.strictObject({ action: z.literal('decline-browser'), id }),
  z.strictObject({ action: z.literal('disconnect-browsers') }),
  z.strictObject({ action: z.literal('receipts'), id: receiptId.optional(), agent: receiptId.optional(), kind: kindSchema.optional(), offset }),
  z.strictObject({ action: z.literal('receipt-sources') }),
  z.strictObject({ action: z.literal('summary') }),
  z.strictObject({ action: z.literal('memory-changes'), offset }),
  z.strictObject({ action: z.literal('verify-receipts') }),
  z.strictObject({ action: z.literal('export-receipts'), id: receiptId.optional(), path: path.optional(), passphrase }),
  z.strictObject({ action: z.literal('export-all'), path, passphrase }),
  z.strictObject({ action: z.literal('backup'), path, passphrase }),
  z.strictObject({ action: z.literal('recovery-kit'), passphrase }),
  z.strictObject({ action: z.literal('recover'), identity: recoveryIdentity, passphrase }),
  z.strictObject({ action: z.literal('migrate'), identity: recoveryIdentity, oldPassphrase: passphrase, newPassphrase: passphrase }),
  z.strictObject({ action: z.literal('finish-migration') }),
  z.strictObject({ action: z.literal('import'), path, dialect: z.enum(['openclaw', 'hermes']) }),
  z.strictObject({ action: z.literal('pair'), name: z.string().max(100), destination: place, model: z.string().max(100).optional(),
    proxy: z.enum(['openai', 'anthropic']).optional(), passphrase }),
  z.strictObject({ action: z.literal('redeem'), code: pairingCode }),
]);
export type OwnerCommand = z.infer<typeof ownerCommand>;

const browserFile = z.strictObject({ action: z.literal('owner-file'), session: token, language,
  file: z.enum(['export-receipts', 'export-all', 'backup']), passphrase });
const browserRequest = z.strictObject({ action: z.literal('owner'), session: token.optional(), command: ownerCommand });
export const browserOwnerRequest = z.discriminatedUnion('action', [
  browserRequest, browserFile, z.strictObject({ action: z.literal('owner-device-unlock') }),
  z.strictObject({ action: z.literal('owner-restore'), language }),
]);

const installedOnly = new Set<OwnerCommand['action']>([
  'connections', 'approve-browser', 'decline-browser', 'disconnect-browsers', 'recover', 'migrate', 'finish-migration', 'import',
  'pair', 'redeem', 'recovery-kit', 'owner-language', 'set-language',
]);

const perPage = 12;
function page<T>(items: T[], offset = 0) {
  return { items: items.slice(offset, offset + perPage), next: offset + perPage < items.length ? offset + perPage : null };
}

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
  if (cmd.action === 'owner-status') {
    const { unlocked } = await wallet.ownerStatus();
    return { unlocked: unlocked && (!allowed || allowed()) };
  }
  if (allowed && !allowed()) throw new UserError('Unlock your bleib to continue.');
  const fresh = wallet.fresh('passphrase' in cmd ? cmd.passphrase : undefined, allowed);
  const save = (name: string) => (value: Uint8Array | string) => writeOwnerFile(wallet.home, name, value);

  switch (cmd.action) {
    case 'lock': return wallet.lock(allowed);
    case 'reset-picker': return wallet.resetPicker(allowed);
    case 'entries': return page(await wallet.entries(allowed), cmd.offset);
    case 'entry': return wallet.entry(cmd.id, allowed);
    case 'edit': return wallet.edit(cmd.id, cmd.version, cmd, allowed);
    case 'delete': return wallet.deleteEntry(cmd.id, cmd.version, allowed);
    case 'undo-delete': return wallet.undoDeletion(cmd.token, allowed);
    case 'delete-all': return wallet.deleteEverything(cmd.passphrase, fresh);
    case 'proposals': return page(await wallet.proposals(allowed), cmd.offset);
    case 'review-seen': return wallet.markReviewSeen(allowed);
    case 'keep-all': return wallet.keepAllProposals(allowed);
    case 'decide-proposal': return wallet.decideProposal(cmd.id, cmd.choice, cmd.edit, allowed, cmd.share);
    case 'import-provider-export': return wallet.importProviderExport(cmd.provider, cmd.entries, allowed);
    case 'pending-imports': return wallet.pendingImports(allowed);
    case 'import-review': return page(await wallet.importReview(cmd.id, allowed), cmd.offset);
    case 'decide-import': return wallet.decideImport(cmd.id, cmd.choice, cmd.item, allowed);
    case 'undo-import': return wallet.undoProviderImport(cmd.id, allowed);
    case 'paste': return wallet.pasteMemory(cmd.provider, cmd.body, allowed);
    case 'approvals': {
      const items = await wallet.approvals(allowed);
      return page(cmd.id ? items.filter(item => item.id === cmd.id) : items, cmd.offset);
    }
    case 'approve': return wallet.approve(cmd.id, cmd.choice, false, allowed, fresh);
    case 'grants': return wallet.grants(allowed);
    case 'always-add-entries': return page(await wallet.alwaysAddEntries(allowed), cmd.offset);
    case 'always-add': return wallet.setAlwaysAdd(cmd.id, cmd.version, cmd.enabled, allowed);
    case 'automatic': return wallet.automatic(cmd.id, cmd.enabled, allowed);
    case 'revoke': return wallet.revoke(cmd.target, allowed);
    case 'private-kinds': return wallet.privateKinds(allowed);
    case 'mark-private': return wallet.markPrivateKinds(cmd.kinds, allowed);
    case 'rules': return wallet.rules(allowed);
    case 'preview-rule': return wallet.previewRule(cmd.text, allowed);
    case 'save-rule': return wallet.saveRule(cmd.text, cmd.fingerprint, allowed);
    case 'remove-rule': return wallet.removeRule(cmd.id, allowed);
    case 'destination-alerts': return wallet.destinationAlerts(allowed);
    case 'clear-alerts': return wallet.clearDestinationAlerts(allowed);
    case 'installed-tools': return wallet.installedClients(allowed);
    case 'connect-tool': return wallet.connectClient(cmd.client, cmd.digest, cmd.destination, await realpath(process.argv[1]!), fresh);
    case 'connections': {
      if (!(await wallet.ownerStatus()).unlocked) throw new UserError('Unlock your bleib to continue.');
      return connections.list();
    }
    case 'approve-browser': return connections.approve(wallet, cmd.id);
    case 'decline-browser': return connections.decline(wallet, cmd.id);
    case 'disconnect-browsers': return wallet.withdrawBrowserConsent(() => connections.clear());
    case 'receipts': {
      const receipts = (await wallet.receipts(cmd.id, allowed)).filter(item =>
        (!cmd.agent || item.agent_id === cmd.agent) && (!cmd.kind || item.kinds.includes(cmd.kind)));
      return cmd.offset === undefined && !browser ? receipts : page(receipts, cmd.offset);
    }
    case 'summary': return wallet.summary(allowed);
    case 'receipt-sources': {
      const receipts = await wallet.receipts(undefined, allowed);
      return [...new Map(receipts.map(item => [item.agent_id, item.agent])).entries()];
    }
    case 'memory-changes': return page(await wallet.memoryChanges(allowed), cmd.offset);
    case 'verify-receipts': return wallet.verifyReceipts(allowed);
    case 'export-receipts': {
      const output = cmd.path && save(cmd.path);
      if (browser && !output) throw new UserError('Choose where to save your receipts.');
      return wallet.exportReceipts(cmd.id, fresh, output ? data => output(JSON.stringify(data, null, 2) + '\n') : undefined);
    }
    case 'export-all': return wallet.exportEverything(fresh, save(cmd.path));
    case 'backup': return wallet.backup(fresh, save(cmd.path));
    case 'recovery-kit': return wallet.exportRecovery(cmd.passphrase, fresh);
    case 'recover': return wallet.recover(cmd.identity, cmd.passphrase);
    case 'migrate': return wallet.migrate(cmd.oldPassphrase, cmd.identity, cmd.newPassphrase);
    case 'finish-migration': return wallet.finishMigration();
    case 'import': return wallet.importWorkspace(cmd.path, cmd.dialect);
    case 'pair': return wallet.pair(cmd.name, cmd.destination, cmd.model, cmd.proxy, fresh);
    case 'redeem': return wallet.redeem(cmd.code);
  }
}
