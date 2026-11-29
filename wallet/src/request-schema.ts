import * as z from 'zod';
import { kinds } from './domain.js';

export const kindSchema = z.enum(kinds);
export const askSchema = z.object({
  purpose: z.string().trim().min(1).max(240).regex(/^[^\p{Cc}\p{Cf}]+$/u),
  kinds: z.array(kindSchema).min(1).max(kinds.length),
  question: z.string().trim().max(500).optional(),
  language: z.enum(['en', 'de']).optional(),
}).strict();
export const proposeSchema = z.object({
  content: z.string().trim().min(1).max(8000),
  kind: kindSchema,
  reason: z.string().trim().min(1).max(500),
}).strict();
export type Ask = z.infer<typeof askSchema>;
export type Proposed = z.infer<typeof proposeSchema>;
