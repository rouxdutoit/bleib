// The wallet-side receipt projections that the wallet seams wire into Activity and receipt export. They live in
// receipt-v1.ts and receipt-export.ts, outside src/sync, so the CLI's receipt export can use them too.
export { exportV1ReceiptEvidence, projectLocalV1Receipts } from '../receipt-v1.js';
export { preSyncPurgeNotice, projectPreSyncReceipts } from '../receipt-export.js';
