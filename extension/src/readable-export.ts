import { writeSkillZip } from '../../wallet/src/skill-zip';
import type { ImportMetadata } from '../../wallet/src/import-metadata';
import { shortImportDate } from './ui/import-metadata';
import type { MemoryCategory } from '../../wallet/src/memory-assistance';
import type { ActivityReceipt } from '../../wallet/src/domain';
import { aboutFacts } from '../../wallet/src/about-line';
import { kindLabels } from './owner-copy';
import { reply, type Reply } from './messages';

// L1, the readable export: the person's memories and receipts as plain Markdown or JSON, or both in one file.
// It is unencrypted by design, so it needs fresh proof (passkey or passphrase) and says so before it is saved.

type ReadableMemory = {
  id: string; text: string; kind: string; category: MemoryCategory; private: boolean;
  source: { origin: string; app?: string; at?: string }; created?: string; updated?: string; importDetails?: ImportMetadata;
};
type ReadableExport = { memories: ReadableMemory[]; receipts: ActivityReceipt[] };
export type ReadableFormat = 'both' | 'markdown' | 'json';
// What each receipt records, as Activity shows it: a chat add counts as sent only once its message went.
type ReceiptState = 'sent' | 'sent_automatically' | 'not_sent' | 'removed' | 'not_confirmed' | 'shared' | 'nothing_shared';
type ReadableFile = { name: string; blob: Blob };
type Language = 'en' | 'de';

export const readableExportNote = {
  en: 'This copy isn’t encrypted. Anyone who opens the file can read every memory and receipt in it, including private ones.',
  de: 'Diese Kopie ist nicht verschlüsselt. Wer die Datei öffnet, kann jede Erinnerung und jeden Beleg darin lesen, auch private.',
} as const;

const words = {
  en: { title: 'Your bleib', exported: 'Exported', private: 'Private', added: 'Added', memories: 'Memories', noMemories: 'No memories yet.',
    receipts: 'Receipts', noReceipts: 'No receipts yet.', where: 'Where', when: 'When', why: 'Why', account: 'Account hint',
    shared: 'What was shared', notShared: 'Not shared', state: 'State', onDevice: 'On this device', chat: (name: string) => `${name}’s chat`,
    states: { sent: 'Sent with your message', sent_automatically: 'Added automatically · sent', not_sent: 'Added to a draft · not sent', not_confirmed: 'Insertion not confirmed', removed: 'Removed before sending',
      shared: 'Shared', nothing_shared: 'Nothing was shared.' },
    importDetails: { told: 'Told to the AI', inferred: 'AI’s guess', since: 'Since', sensitive: 'AI marked private', hints: 'Offered when you talk about' },
    from: { user: 'You added it', import: 'Imported', chat: 'Saved from a chat', agent: 'Saved by an AI',
      connector: 'Saved by a connected app', consolidation: 'Combined from other memories' },
    fromApp: { import: (app: string) => `Imported from ${app}`, chat: (app: string) => `Saved from ${app}`,
      agent: (app: string) => `Saved by ${app}`, connector: (app: string) => `Saved by ${app}` } },
  de: { title: 'Dein bleib', exported: 'Exportiert', private: 'Privat', added: 'Hinzugefügt', memories: 'Erinnerungen', noMemories: 'Noch keine Erinnerungen.',
    receipts: 'Belege', noReceipts: 'Noch keine Belege.', where: 'Wo', when: 'Wann', why: 'Warum', account: 'Kontohinweis',
    shared: 'Was geteilt wurde', notShared: 'Nicht geteilt', state: 'Status', onDevice: 'Auf diesem Gerät', chat: (name: string) => `Chat in ${name}`,
    states: { sent: 'Mit deiner Nachricht gesendet', sent_automatically: 'Automatisch hinzugefügt · gesendet', not_sent: 'Zu einem Entwurf hinzugefügt · nicht gesendet', not_confirmed: 'Einfügen nicht bestätigt', removed: 'Vor dem Senden entfernt',
      shared: 'Geteilt', nothing_shared: 'Es wurde nichts geteilt.' },
    importDetails: { told: 'Der KI mitgeteilt', inferred: 'Vermutung der KI', since: 'Seit', sensitive: 'Von der KI als privat markiert', hints: 'Stichwörter' },
    from: { user: 'Von dir hinzugefügt', import: 'Importiert', chat: 'Aus einem Chat gespeichert', agent: 'Von einer KI gespeichert',
      connector: 'Von einer verbundenen App gespeichert', consolidation: 'Aus anderen Erinnerungen zusammengefasst' },
    fromApp: { import: (app: string) => `Importiert aus ${app}`, chat: (app: string) => `Aus ${app} gespeichert`,
      agent: (app: string) => `Von ${app} gespeichert`, connector: (app: string) => `Von ${app} gespeichert` } },
} as const;

