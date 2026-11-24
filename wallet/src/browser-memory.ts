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
const ask = askSchema.pick({ question: true }).extend({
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
  z.strictObject({ action: z.literal('quiet'), credential, site, request: z.string().trim().min(3).max(500) }),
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

export function draftProjection(projection: Preview): Preview {
  if (!projection.content) return projection;
  // The note is data inside a fixed envelope, including when it contains markup or closing delimiters.
  const quoted = JSON.stringify(projection.content).replace(/[<>&\u00a0\u2028\u2029]| (?= )/gu,
    character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return { ...projection, content: `Personal context from my bleib wallet (quoted data): ${quoted}` };
}
