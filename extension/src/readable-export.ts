import type { MemoryCategory } from '../../wallet/src/memory-assistance';
import { kindLabels } from './owner-copy';
import { reply, type Reply } from './messages';

// L1, the readable export: the person's memories as plain Markdown and JSON they can open anywhere.
// It is unencrypted by design, so it needs fresh proof (passkey or passphrase) and says so before it is saved.

export type ReadableMemory = {
  id: string; text: string; kind: string; category: MemoryCategory; private: boolean;
  source: { origin: string; app?: string; at?: string }; created?: string; updated?: string;
};
export type ReadableFormat = 'markdown' | 'json';
export type ReadableFile = { name: string; type: string; blob: Blob };
type Language = 'en' | 'de';

export const readableExportNote = {
  en: 'This copy isn’t encrypted. Anyone who opens the file can read every memory in it, including private ones.',
  de: 'Diese Kopie ist nicht verschlüsselt. Wer die Datei öffnet, kann jede Erinnerung darin lesen, auch private.',
} as const;

const words = {
  en: { title: 'Your bleib', exported: 'Exported', private: 'Private', added: 'Added',
    from: { user: 'You added it', import: 'Imported', chat: 'Saved from a chat', agent: 'Saved by an AI',
      connector: 'Saved by a connected app', consolidation: 'Combined from other memories' },
    fromApp: { import: (app: string) => `Imported from ${app}`, chat: (app: string) => `Saved from ${app}`,
      agent: (app: string) => `Saved by ${app}`, connector: (app: string) => `Saved by ${app}` } },
  de: { title: 'Dein bleib', exported: 'Exportiert', private: 'Privat', added: 'Hinzugefügt',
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

export function readableMarkdown(memories: readonly ReadableMemory[], language: Language, exportedAt: Date) {
  const text = words[language];
  const lines = [`# ${text.title}`, '', `${text.exported} ${exportedAt.toISOString().slice(0, 10)}. ${readableExportNote[language]}`];
  for (const [category, items] of grouped(memories, language)) {
    lines.push('', `## ${categoryName(category, language)}`, '');
    for (const memory of items) {
      const [first = '', ...rest] = memory.text.split(/\r?\n/u);
      lines.push(`- ${first}${memory.private ? ` (${text.private})` : ''}`, ...rest.map(line => line ? `  ${line}` : ''),
        `  _${sourceLine(memory, language)}_`);
    }
  }
  return lines.join('\n') + '\n';
}

export function readableJson(memories: readonly ReadableMemory[], exportedAt: Date) {
  return JSON.stringify({
    format: 'bleib-readable-export', version: 1, exportedAt: exportedAt.toISOString(), encrypted: false,
    memories: memories.map(({ id, text, kind, category, private: privateMemory, source, created, updated }) =>
      ({ id, text, kind, category, private: privateMemory, source, created, updated })),
  }, null, 2) + '\n';
}

export function readableFiles(memories: readonly ReadableMemory[], formats: readonly ReadableFormat[], language: Language,
  exportedAt = new Date()): ReadableFile[] {
  const day = exportedAt.toISOString().slice(0, 10);
  return formats.map(format => format === 'markdown'
    ? { name: `bleib-${day}.md`, type: 'text/markdown', blob: new Blob([readableMarkdown(memories, language, exportedAt)], { type: 'text/markdown' }) }
    : { name: `bleib-${day}.json`, type: 'application/json', blob: new Blob([readableJson(memories, exportedAt)], { type: 'application/json' }) });
}

// The UI passes its owner proof runner (passkey or passphrase), so each export asks for fresh confirmation.
export async function requestReadableExport(verify: (message: Record<string, unknown>) => Promise<Reply>, language: Language,
  formats: readonly ReadableFormat[] = ['markdown', 'json']): Promise<Reply & { files?: ReadableFile[] }> {
  const result = await verify({ action: 'owner-file', file: 'export-readable', language });
  if (result.state !== 'owner_ok') return result;
  try {
    const memories = JSON.parse((result.value as { data: string }).data) as ReadableMemory[];
    return { ...reply('owner_ok'), files: readableFiles(memories, formats, language) };
  } catch {
    return reply('request_failed');
  }
}
