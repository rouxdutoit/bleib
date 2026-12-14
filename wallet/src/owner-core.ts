import { hybridIdentityRequired, isHybridIdentity } from './age.js';
import { importItemsLimit } from './provider-reply.js';
import { importHintLimit, importSensitiveKinds, importV2ItemsLimit, type ImportMetadata } from './import-metadata.js';
import { byteLength } from './primitives.js';
import * as z from 'zod';
import { pairingCode } from './browser-memory.js';
import { kindSchema } from './request-schema.js';
import { credentialPattern, UserError } from './domain.js';
import type { WalletCore } from './wallet-core.js';
import { ruleFields, ruleFileLimit, ruleScope } from './working-rules.js';

const passphrase = z.string().max(1024);
const proof = passphrase.optional();
const id = z.string().uuid();
const receiptId = z.string().min(1).max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u);
const token = z.string().regex(credentialPattern);
const path = z.string().min(1).max(4096);
const place = z.string().min(1).max(115);
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const projectedCategory = z.enum(['food', 'travel']);
const title = z.string().max(120);
const version = z.number().int().positive();
const body = z.string().max(128 * 1024);
const offset = z.number().int().min(0).max(1_000_000).optional();
const language = z.enum(['en', 'de']);
const confirmation = z.enum(['DELETE EVERYTHING', 'ALLES LÖSCHEN']);
const recoveryIdentity = z.string().refine(isHybridIdentity, hybridIdentityRequired.en);

const guidedFacts = z.array(z.string().trim().min(2).max(500)
  .refine(text => !/[<>\p{Cc}\p{Cf}]|(?:https?:\/\/|javascript:|data:text\/html|www\.)/iu.test(text))).min(1).max(importItemsLimit)
  .refine(facts => byteLength(JSON.stringify(facts)) <= 96 * 1024);
// The facts a restored backup kept Private stay Private, whatever their words suggest.
const privateFacts = z.array(z.int().min(0).max(importItemsLimit - 1)).max(importItemsLimit).optional();

const guidedMetadata = z.array(z.strictObject({
  hints: z.array(z.string().min(2).max(32)).max(importHintLimit).optional(),
  source: z.enum(['told', 'inferred']).optional(),
  since: z.string().max(10).optional(),
  sensitive: z.enum(Object.keys(importSensitiveKinds) as [NonNullable<ImportMetadata['sensitive']>]).optional(),
}).nullable()).max(importV2ItemsLimit).optional();

