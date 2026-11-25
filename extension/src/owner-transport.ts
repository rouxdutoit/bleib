import type { OwnerCommand } from '../../wallet/src/owner-core';
import { send } from './messages';
import { sendWithProof } from './vault-proof-port';

export const desktop = false;
export function ownerMessage(message: Record<string, unknown>) {
  const command = message.command as { passphrase?: unknown } | undefined;
  return !FIREFOX && (typeof message.passphrase === 'string' || typeof message.newPassphrase === 'string' || typeof command?.passphrase === 'string')
    ? sendWithProof(message) : send(message);
}
if (FIXTURE_ORIGIN) Object.assign(globalThis, { bleibFixtureOwner: ownerMessage });
export const ownerCall = (command: OwnerCommand) => ownerMessage({ action: 'owner', command });
export function endSession() {}
export type { OwnerCommand };
