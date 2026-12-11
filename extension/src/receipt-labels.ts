import type { ActivityReceipt } from '../../wallet/src/domain';
import { aboutFacts } from '../../wallet/src/about-line';
import { shortLabel } from './short-label';

// The receipt records the privacy at disclosure time; today's category or memory settings can have changed since.
export function sharedLabels(language: 'en' | 'de', entry: ActivityReceipt) {
  if (!entry.content) return [];
  const facts = aboutFacts(entry.content, entry.kinds.length) ?? entry.content.split('\n');
  return entry.kinds.flatMap((kind, index) => {
    if (entry.sent_entries && !entry.sent_entries.includes(index)) return [];
    const label = shortLabel(facts.length === entry.kinds.length ? facts[index]! : '', kind, language);
    return [{ ...label, symbol: kind === 'private' || entry.sensitive_kinds?.includes(kind) ? 'lock' as const : label.symbol }];
  });
}