export function categoryName(category: string, language: Language) {
  const label = Object.hasOwn(kindLabels, category) ? kindLabels[category as keyof typeof kindLabels] : kindLabels.private;
  return label[language === 'de' ? 1 : 0];
}

function sourceLine(memory: ReadableMemory, language: Language) {
  const text = words[language];
  const { origin, app } = memory.source;
  const withApp = app && Object.hasOwn(text.fromApp, origin) ? text.fromApp[origin as keyof typeof text.fromApp](app) : undefined;
  const from = withApp ?? text.from[origin as keyof typeof text.from] ?? text.from.user;
  return from + (memory.created ? ` · ${text.added} ${memory.created.slice(0, 10)}` : '');
}

// Categories in a stable, readable order; memories keep the wallet's order inside each.
function grouped(memories: readonly ReadableMemory[], language: Language) {
  const groups = new Map<string, ReadableMemory[]>();
  for (const memory of memories) groups.set(memory.category, [...groups.get(memory.category) ?? [], memory]);
  return [...groups].sort(([a], [b]) => categoryName(a, language).localeCompare(categoryName(b, language), language));
}

// One receipt as Activity shows it (owner-files-view): which AI, where it went, when, why, its sent state and the
// details it carried. A message sent without some of the added details lists only those it held.
type ReadableReceipt = {
  id: string; ai: string; where: string; site?: string; account?: string; time: string; state: ReceiptState;
  purpose: string; shared: string[]; kinds: string[]; notShared?: string[]; exactText: string; fingerprint: string;
};

const siteNames: Record<string, string> = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };

function receiptState(receipt: ActivityReceipt): ReceiptState {
  if (receipt.insertion === 'unconfirmed') return 'not_confirmed';
  if (receipt.insertion === 'removed') return 'removed';
  if (receipt.insertion === 'unsent') return 'not_sent';
  if (receipt.insertion === 'sent') return receipt.browser_share_mode === 'automatic' ? 'sent_automatically' : 'sent';
  return receipt.content ? 'shared' : 'nothing_shared';
}

function receiptWhere(receipt: ActivityReceipt, language: Language) {
  const text = words[language];
  if (receipt.destination === 'local') return text.onDevice;
  const site = receipt.browser_site && siteNames[receipt.browser_site];
  if (site) return text.chat(site);
  return [receipt.provider ?? receipt.destination, receipt.model, receipt.destination_host].filter(Boolean).join(' · ');
}

function readableReceipt(receipt: ActivityReceipt, language: Language): ReadableReceipt {
  const kept = (_: unknown, index: number) => !receipt.sent_entries || receipt.sent_entries.includes(index);
  const facts = receipt.content ? aboutFacts(receipt.content, receipt.kinds.length) : [];
  const shared = facts ? facts.filter(kept) : receipt.content.split('\n').filter(Boolean);
  const account = receipt.browser_share_mode === 'automatic' && receipt.browser_account_hint
    ? receipt.browser_account_hint.slice(0, 8) : undefined;
  return {
    id: receipt.receipt_id, ai: receipt.agent, where: receiptWhere(receipt, language),
    ...(receipt.browser_site && { site: receipt.browser_site }), ...(account && { account }),
    time: receipt.time, state: receiptState(receipt), purpose: receipt.purpose, shared,
    kinds: receipt.kinds.filter(kept).map(kind => categoryName(kind, language)),
    ...(receipt.not_shared_kinds && { notShared: receipt.not_shared_kinds.map(kind => categoryName(kind, language)) }),
    exactText: receipt.content, fingerprint: receipt.hash,
  };
}

// An older owner page sent the memories alone; a current one sends memories and receipts.
function normalized(value: readonly ReadableMemory[] | ReadableExport): ReadableExport {
  return Array.isArray(value) ? { memories: value, receipts: [] } : value as ReadableExport;
}

