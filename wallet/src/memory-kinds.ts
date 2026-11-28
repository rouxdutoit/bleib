import type { Kind } from './domain.js';

// A pasted or typed memory's kind from its words, with no parser dependencies so the owner window can use it too.
const categories: [Kind, RegExp][] = [
  ['credentials', /\b(password|passphrase|api key|access token|recovery code)\b/i],
  ['health', /\b(health|doctor|medication|diagnos\w*|dentist|allerg\w*|therapy)\b/i],
  ['finances', /\b(financ\w*|mortgage|salary|bank|income|tax|debt)\b/i],
  ['relationships', /\b(partner|spouse|family|siblings?|children|parents?)\b/i],
  ['contact', /\b(email|phone number|postal address)\b/i],
  ['identity', /\b(my name|birthday|pronouns)\b/i],
  ['work', /\b(work|project|office|team|employer|job)\b/i],
  ['education', /\b(study|degree|university|school|learning|course)\b/i],
  ['location', /\b(lives? in|based in|hometown|moved to)\b/i],
  ['schedule', /\b(appointment|meeting|schedule|every morning|every week)\b/i],
  ['activities', /\b(hobb\w*|cycling|hiking|gardening|playing|running)\b/i],
  ['preferences', /\b(prefer\w*|favou?rite|likes?|dislikes?|enjoys?)\b/i],
];

// Every kind whose words appear, most specific first in the list above.
export const kindMatches = (content: string) => categories.filter(([, pattern]) => pattern.test(content)).map(([kind]) => kind);

export function classifyMemory(content: string) {
  const matching = categories.filter(([, pattern]) => pattern.test(content));
  const kind = matching.length === 1 ? matching[0]![0] : 'private';
  return { content, kind };
}
