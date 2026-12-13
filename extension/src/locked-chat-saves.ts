import { seal, unseal } from '../../wallet/src/age';
import { inspectDraft } from './draft-secrets';
import { candidateFact } from './detect';
import { sites, type Site } from './providers';
import { appendCapture, nextCapture, removeCapture } from './vault-db';

export type CaptureSource = { site: Site; recipient?: string; container?: string };
type Capture = CaptureSource & { note: string; scope: string };
type Destination = { id: string; recipient: string };

function valid(item: Capture) {
  return sites.includes(item.site) && typeof item.scope === 'string' &&
    (item.recipient === undefined || typeof item.recipient === 'string' && /^[A-Za-z0-9_-]{1,100}$/u.test(item.recipient)) &&
    (item.container === undefined || typeof item.container === 'string') &&
    typeof item.note === 'string' && candidateFact(item.note) === item.note && !inspectDraft(item.note).length;
}

// Copy only the sent fact and the account needed to repeat its policy checks. Never serialize a tab, URL, draft or ticket.
export async function sealCapture(root: Destination, { site, recipient, container }: CaptureSource, note: string, scope: string) {
  const item = { site, recipient, container, note, scope };
  if (!valid(item)) return;
  return seal(root.recipient, JSON.stringify({ type: 'bleib chat capture v1', id: root.id, ...item }));
}

export async function queueCapture(root: Destination, source: CaptureSource, note: string, scope: string) {
  const bytes = await sealCapture(root, source, note, scope);
  if (!bytes) return false;
  await appendCapture(root, bytes);
  return true;
}

export async function openCapture(id: string, identity: string, bytes: Uint8Array): Promise<Capture | undefined> {
  try {
    const item = JSON.parse(await unseal(identity, bytes));
    if (item.type === 'bleib chat capture v1' && item.id === id && valid(item)) return item;
  } catch { /* An unreadable record must never enter the wallet or block the next fact. */ }
}

// One fact per turn so a lock or access change can interrupt a backlog. A stopped worker may repeat a committed
// fact before removal. Both the wallet's capture and Review paths check for duplicates.
export async function replayCapture(id: string, identity: string, apply: (item: Capture) => Promise<boolean>) {
  const pending = await nextCapture();
  if (!pending) return false;
  const item = await openCapture(id, identity, pending.bytes);
  if (item && !await apply(item)) return false;
  await removeCapture(pending.key);
  return true;
}
