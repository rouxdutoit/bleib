import type { OwnerCommand } from '../../wallet/src/owner-core';
import { send, type Reply } from './messages';

interface NativeWindow extends Window {
  webkit?: { messageHandlers?: { bleibOwner?: { postMessage: (packet: string) => void } } };
  bleibOwnerReply?: (encoded: string) => void;
}
const bridge = window as NativeWindow;
const native = location.protocol === 'file:' ? bridge.webkit?.messageHandlers?.bleibOwner : undefined;
export const desktop = Boolean(native);
export const ownClient = crypto.randomUUID();
let session: string | undefined;
let request = 0;
const waiting = new Map<number, (value: Reply) => void>();

if (native) bridge.bleibOwnerReply = encoded => {
  const reply = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded), char => char.charCodeAt(0)))) as Reply & { id: number };
  waiting.get(reply.id)?.(reply);
};

export async function ownerMessage(message: Record<string, unknown>) {
  if (native) return new Promise<Reply>(resolve => {
    const id = ++request;
    const timeout = setTimeout(() => { waiting.delete(id); resolve({ state: 'unavailable' }); }, 5 * 60_000);
    waiting.set(id, result => { clearTimeout(timeout); waiting.delete(id); resolve(result); });
    native.postMessage(JSON.stringify({ id, data: message }));
  });
  const authenticated = message.action === 'owner' || message.action === 'owner-file';
  return send({ ...message, client: ownClient, ...(authenticated && session ? { session } : {}) });
}

export async function ownerCall(command: OwnerCommand) {
  const reply = await ownerMessage({ action: 'owner', command });
  if (command.action === 'unlock' && reply.state === 'owner_ok') keepSession(reply);
  if (command.action === 'lock' && reply.state === 'owner_ok') endSession();
  return reply;
}

export function endSession() { session = undefined; }

export function keepSession(reply: Reply) {
  const value = reply.value as { session?: string } | undefined;
  if (typeof value?.session === 'string') session = value.session;
}

export type { OwnerCommand };
