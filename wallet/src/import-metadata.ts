import { hintKey, hintStopWord } from './lexical-relevance.js';
import type { Kind } from './domain.js';

export const importV2ItemsLimit = 200;
export const importHintLimit = 8;
export const importSensitiveKinds = {
  health: 'health', finance: 'finances', 'identity-document': 'credentials', 'sexual-life': 'private',
  religion: 'private', politics: 'private', ethnicity: 'private', union: 'private', biometric: 'private',
  genetic: 'health', criminal: 'private', children: 'relationships', 'precise-location': 'location',
} as const satisfies Record<string, Kind>;

export type ImportMetadata = {
  hints?: string[];
  source?: 'told' | 'inferred';
  since?: string;
  sensitive?: keyof typeof importSensitiveKinds;
};

const invalidHintCharacter = /[^\p{L}\p{Nd} '’-]/u;

function cleanHint(input: unknown) {
  if (typeof input !== 'string' || input.length < 2 || input.length > 32 || invalidHintCharacter.test(input)) return;
  const text = input.normalize('NFC').toLowerCase().replace(/’/gu, "'")
    .split(/ +/u).map(part => part.split('-').filter(word => word && !hintStopWord(word)).join('-'))
    .filter(Boolean).join(' ');
  return text.length >= 2 && text.length <= 32 && !invalidHintCharacter.test(text) && hintKey(text) ? text : undefined;
}

function uniqueHints(hints: readonly string[]) {
  const unique = new Map<string, string>();
  for (const hint of hints) {
    const key = hintKey(hint);
    if (!unique.has(key)) unique.set(key, hint);
  }
  return [...unique.values()].slice(0, importHintLimit);
}

// A partial date describes an interval in UTC. Compare the full interval when deciding what's newer.
export function importDateRange(value: unknown): [start: number, end: number] | undefined {
  if (typeof value !== 'string' || !/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/u.test(value) || value.startsWith('0000')) return;
  const iso = value.length === 4 ? value + '-01-01' : value.length === 7 ? value + '-01' : value;
  const start = Date.parse(iso);
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== iso) return;
  const end = new Date(start);
  if (value.length === 4) end.setUTCFullYear(end.getUTCFullYear() + 1);
  else if (value.length === 7) end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + 1);
  return [start, end.getTime() - 1];
}

export function importMetadata(value: unknown, now = Date.now()): ImportMetadata | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { hints, source, since, sensitive } = value as Record<string, unknown>;
  const result: ImportMetadata = {};
  if (Array.isArray(hints) && hints.length <= importHintLimit) {
    const clean = uniqueHints(hints.map(cleanHint).filter((hint): hint is string => hint !== undefined));
    if (clean.length) result.hints = clean;
  }
  if (source === 'told' || source === 'inferred') result.source = source;
  const date = importDateRange(since);
  if (date && date[0] <= now) result.since = since as string;
  if (typeof sensitive === 'string' && Object.hasOwn(importSensitiveKinds, sensitive)) result.sensitive = sensitive as ImportMetadata['sensitive'];
  return Object.keys(result).length ? result : undefined;
}

// Equivalent wordings should keep a second privacy opinion and continue to flag a guess.
export function mergeImportMetadata(first: ImportMetadata | undefined, second: ImportMetadata | undefined): ImportMetadata | undefined {
  if (!first || !second) return first ?? second;
  const hints = uniqueHints([...first.hints ?? [], ...second.hints ?? []]);
  const since = first.since && second.since ? [first.since, second.since].sort()[0] : first.since ?? second.since;
  const source = first.source === 'inferred' || second.source === 'inferred' ? 'inferred' : first.source ?? second.source;
  const sensitive = first.sensitive ?? second.sensitive;
  return { ...(hints.length && { hints }), ...(since && { since }), ...(source && { source }), ...(sensitive && { sensitive }) };
}