export const ownerCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('owner-status') }),
  z.strictObject({ action: z.literal('owner-language') }),
  z.strictObject({ action: z.literal('set-language'), language: language.nullable() }),
  z.strictObject({ action: z.literal('unlock'), passphrase }),
  z.strictObject({ action: z.literal('lock') }),
  z.strictObject({ action: z.literal('entries'), offset }),
  z.strictObject({ action: z.literal('entry'), id }),
  z.strictObject({ action: z.literal('memory-index'), offset }),
  z.strictObject({ action: z.literal('memory-search'), query: z.string().trim().min(1).max(120), language }),
  z.strictObject({ action: z.literal('memory-detail'), id }),
  z.strictObject({ action: z.literal('working-rule-save'), id: id.optional(), version: version.optional(), text: z.string().max(2000), fields: ruleFields }),
  z.strictObject({ action: z.literal('working-rule-enabled'), id, version, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('working-rules-preview'), name: z.string().max(120), text: z.string().max(ruleFileLimit), project: ruleScope.optional() }),
  z.strictObject({ action: z.literal('working-rules-import'), token, selected: z.array(z.int().nonnegative()).max(120) }),
  z.strictObject({ action: z.literal('working-rules-pending') }),
  z.strictObject({ action: z.literal('working-rules-export') }),
  z.strictObject({ action: z.literal('capture-memory'), note: z.string().trim().min(2).max(240), ticket: token.optional() }),
  z.strictObject({ action: z.literal('undo-capture-memory'), id }),
  z.strictObject({ action: z.literal('new-memory'), body: z.string().trim().min(2).max(8000), kind: kindSchema.optional(), category: projectedCategory.optional(), sensitive: z.boolean() }),
  z.strictObject({ action: z.literal('memory-sharing'), id, version, agent: id, choice: z.enum(['always', 'ask']).nullable() }),
  z.strictObject({ action: z.literal('sharing-defaults') }),
  z.strictObject({ action: z.literal('dismiss-sharing-default'), agent: id, kind: z.union([kindSchema, projectedCategory]) }),
  z.strictObject({ action: z.literal('sharing-default'), agent: id, kind: z.union([kindSchema, projectedCategory]), choice: z.enum(['always', 'ask']).nullable() }),
  z.strictObject({ action: z.literal('tidy-memories') }),
  z.strictObject({ action: z.literal('tidy-memory'), keys: z.array(digest).min(1).max(100), batch: z.boolean().optional(),
    choice: z.enum(['keep', 'merge', 'newest', 'discard', 'selected']), entry: id.optional() }),
  z.strictObject({ action: z.literal('undo-tidy'), token, remember: z.boolean().optional() }),
  z.strictObject({ action: z.literal('edit'), id, version, title, body, kind: kindSchema, sensitive: z.boolean(), ownerOnly: z.boolean().optional(), category: projectedCategory.nullish() }),
  z.strictObject({ action: z.literal('delete'), id, version }),
  z.strictObject({ action: z.literal('delete-many'), items: z.array(z.strictObject({ id, version })).min(1).max(5000)
    .refine(items => new Set(items.map(item => item.id)).size === items.length) }),
  z.strictObject({ action: z.literal('undo-delete'), token }),
  z.strictObject({ action: z.literal('import-sources') }),
  z.strictObject({ action: z.literal('remove-working-pack'), id, version }),
  z.strictObject({ action: z.literal('delete-all'), confirmation, passphrase }),
  z.strictObject({ action: z.literal('proposals'), offset }),
  z.strictObject({ action: z.literal('review-seen') }),
  z.strictObject({ action: z.literal('reset-picker') }),
  z.strictObject({ action: z.literal('keep-all') }),
  z.strictObject({ action: z.literal('decide-proposal'), id, choice: z.enum(['save', 'dismiss']),
    share: z.boolean().optional(), edit: z.strictObject({ title, content: body, kind: kindSchema }).optional() }),
  z.strictObject({ action: z.literal('guided-import-preview'), facts: guidedFacts, private: privateFacts, metadata: guidedMetadata }),
  z.strictObject({ action: z.literal('practice-task'), site: z.enum(['chatgpt', 'claude', 'gemini']).optional(),
    tasks: z.array(z.strictObject({ text: z.string().trim().min(3).max(120), language: z.enum(['en', 'de']) })).min(1).max(12) }),
  z.strictObject({ action: z.literal('guided-import-save'), facts: guidedFacts, private: privateFacts, metadata: guidedMetadata, revision: digest,
    provider: z.enum(['ChatGPT', 'Claude', 'Gemini', 'bleib']),
    selection: z.array(z.strictObject({ index: z.number().int().min(0).max(importItemsLimit - 1), replace: z.boolean().optional() })).max(importItemsLimit) }),
  z.strictObject({ action: z.literal('import-provider-export'), provider: z.enum(['ChatGPT', 'Claude', 'Gemini']),
    entries: z.array(z.strictObject({ content: z.string().trim().min(2).max(8000).regex(/^[^\p{Cc}\p{Cf}]+$/u),
      source: z.enum(['memory', 'chat']), observedAt: z.number().int().positive().max(8.64e15).optional() })).min(1).max(600)
      .refine(entries => byteLength(JSON.stringify(entries)) <= 340 * 1024) }),
  z.strictObject({ action: z.literal('pending-imports') }),
  z.strictObject({ action: z.literal('import-review'), id, offset }),
  z.strictObject({ action: z.literal('decide-import'), id, item: id.optional(), choice: z.enum(['keep', 'remove']) }),
  z.strictObject({ action: z.literal('undo-import'), id }),
  z.strictObject({ action: z.literal('paste'), provider: z.enum(['ChatGPT', 'Claude', 'Gemini']), body: z.string().max(640 * 1024) }),
  z.strictObject({ action: z.literal('approvals'), id: id.optional(), offset }),
  z.strictObject({ action: z.literal('approve'), id, choice: z.enum(['once', 'always', 'introduce', 'no']), passphrase: proof }),
  z.strictObject({ action: z.literal('destination-alerts') }),
  z.strictObject({ action: z.literal('clear-alerts') }),
  z.strictObject({ action: z.literal('grants') }),
  z.strictObject({ action: z.literal('always-add-entries'), offset }),
  z.strictObject({ action: z.literal('always-add'), id, version: z.int().positive(), enabled: z.boolean() }),
  z.strictObject({ action: z.literal('automatic'), id, enabled: z.boolean() }),
  z.strictObject({ action: z.literal('revoke'), target: z.string().max(100) }),
  z.strictObject({ action: z.literal('reconnect'), id }),
  z.strictObject({ action: z.literal('private-kinds') }),
  z.strictObject({ action: z.literal('set-private-kind'), kind: kindSchema, enabled: z.boolean() }),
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
  z.strictObject({ action: z.literal('receipts'), id: receiptId.optional(), agent: receiptId.optional(), memory: id.optional(), kind: kindSchema.optional(), offset }),
  z.strictObject({ action: z.literal('receipt-sources') }),
  z.strictObject({ action: z.literal('receipt-memory-sources') }),
  z.strictObject({ action: z.literal('summary') }),
  z.strictObject({ action: z.literal('memory-changes'), offset }),
  z.strictObject({ action: z.literal('restore-reviewed-memory'), id }),
  z.strictObject({ action: z.literal('verify-receipts') }),
  z.strictObject({ action: z.literal('export-receipts'), id: receiptId.optional(), path: path.optional(), passphrase }),
  z.strictObject({ action: z.literal('export-all'), path, passphrase }),
  z.strictObject({ action: z.literal('backup'), path, passphrase }),
  z.strictObject({ action: z.literal('recovery-kit'), passphrase, language: language.optional() }),
  z.strictObject({ action: z.literal('recover'), identity: recoveryIdentity, passphrase }),
  z.strictObject({ action: z.literal('migrate'), identity: recoveryIdentity, oldPassphrase: passphrase, newPassphrase: passphrase }),
  z.strictObject({ action: z.literal('finish-migration') }),
  z.strictObject({ action: z.literal('import'), path, dialect: z.enum(['openclaw', 'hermes']) }),
  z.strictObject({ action: z.literal('pair'), name: z.string().max(100), destination: place, model: z.string().max(100).optional(),
    proxy: z.enum(['openai', 'anthropic']).optional(), passphrase }),
  z.strictObject({ action: z.literal('redeem'), code: pairingCode }),
]);
export type OwnerCommand = z.infer<typeof ownerCommand>;

