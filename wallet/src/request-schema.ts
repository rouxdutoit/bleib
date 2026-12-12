import * as z from 'zod';
import { kinds } from './domain.js';

const freeText = z.string().trim().refine(value => !/\p{Cs}/u.test(value));

export const kindSchema = z.enum(kinds);
export const askSchema = z.object({
  purpose: freeText.min(1).max(240).regex(/^[^\p{Cc}\p{Cf}]+$/u),
  kinds: z.array(kindSchema).min(1).max(kinds.length),
  question: freeText.max(500).optional(),
  language: z.enum(['en', 'de']).optional(),
}).strict();
export const proposeSchema = z.object({
  content: freeText.min(1).max(8000),
  kind: kindSchema,
  reason: freeText.min(1).max(500),
}).strict();
export type Ask = z.infer<typeof askSchema>;
export type Proposed = z.infer<typeof proposeSchema>;
