import { privateMemory } from '../memory-assistance.js';
import type { LocalReceiptKind, ReceiptChain, WorkingRulesInput } from './types.js';

// The v1 receipt rule lives in receipt-v1.ts, outside src/sync, so the CLI can verify v1 chains too.
export {
  applyReceiptRedaction, receiptHash, receiptRedactions, receiptTextDigest, receiptValue, verifyReceiptChain,
  verifyReceiptCommitment, verifyReceiptLink, verifyReceiptText, withoutReceiptText, type V1Receipt,
} from '../receipt-v1.js';

const privateKind = (kind: LocalReceiptKind, privateKinds: readonly LocalReceiptKind[]) =>
  privateMemory({ sensitive: false, ownerOnly: false, kind }, new Set(privateKinds));

export type ChainChoice = {
  workingRules?: WorkingRulesInput; includesPrivate?: boolean; kinds: readonly LocalReceiptKind[];
  sensitiveKinds?: readonly LocalReceiptKind[]; privateKinds?: readonly LocalReceiptKind[]; browserShareMode?: 'automatic' | 'tap';
};

// Local for working rules, then private for a Private entry, kind or tap, then everyday.
export function receiptChain(input: ChainChoice): ReceiptChain {
  if (input.workingRules !== undefined) return 'local';
  return input.includesPrivate || input.browserShareMode === 'tap' ||
    [...input.kinds, ...(input.sensitiveKinds ?? [])].some(kind => privateKind(kind, input.privateKinds ?? []))
    ? 'private' : 'everyday';
}
