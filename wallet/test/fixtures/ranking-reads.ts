import { vi } from 'vitest';
import type { Store } from '../../src/store.js';

// A ranking evaluation reuses the same fixture records across many questions.
// Authenticate each distinct ciphertext from disk on its first read in the evaluation.
export function reuseRankingReads(store: Store) {
  const readEntry = store.readEntry.bind(store);
  const reads = new Map<string, Promise<string>>();
  return vi.spyOn(store, 'readEntry').mockImplementation(entry => {
    const opened = reads.get(entry.file) ?? readEntry(entry);
    reads.set(entry.file, opened);
    return opened;
  });
}
