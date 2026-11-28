import { byteLength } from './primitives.js';
import { UserError } from './domain.js';
import { classifyMemory } from './memory-kinds.js';

export { classifyMemory };
import { maxMemoryBytes } from './memory.js';

export type MemoryApp = 'ChatGPT' | 'Claude' | 'Gemini';


const bullet = /^\s*(?:[-*+•‣▪]\s+|\d+[.)]\s+)(.+)$/u;
const heading = /^(?:#{1,6}\s+|(?:saved memories|memories|memory|manage memories|chatgpt memory|claude memory|gemini memory|what claude remembers about you)\s*:?\s*$)/i;

export function splitPastedMemory(input: string) {
  if (byteLength(input) > maxMemoryBytes) throw new UserError('Paste up to 128 KiB of memory at a time.');
  const entries: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) entries.push(current.join('\n'));
    current = [];
  };
  for (const line of input.split(/\r?\n/)) {
    const clean = line.trim();
    const item = bullet.exec(line);
    if (!clean || heading.test(clean)) {
      flush();
    } else if (item) {
      flush();
      current.push(item[1]!.trim());
    } else if (/^\s/.test(line) && current.length) {
      current.push(clean);
    } else {
      flush();
      current.push(clean);
    }
  }
  flush();
  if (!entries.length) throw new UserError('Paste at least one memory.');
  if (entries.length > 100 || entries.some(entry => entry.length > 8000)) {
    throw new UserError('Paste up to 100 entries with no more than 8,000 characters each.');
  }
  return entries.map(classifyMemory);
}

