import { check, decode, pack, shape, unpack } from './codec.js';
import { bytesHash, checkIdentity, hash, hybrid, openAt, requireRecipient, sealAt } from './crypto.js';
import { advanceHeader, base, member, scoped, validateInstall, verifyHeader, verifySnapshot } from './ops.js';
import type { AgeIdentity, AgeRecipient, Id, Install, JournalState, Roster, Scope, WrapperHeader, WrapperReference } from './types.js';

// The wrapper context is its header without the ciphertext digest.
const wrapperContext = (header: Omit<WrapperHeader, 'bodyHash'> & { bodyHash?: string }) => {
  const fields: Record<string, unknown> = { ...header };
  delete fields.bodyHash;
  return hash('wrapper-context', fields);
};

// Seals the new epoch identity and header context to exactly one active install's wrap key.
export async function makeWrapper(scope: Scope, epoch: number, install: Install, identity: AgeIdentity,
  epochRecipient: AgeRecipient) {
  requireRecipient(install.wrap);
  validateInstall(install);
  check(install.status === 'active', 'WRAPPER_TARGET');
  await checkIdentity(identity, epochRecipient);
  const fields = { ...base(scope, 'wrapper'), epoch, install: install.id, recipient: install.wrap };
  const body = await sealAt('wrapper', install.wrap, { context: wrapperContext(fields), identity });
  return pack({ ...fields, bodyHash: bytesHash('wrapper-body', body) }, body);
}

// The relay-checkable outer wrapper, authenticated by the signed transition's wrapper digest.
export function wrapperOuter(scope: Scope, epoch: number, roster: Roster, refs: readonly WrapperReference[], frame: Uint8Array) {
  const { header, body } = unpack(frame);
  check(header.type === 'wrapper', 'SHAPE');
  scoped(scope, header);
  check(header.epoch === epoch, 'EPOCH');
  const target = member(roster, header.install);
  check(target?.status === 'active', 'WRAPPER_TARGET');
  requireRecipient(header.recipient);
  check(header.recipient === target.wrap, 'RECIPIENT_MISMATCH');
  hybrid(body);
  const digest = bytesHash('wrapper-frame', frame);
  check(refs.some(ref => ref.install === header.install && ref.digest === digest) &&
    header.bodyHash === bytesHash('wrapper-body', body), 'DIGEST');
  return { header, body };
}

export async function openWrapper(scope: Scope, epoch: number, roster: Roster, refs: readonly WrapperReference[],
  install: Id, wrapIdentity: AgeIdentity, frame: Uint8Array) {
  const { header, body } = wrapperOuter(scope, epoch, roster, refs, frame);
  check(header.install === install, 'WRAPPER_TARGET');
  await checkIdentity(wrapIdentity, header.recipient);
  const clear = decode(await openAt('wrapper', wrapIdentity, body));
  shape('wrapperClear', clear, 'DECODED_SHAPE');
  check(clear.context === wrapperContext(header), 'DIGEST');
  await checkIdentity(clear.identity, roster.epochRecipient);
  return clear.identity;
}

// Verifies the transition, opens this install's wrapper, then verifies the rotation snapshot with the new identity.
// Persist the returned identity, pin, roster and projection in one local transaction.
export async function verifyTransition(state: JournalState, frame: Uint8Array, snapshot: Uint8Array, wrapper: Uint8Array,
  install: Id, wrapIdentity: AgeIdentity) {
  const { header } = unpack(frame);
  check(header.type === 'transition', 'SHAPE');
  await verifyHeader(state, header);
  const next = advanceHeader(state, header);
  const roster = next.roster;
  check(roster, 'GENESIS');
  const identity = await openWrapper(state.scope, header.epoch, roster, header.wrappers, install, wrapIdentity, wrapper);
  const verified = await verifySnapshot(state, snapshot, identity, header);
  return { ...verified, state: { ...next, ledger: verified.state.ledger, accepted: verified.state.accepted, complete: true }, identity };
}
