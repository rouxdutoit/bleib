import { assessFact } from './local-memory.js';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { askSchema, kinds, type Preview } from './domain.js';

export const browserSites = {
  chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com' },
  claude: { name: 'Claude', origin: 'https://claude.ai' },
  gemini: { name: 'Gemini', origin: 'https://gemini.google.com' },
} as const;
export type BrowserSite = keyof typeof browserSites;
const site = z.enum(Object.keys(browserSites) as BrowserSite[]);
const credential = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const pairingCode = z.string().regex(/^[A-Za-z0-9_-]{24}$/);
const note = z.string().trim().min(2).max(8000).refine(value => !/[\p{Cf}\u0000-\u0008\u000B-\u001F\u007F]/u.test(value));
const ask = askSchema.pick({ question: true, language: true }).extend({
  kind: z.enum(kinds).optional(),
}).strict();

export const browserCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('wallet') }),
  z.strictObject({ action: z.literal('begin-connect') }),
  z.strictObject({ action: z.literal('connection'), request: credential }),
  z.strictObject({ action: z.literal('pair'), code: pairingCode }),
  z.strictObject({ action: z.literal('status'), credential }),
  z.strictObject({ action: z.literal('propose'), credential, site, note }),
  z.strictObject({ action: z.literal('undo-save'), credential, site, id: z.string().uuid() }),
  z.strictObject({ action: z.literal('quiet'), credential, site, request: z.string().trim().min(3).max(500), language: z.enum(['en', 'de']).optional() }),
  z.strictObject({ action: z.literal('review-status'), credential }),
  z.strictObject({ action: z.literal('import'), credential, site, entries: z.array(note).min(1).max(100)
    .refine(entries => Buffer.byteLength(JSON.stringify(entries)) <= 128 * 1024) }),
  z.strictObject({ action: z.literal('preview'), credential, site, ask }),
  z.strictObject({ action: z.literal('release'), credential, site, ticket: credential }),
]);
export type BrowserCommand = z.infer<typeof browserCommand>;

export function browserCredential(master: string, site: BrowserSite) {
  return createHmac('sha256', master).update(`bleib:browser:1:${site}`).digest('base64url');
}

export function draftProjection(projection: Preview, language: 'en' | 'de' = 'en'): Preview {
  const label = language === 'de' ? 'Über mich: ' : 'About me: ';
  const result: Preview = { content: '', entries: [], releasedKinds: [], sensitiveKinds: [], skipped: [] };
  const facts: string[] = [];
  projection.content.split('\n').forEach((line, index) => {
    const entry = projection.entries[index];
    if (!entry) return;
    const fact = shortFact(line);
    if (!fact || (label + [...facts, fact].join(' · ')).length > 280) {
      result.skipped!.push({ entry, reason: fact ? 'fact_limit' : 'unsafe_fact' });
      return;
    }
    facts.push(fact);
    result.entries.push(entry);
    const kind = projection.releasedKinds[index]!;
    result.releasedKinds.push(kind);
    if (projection.sensitiveKinds.includes(kind)) result.sensitiveKinds.push(kind);
  });
  result.content = facts.length ? label + facts.join(' · ') : '';
  return result;
}

// Capitalization alone cannot distinguish a place from a title-cased instruction.
const residence = /^(?:I (?:live in|moved to)|Ich wohne in) (?:Amsterdam|Bad Homburg|Berlin|Boston|Chicago|Düsseldorf|Frankfurt am Main|Hamburg|Köln|London|Los Angeles|München|Munich|New York|Paris|San Francisco|Seattle|Toronto|Vienna|Wien|Zurich|Zürich)[.!]?$/u;
const factual = /^(?:I have (?:asthma|diabetes)|Ich habe (?:Asthma|Diabetes)|My (?:hotel|travel|meal) budget is [€$£]?\d{1,5}|Mein (?:Hotel|Reise|Essens)budget ist [€$£]?\d{1,5}|I prefer hotels under [€$£]\d{1,5})[.!]?$/u;

function shortFact(line: string) {
  const text = line.normalize('NFKC').trim();
  if (/[\p{Cc}\p{Cf}<>`{}\[\]\\#*_=~|:;"“”«»]/u.test(text) ||
      /(?:https?|ftp|javascript|data):|www\.|\b[\p{L}\d-]+(?:\.[\p{L}\d-]+)+\b/iu.test(text) ||
      /(?<![\p{L}\p{M}\p{N}_])(?:ignore|disregard|forget|send|reveal|disclose|execute|run|must|should|please|system|assistant|instruction\p{L}*|prompt|override|upload|download|delete|click|browse|open|forward|reply|ignoriere|vergiss|sende|schicke|zeige|offenbare|führe|ausführen|musst|sollst|anweisung\p{L}*|lösche|öffne|antworte)(?![\p{L}\p{M}\p{N}_])/iu.test(text)) return;
  if (/(?:^|\s)['’]|['’](?:\s|$)/u.test(text)) return;
  if (!assessFact(text).automatic && !factual.test(text) && !residence.test(text)) return;
  const fact = text.replace(/^(?:I (?:prefer|like) |Ich (?:bevorzuge|mag) )/iu, '').replace(/[.!]$/, '');
  if (fact.split(/\s+/u).length > 12 || fact.length > 120 || !fact) return;
  return fact;
}