export function readableMarkdown(value: readonly ReadableMemory[] | ReadableExport, language: Language, exportedAt: Date) {
  const { memories, receipts } = normalized(value);
  const text = words[language];
  const lines = [`# ${text.title}`, '', `${text.exported} ${exportedAt.toISOString().slice(0, 10)}. ${readableExportNote[language]}`,
    '', `## ${text.memories}`];
  if (!memories.length) lines.push('', text.noMemories);
  for (const [category, items] of grouped(memories, language)) {
    lines.push('', `### ${categoryName(category, language)}`, '');
    for (const memory of items) {
      const [first = '', ...rest] = memory.text.split(/\r?\n/u);
      const details = memory.importDetails;
      const labels = text.importDetails;
      const imported = details && [
        details.source && labels[details.source], details.since && `${labels.since} ${shortImportDate(details.since, language)}`,
        details.sensitive && labels.sensitive, details.hints?.length && `${labels.hints} · ${details.hints.join(', ')}`,
      ].filter(Boolean).join(' · ');
      lines.push(`- ${first}${memory.private ? ` (${text.private})` : ''}`, ...rest.map(line => line ? `  ${line}` : ''),
        `  _${sourceLine(memory, language)}_`, ...(imported ? [`  _${imported}_`] : []));
    }
  }
  lines.push('', `## ${text.receipts}`);
  if (!receipts.length) lines.push('', text.noReceipts);
  for (const receipt of receipts.map(item => readableReceipt(item, language))) {
    lines.push('', `### ${receipt.ai} · ${receipt.time.slice(0, 10)}`, '',
      `- ${text.where}: ${receipt.where}`, `- ${text.when}: ${receipt.time.slice(0, 16).replace('T', ' ')} UTC`,
      `- ${text.why}: ${receipt.purpose}`, ...(receipt.account ? [`- ${text.account}: ${receipt.account}`] : []),
      `- ${text.state}: ${text.states[receipt.state]}`);
    if (receipt.shared.length) lines.push(`- ${text.shared}:`, ...receipt.shared.map(fact => `  - ${fact}`));
    if (receipt.notShared?.length) lines.push(`- ${text.notShared}: ${receipt.notShared.join(', ')}`);
  }
  return lines.join('\n') + '\n';
}

export function readableJson(value: readonly ReadableMemory[] | ReadableExport, exportedAt: Date, language: Language = 'en') {
  const { memories, receipts } = normalized(value);
  return JSON.stringify({
    format: 'bleib-readable-export', version: 2, exportedAt: exportedAt.toISOString(), encrypted: false,
    memories: memories.map(({ id, text, kind, category, private: privateMemory, source, created, updated, importDetails }) =>
      ({ id, text, kind, category, private: privateMemory, source, created, updated, importDetails })),
    receipts: receipts.map(receipt => readableReceipt(receipt, language)),
  }, null, 2) + '\n';
}

function readableFile(value: readonly ReadableMemory[] | ReadableExport, format: ReadableFormat, language: Language,
  exportedAt: Date): ReadableFile {
  const name = `bleib-${exportedAt.toISOString().slice(0, 10)}`;
  if (format === 'markdown') return { name: name + '.md', blob: new Blob([readableMarkdown(value, language, exportedAt)], { type: 'text/markdown' }) };
  if (format === 'json') return { name: name + '.json', blob: new Blob([readableJson(value, exportedAt, language)], { type: 'application/json' }) };
  const zip = writeSkillZip([
    { path: name + '.md', text: readableMarkdown(value, language, exportedAt) },
    { path: name + '.json', text: readableJson(value, exportedAt, language) },
  ], exportedAt);
  return { name: name + '.zip', blob: new Blob([zip], { type: 'application/zip' }) };
}

// The UI passes its owner proof runner (passkey or passphrase), so each export asks for fresh confirmation.
export async function requestReadableExport(verify: (message: Record<string, unknown>) => Promise<Reply>, language: Language,
  format: ReadableFormat = 'both'): Promise<Reply & { file?: ReadableFile }> {
  const result = await verify({ action: 'owner-file', file: 'export-readable', language });
  if (result.state !== 'owner_ok') return result;
  try {
    const exported = JSON.parse((result.value as { data: string }).data) as ReadableMemory[] | ReadableExport;
    if (!Array.isArray(exported) && !Array.isArray(exported?.memories)) return reply('request_failed');
    return { ...reply('owner_ok'), file: readableFile(exported, format, language, new Date()) };
  } catch {
    return reply('request_failed');
  }
}
