import { aboutFacts } from '../../wallet/src/about-line';
import type { ActivityReceipt } from '../../wallet/src/domain';

// Content can only be attributed to individual entries when the original boundaries are identifiable.
export function receiptFacts(receipt: ActivityReceipt): string[] | undefined {
  if (!receipt.content) return [];
  const count = receipt.entries.length;
  const facts = aboutFacts(receipt.content, count) ?? receipt.content.split('\n');
  return facts.length === count ? facts : undefined;
}