const perPage = 12;
function page<T>(items: T[], offset = 0, size = perPage) {
  return { items: items.slice(offset, offset + size), next: offset + size < items.length ? offset + size : null };
}

export async function runOwnerCore(wallet: WalletCore, cmd: OwnerCommand, options: {
  allowed?: () => boolean;
  paginate?: boolean;
  desktopActions?: (fresh: ReturnType<WalletCore['fresh']>) => Promise<unknown>;
} = {}): Promise<unknown> {
  const { allowed, paginate, desktopActions } = options;
  if (cmd.action === 'owner-status') {
    const { unlocked } = await wallet.ownerStatus();
    return { unlocked: unlocked && (!allowed || allowed()) };
  }
  if (allowed && !allowed()) throw new UserError('Unlock your bleib to continue.');
  const fresh = wallet.fresh('passphrase' in cmd ? cmd.passphrase : undefined, allowed);
  switch (cmd.action) {
    case 'lock': return wallet.lock(allowed);
    case 'reset-picker': return wallet.resetPicker(allowed);
    case 'entries': return page(await wallet.entries(allowed), cmd.offset);
    case 'entry': return wallet.entry(cmd.id, allowed);
    case 'memory-index': return page(await wallet.memoryIndex(allowed), cmd.offset, 100);
    case 'memory-search': return wallet.memorySearch(cmd.query, cmd.language, allowed);
    case 'memory-detail': return wallet.memoryDetail(cmd.id, allowed);
    case 'working-rule-save': return wallet.saveWorkingRule(cmd.text, cmd.fields, cmd.id, cmd.version, allowed);
    case 'working-rule-enabled': return wallet.enableWorkingRule(cmd.id, cmd.version, cmd.enabled, allowed);
    case 'working-rules-preview': return wallet.prepareWorkingImport(cmd.name, cmd.text, cmd.project, allowed);
    case 'working-rules-import': return wallet.saveWorkingImport(cmd.token, cmd.selected, allowed);
    case 'working-rules-pending': return wallet.pendingWorkingImports(allowed);
    case 'working-rules-export': return wallet.exportableWorkingRules(allowed);
    case 'capture-memory': return wallet.captureOwner(cmd.note, cmd.ticket, allowed);
    case 'undo-capture-memory': return wallet.undoOwnerCapture(cmd.id, allowed);
    case 'new-memory': return wallet.newMemory(cmd.body, cmd.kind, cmd.sensitive, cmd.category, allowed);
    case 'memory-sharing': return wallet.memorySharing(cmd.id, cmd.version, cmd.agent, cmd.choice, allowed);
    case 'sharing-defaults': return wallet.sharingDefaults(allowed);
    case 'dismiss-sharing-default': return wallet.dismissSharingDefault(cmd.agent, cmd.kind, allowed);
    case 'sharing-default': return wallet.sharingDefault(cmd.agent, cmd.kind, cmd.choice, allowed);
    case 'tidy-memories': return wallet.tidyMemories(allowed);
    case 'tidy-memory': return wallet.tidyMemory(cmd.keys, cmd.batch === true, cmd.choice, allowed, cmd.entry);
    case 'undo-tidy': return wallet.undoTidy(cmd.token, allowed, cmd.remember);
    case 'edit': return wallet.edit(cmd.id, cmd.version, cmd, allowed);
    case 'delete': return wallet.deleteEntry(cmd.id, cmd.version, allowed);
    case 'delete-many': return wallet.deleteEntries(cmd.items, allowed);
    case 'undo-delete': return wallet.undoDeletion(cmd.token, allowed);
    case 'import-sources': return wallet.importSources(allowed);
    case 'remove-working-pack': return wallet.removeWorkingPack(cmd.id, cmd.version, allowed);
    case 'delete-all': return wallet.deleteEverything(cmd.passphrase, fresh);
    case 'proposals': return page(await wallet.proposals(allowed), cmd.offset);
    case 'review-seen': return wallet.markReviewSeen(allowed);
    case 'keep-all': return wallet.keepAllProposals(allowed);
    case 'decide-proposal': return wallet.decideProposal(cmd.id, cmd.choice, cmd.edit, allowed, cmd.share);
    case 'guided-import-preview': return wallet.guidedImportPreview(cmd.facts, allowed, cmd.private, cmd.metadata);
    case 'practice-task': return wallet.practiceTask(cmd.tasks, cmd.site, allowed);
    case 'guided-import-save': return wallet.saveGuidedImport(cmd.provider, cmd.facts, cmd.selection, cmd.revision, allowed, cmd.private, cmd.metadata);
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
    case 'reconnect': return wallet.reconnect(cmd.id, allowed);
    case 'private-kinds': return wallet.privateKinds(allowed);
    case 'set-private-kind': return wallet.setPrivateKind(cmd.kind, cmd.enabled, allowed);
    case 'mark-private': return wallet.markPrivateKinds(cmd.kinds, allowed);
    case 'rules': return wallet.rules(allowed);
    case 'preview-rule': return wallet.previewRule(cmd.text, allowed);
    case 'save-rule': return wallet.saveRule(cmd.text, cmd.fingerprint, allowed);
    case 'remove-rule': return wallet.removeRule(cmd.id, allowed);
    case 'destination-alerts': return wallet.destinationAlerts(allowed);
    case 'clear-alerts': return wallet.clearDestinationAlerts(allowed);
    case 'receipts': {
      const receipts = (await wallet.activityReceipts(cmd.id, allowed)).filter(item =>
        (!cmd.agent || item.agent_id === cmd.agent) && (!cmd.kind || item.kinds.includes(cmd.kind)) &&
        (!cmd.memory || item.entries.some(entry => entry.id === cmd.memory)));
      return cmd.offset === undefined && !paginate ? receipts : page(receipts, cmd.offset);
    }
    case 'summary': return wallet.summary(allowed);
    case 'receipt-sources': {
      const receipts = await wallet.receipts(undefined, allowed);
      return [...new Map(receipts.map(item => [item.agent_id, item.agent])).entries()];
    }
    case 'receipt-memory-sources': return wallet.receiptMemorySources(allowed);
    case 'restore-reviewed-memory': return wallet.restoreReviewedMemory(cmd.id, allowed);
    case 'memory-changes': return page(await wallet.memoryChanges(allowed), cmd.offset);
    case 'verify-receipts': return wallet.verifyReceipts(allowed);
    default: if (desktopActions) return desktopActions(fresh); else throw new UserError('This action is unavailable.');
  }
}
