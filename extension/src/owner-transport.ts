import type { OwnerCommand } from '../../wallet/src/owner-core';
import { send } from './messages';

export const desktop = false;
export const ownerMessage = send;
export const ownerCall = (command: OwnerCommand) => ownerMessage({ action: 'owner', command });
export function endSession() {}
export type { OwnerCommand };
