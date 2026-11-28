import type { OwnerCommand } from '../../wallet/src/owner-core';
import { send } from './messages';
import { sendWithProof } from './vault-proof-port';

export const desktop = false;
// Each bleib window names itself on its requests, so it can tell its own vault writes from saves made elsewhere.
export const ownClient = crypto.randomUUID();
export function ownerMessage(message: Record<string, unknown>) {
  const command = message.command as { passphrase?: unknown } | undefined;
  const named = { ...message, client: ownClient };
  return !FIREFOX && (typeof message.passphrase === 'string' || typeof message.newPassphrase === 'string' || typeof command?.passphrase === 'string')
    ? sendWithProof(named) : send(named);
}
if (FIXTURE_ORIGIN) Object.assign(globalThis, { bleibFixtureOwner: ownerMessage });
export const ownerCall = (command: OwnerCommand) => ownerMessage({ action: 'owner', command });
export function endSession() {}
export type { OwnerCommand };
