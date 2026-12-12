import { check, decode, limits, pack, protocol, shape, suite, SyncError, unpack } from './codec.js';
import {
  attach, authenticate, bytesHash, checkIdentity, checkMac, deriveMac, hash, hybrid, mac, openAt, requireRecipient, same,
  sealAt, sign, verifySignature, without,
} from './crypto.js';
import { ledgerFrom, reduce, validateLedger, validateSyncBatch } from './reducer.js';
import type {
  AgeIdentity, AgeRecipient, Base64url, CommitHeader, Counter, Delete, GenesisHeader, Hex, Id, Install, JournalHeader,
  JournalState, LedgerItem, Operation, Pin, Projection, Roster, RosterHeader, Scope, TransitionHeader,
} from './types.js';

export type AppendFields = Omit<GenesisHeader, 'sig' | 'bodyHash'> | Omit<CommitHeader, 'sig' | 'bodyHash'>;
export type RosterAddFields = Omit<RosterHeader, 'sig' | 'change'> & {
  change: { action: 'add'; target: Install; grant: Hex };
};
type Scoped = { account?: unknown; vault?: unknown };

export const base = <T extends string>(scope: Scope, type: T) =>
  ({ v: protocol, suite, type, account: scope.account, vault: scope.vault });
export const pinOf = (header: JournalHeader): Pin => ({ epoch: header.epoch, seq: header.seq, head: hash('journal-head', header) });
export function scoped(expected: Scope, actual: Scoped) {
  check(actual.account === expected.account, 'ACCOUNT');
  check(actual.vault === expected.vault, 'VAULT');
}
const contextOf = (purpose: string, header: { sig?: Base64url; bodyHash?: Hex }) => {
  const fields: Record<string, unknown> = { ...header };
  delete fields.sig;
  delete fields.bodyHash;
  return hash(purpose, fields);
};

// The receiver countersigns the proposed roster addition without the approver's signature or its own.
export function membershipFields(header: RosterAddFields | RosterHeader) {
  const fields: Record<string, unknown> = { ...header };
  delete fields.sig;
  const change: Record<string, unknown> = { ...header.change };
  delete change.receiverAck;
  return { ...fields, change };
}
export const signMembership = (key: CryptoKey, header: RosterAddFields) => sign('link-membership-proof', key, membershipFields(header));
export const rosterHash = (roster: Roster) => hash('roster-state', roster);
export const ordered = (installs: Install[]) => [...installs].sort((a, b) => a.id < b.id ? -1 : Number(a.id > b.id));
export const member = (roster: Roster | null | undefined, id: Id | undefined) => roster?.installs.find(install => install.id === id);

export function active(roster: Roster | null | undefined, id: Id | undefined) {
  const install = member(roster, id);
  check(install, 'MEMBER');
  check(install.status === 'active', 'REVOKED');
  return install;
}

export function validateInstall(install: unknown): asserts install is Install {
  shape('install', install);
  requireRecipient(install.wrap);
}

// A journal needs a verified genesis before anything but genesis can apply.
export function established(state: JournalState) {
  const { pin, roster } = state;
  check(pin && roster, 'GENESIS');
  return { pin, roster };
}

function initial(header: Pick<GenesisHeader, 'initial' | 'author'>, trusted: Base64url) {
  const roster = header.initial;
  const first = roster.installs[0];
  check(roster.installs.length === 1 && first && first.id === header.author && first.sign === trusted &&
    first.status === 'active', 'GENESIS');
  validateInstall(first);
  requireRecipient(roster.epochRecipient);
  return roster;
}

export function start(scope: Scope, genesisKey: Base64url): JournalState {
  return { scope, genesisKey, pin: null, roster: null, frozen: false, seen: [], seenSign: [], seenWrap: [],
    seenRecovery: [], seenRecipient: [], ledger: [], accepted: [], counters: [], complete: true };
}

const purgeGrace = 24 * 60 * 60 * 1000;

// The deleter purges once its Undo window ends; another active install waits a further 24 hours.
function validatePurgePlan(prior: JournalState, ops: readonly Operation[], author: Id, now: number) {
  const known = new Set(prior.ledger.map(({ op }) => op.id));
  const purges = ops.flatMap(op => op.type === 'purge' && !known.has(op.id) ? [op] : []);
  if (!purges.length) return;
  active(prior.roster, author);
  const observed: Pick<LedgerItem, 'op' | 'author'>[] = [...prior.ledger, ...ops.map(op => ({ op, author }))];
  const deletes = new Map<Id, { op: Delete; author: Id }>();
  const restored = new Set<Id>();
  for (const item of observed) {
    if (item.op.type === 'delete') deletes.set(item.op.tombstone, { op: item.op, author: item.author });
    if (item.op.type === 'restore') for (const id of item.op.tombstones) restored.add(id);
  }
  for (const purge of purges) {
    for (const tombstone of purge.tombstones) {
      const deletion = deletes.get(tombstone);
      check(deletion && !restored.has(tombstone), 'CAUSAL');
      const elapsed = now - deletion.op.undoUntil;
      check(Number.isSafeInteger(now) && (deletion.author === author ? elapsed >= 0 : elapsed > purgeGrace), 'PURGE_EARLY');
    }
  }
}

// Plans a genesis or ordinary append against the verified predecessor, applying the same policy gate as receivers.
export async function planAppend(fields: AppendFields, ops: Operation[], identity: AgeIdentity, key: CryptoKey,
  prior: JournalState, now = Date.now()) {
  check(ops.length > 0 && ops.length <= limits.operations, 'OPS_LIMIT');
  check(prior.complete, 'CHECKPOINT');
  scoped(prior.scope, fields);
  check(fields.parent === (prior.pin?.head ?? null) && fields.seq === (prior.pin?.seq ?? 0) + 1 &&
    fields.epoch === (prior.pin?.epoch ?? 1), 'STALE_HEAD', prior.pin);
  // The header gates receivers apply in verifyHeader and advanceHeader, so a refused plan is never sealed or signed.
  if (fields.type === 'genesis') {
    check(prior.pin === null && fields.op === 1, 'GENESIS');
    initial(fields, prior.genesisKey);
  } else {
    active(established(prior).roster, fields.author);
    check(!prior.frozen, 'FROZEN');
  }
  const ledger = ledgerFrom(prior.ledger, ops, fields.author);
  validateSyncBatch(prior.ledger, ops, ledger, fields.author);
  validatePurgePlan(prior, ops, fields.author, now);
  // The counter gate runs after the batch policy, unlike advanceHeader on receivers, so a local refusal such as
  // PRIVATE_SYNC_OFF is reported first. The replay of reducer/private-receipt-writer-refused and
  // reducer/private-loosen-refused plans with op 2 and expects the policy code. Both orders refuse before sealing.
  const counter = prior.counters.find(item => item.install === fields.author);
  check(fields.op === (counter?.op ?? 0) + 1, 'COUNTER');
  const content = { context: hash('payload-context', fields), ops };
  const secret = await deriveMac(identity, fields.vault, fields.epoch);
  // Seal to the authenticated epoch recipient, which the identity must derive.
  const recipient = fields.type === 'genesis' ? fields.initial.epochRecipient : established(prior).roster.epochRecipient;
  await checkIdentity(identity, recipient);
  const body = await sealAt('payload', recipient, { ...content, mac: mac('payload-mac', secret, content) });
  const header = await attach('journal-' + fields.type, key, { ...fields, bodyHash: bytesHash('payload-body', body) });
  const frame = pack(header, body);
  unpack(frame);
  return frame;
}

export function checkPin(local: Pin | null, remote: unknown, authenticatedEpoch = false) {
  shape('pin', remote);
  if (!local) return;
  check(remote.seq >= local.seq && remote.epoch >= local.epoch, 'LOWER_HEAD');
  if (remote.seq === local.seq) check(same(local, remote), 'FORK');
  check(authenticatedEpoch || remote.epoch === local.epoch, 'UNAUTH_EPOCH');
}

// Two empty catch-up reads against a consistent higher same-epoch head form a persistent gap.
export function checkGap(local: Pin | null, remote: Pin, emptyReads: number) {
  checkPin(local, remote);
  check(!local || remote.seq <= local.seq || emptyReads < 2, 'PERSISTENT_GAP');
}

function sequence(header: JournalHeader, previous: Pin | null) {
  check(header.seq === (previous?.seq ?? 0) + 1, 'SEQ_GAP');
  check(header.parent === (previous?.head ?? null), 'PARENT');
}

function addInstall(state: JournalState, old: Roster, target: Install) {
  check(!state.frozen, 'FROZEN');
  validateInstall(target);
  check(target.status === 'active' && !state.seen.includes(target.id) &&
    !state.seenSign.includes(target.sign) && !state.seenWrap.includes(target.wrap), 'INSTALL_REUSE');
  check(old.installs.length < limits.roster, 'ROSTER_LIMIT');
  return { ...old, installs: ordered([...old.installs, target]) };
}

// The successor roster: exactly one wrapper per active successor, with fresh epoch and recovery keys.
function rotatedRoster(state: JournalState, header: TransitionHeader) {
  const { pin, roster: old } = established(state);
  check(same(header.frozen, pin) && header.epoch === pin.epoch + 1, 'UNAUTH_EPOCH');
  requireRecipient(header.nextRecipient);
  check(!state.seenRecipient.includes(header.nextRecipient) && !state.seenRecovery.includes(header.nextRecovery), 'KEY_REUSE');
  let installs: Install[];
  if (header.mode === 'survivor') {
    check(state.frozen && header.replacement === null && header.challenge === null, 'TRANSITION');
    installs = old.installs.filter(install => install.status === 'active');
  } else {
    const { replacement } = header;
    validateInstall(replacement);
    check(replacement.id === header.author && replacement.status === 'active' &&
      header.challenge !== null && !state.seen.includes(header.author) &&
      !state.seenSign.includes(replacement.sign) && !state.seenWrap.includes(replacement.wrap), 'TRANSITION');
    installs = [replacement];
  }
  const ids = header.wrappers.map(entry => entry.install);
  for (const id of ids) check(installs.some(install => install.id === id), 'WRAPPER_TARGET');
  check(same(ids, installs.map(install => install.id)), 'WRAPPER_SET');
  const next = { installs, recovery: header.nextRecovery, epochRecipient: header.nextRecipient };
  check(rosterHash(next) === header.rosterHash, 'ROSTER_DIGEST');
  return next;
}

export function nextRoster(state: JournalState, header: JournalHeader): Roster {
  if (header.type === 'genesis') return initial(header, state.genesisKey);
  if (header.type === 'transition') return rotatedRoster(state, header);
  const old = established(state).roster;
  if (header.type !== 'roster') return old;
  const { change } = header;
  if (change.action === 'add') return addInstall(state, old, change.target);
  active(old, change.target);
  check(header.author !== change.target, 'MEMBER');
  return { ...old, installs: old.installs.map(install => install.id === change.target ? { ...install, status: 'revoked' } : install) };
}

// Selects the key from the authenticated prior roster and verifies the signature before membership status.
export async function verifyHeader(state: JournalState, header: unknown) {
  shape('journalHeader', header);
  scoped(state.scope, header);
  const recovery = header.type === 'transition' && header.mode === 'recovery';
  const sender = member(state.roster, header.author);
  const key = header.type === 'genesis' ? state.genesisKey : recovery ? state.roster?.recovery : sender?.sign;
  await authenticate('journal-' + header.type, key, header);
  if (header.type === 'genesis') {
    check(!state.pin && header.epoch === 1 && header.op === 1, 'GENESIS');
    initial(header, state.genesisKey);
    return;
  }
  const { pin } = established(state);
  if (!recovery) active(state.roster, header.author);
  if (header.type !== 'transition') check(header.epoch === pin.epoch, 'UNAUTH_EPOCH');
  if (header.type === 'commit') check(!state.frozen, 'FROZEN');
  if (header.type === 'roster' && header.change.action === 'add') {
    await verifySignature('link-membership-proof', header.change.target.sign, header.change.receiverAck, membershipFields(header));
  }
}

const union = <T>(left: readonly T[], right: readonly T[]) => [...new Set([...left, ...right])];

// Advances sequence, roster, freeze state, install counters and the retired key sets.
export function advanceHeader(state: JournalState, header: JournalHeader): JournalState {
  sequence(header, state.pin);
  const roster = nextRoster(state, header);
  const frozen = header.type === 'transition' ? false : state.frozen || (header.type === 'roster' && header.change.action === 'revoke');
  const pin = pinOf(header);
  let counters = state.counters;
  if (header.type === 'genesis' || header.type === 'commit') {
    const previous = counters.find(item => item.install === header.author);
    check(header.op === (previous?.op ?? 0) + 1, 'COUNTER');
    const counter: Counter = { install: header.author, op: header.op, result: pin };
    counters = [...counters.filter(item => item.install !== header.author), counter].sort((a, b) => a.install < b.install ? -1 : 1);
  }
  return { ...state, roster, frozen, pin, counters,
    seen: union(state.seen, roster.installs.map(install => install.id)),
    seenSign: union(state.seenSign, roster.installs.map(install => install.sign)),
    seenWrap: union(state.seenWrap, roster.installs.map(install => install.wrap)),
    seenRecovery: union(state.seenRecovery, [roster.recovery]),
    seenRecipient: union(state.seenRecipient, [roster.epochRecipient]) };
}

export type VerifiedCommit = { state: JournalState; projection: Projection; header: GenesisHeader | CommitHeader; ops: Operation[] };

// Verifies a genesis or ordinary commit in the spec's order. A failure leaves the caller's state unchanged.
export async function verifyCommit(state: JournalState, frame: Uint8Array, identity: AgeIdentity): Promise<VerifiedCommit> {
  check(state.complete, 'CHECKPOINT');
  const { header, body } = unpack(frame);
  check(header.type === 'commit' || header.type === 'genesis', 'SHAPE');
  await verifyHeader(state, header);
  const recipient = header.type === 'genesis' ? header.initial.epochRecipient : established(state).roster.epochRecipient;
  const clear = decode(await openAt('payload', identity, body));
  shape('payload', clear, 'DECODED_SHAPE');
  check(clear.ops.length > 0, 'OPS_LIMIT');
  await checkIdentity(identity, recipient);
  checkMac('payload-mac', await deriveMac(identity, header.vault, header.epoch), clear);
  const next = advanceHeader(state, header);
  check(header.bodyHash === bytesHash('payload-body', body) && clear.context === contextOf('payload-context', header), 'DIGEST');
  const ledger = ledgerFrom(state.ledger, clear.ops, header.author);
  validateSyncBatch(state.ledger, clear.ops, ledger, header.author);
  const projection = reduce(ledger);
  const accepted = [...state.accepted.filter(item => item.install !== header.author),
    { install: header.author, op: header.op, request: bytesHash('append-request', frame), result: next.pin! }]
    .sort((a, b) => a.install < b.install ? -1 : 1);
  return { state: { ...next, accepted, ledger }, projection, header, ops: clear.ops };
}

// Applies one bounded page transactionally. A transition needs separate verified evidence.
export async function applyPage(state: JournalState, frames: readonly Uint8Array[], identity: AgeIdentity) {
  check(state.complete, 'CHECKPOINT');
  check(frames.length <= limits.page && frames.reduce((sum, frame) => sum + frame.length, 0) <= limits.pageBytes, 'PAGE_LIMIT');
  let current = state;
  for (const frame of frames) {
    const { header, body } = unpack(frame);
    if (header.type === 'roster') {
      check(body.length === 0, 'FRAME');
      await verifyHeader(current, header);
      current = advanceHeader(current, header);
    } else {
      check(header.type !== 'transition', 'UNAUTH_EPOCH');
      current = (await verifyCommit(current, frame, identity)).state;
    }
  }
  return { state: current, projection: reduce(current.ledger) };
}

// Authenticates control state and ancestry only. A state with a non-empty proof needs a checkpoint to hydrate.
export async function continuity(state: JournalState, proof: unknown): Promise<JournalState> {
  shape('continuity', proof);
  check(same(state.pin, proof.start), 'CONTINUITY');
  let current = state;
  try {
    for (const header of proof.headers) {
      await verifyHeader(current, header);
      current = advanceHeader(current, header);
    }
    check(same(current.pin, proof.end), 'CONTINUITY');
  } catch {
    throw new SyncError('CONTINUITY');
  }
  return { ...current, complete: state.complete && proof.headers.length === 0 };
}

export async function makeSnapshot(state: JournalState, author: Id, recipient: AgeRecipient, identity: AgeIdentity,
  key: CryptoKey, epoch = established(state).pin.epoch) {
  await checkIdentity(identity, recipient);
  const ledger = validateLedger(state.ledger);
  validateSyncBatch(ledger, [], ledger, author);
  const header = { ...base(state.scope, 'snapshot'), epoch, anchor: established(state).pin, recipient, author };
  const content = { context: hash('snapshot-context', header), ledger, projection: reduce(ledger), accepted: state.accepted };
  const secret = await deriveMac(identity, state.scope.vault, epoch);
  const body = await sealAt('snapshot', recipient, { ...content, mac: mac('snapshot-mac', secret, content) });
  const frame = pack(await attach('snapshot-signature', key, { ...header, bodyHash: bytesHash('snapshot-body', body) }), body);
  unpack(frame);
  return frame;
}

// The relay-checkable outer snapshot: signer, exact anchor, epoch, recipient and ciphertext digest.
export async function snapshotOuter(state: JournalState, frame: Uint8Array, transition?: TransitionHeader) {
  const { header, body } = unpack(frame);
  check(header.type === 'snapshot', 'SHAPE');
  scoped(state.scope, header);
  const recovery = transition?.mode === 'recovery';
  const signer = recovery ? transition.replacement : member(state.roster, header.author);
  await authenticate('snapshot-signature', signer?.sign, header);
  if (!recovery) active(state.roster, header.author);
  const { pin } = state;
  check(pin && same(header.anchor, pin), 'STALE_HEAD', pin);
  check(header.epoch === (transition?.epoch ?? pin.epoch), 'EPOCH');
  check(!transition || header.author === transition.author, 'MEMBER');
  requireRecipient(header.recipient);
  check(header.recipient === (transition?.nextRecipient ?? state.roster?.epochRecipient), 'RECIPIENT_MISMATCH');
  hybrid(body);
  check(bytesHash('snapshot-body', body) === header.bodyHash, 'DIGEST');
  return { header, body, digest: bytesHash('snapshot-frame', frame) };
}

// Verifies a checkpoint against the authenticated anchor and, when materialized, against local verified data.
export async function verifySnapshot(state: JournalState, frame: Uint8Array, identity: AgeIdentity, transition?: TransitionHeader) {
  const { header, body, digest } = await snapshotOuter(state, frame, transition);
  check(!transition || digest === transition.snapshot, 'DIGEST');
  const clear = decode(await openAt('snapshot', identity, body));
  shape('checkpoint', clear, 'DECODED_SHAPE');
  await checkIdentity(identity, header.recipient);
  checkMac('snapshot-mac', await deriveMac(identity, header.vault, header.epoch), clear);
  check(clear.context === contextOf('snapshot-context', header), 'DIGEST');
  const ledger = validateLedger(clear.ledger);
  validateSyncBatch(ledger, [], ledger, header.author);
  const projection = reduce(ledger);
  check(same(projection, clear.projection), 'CHECKPOINT');
  check(same(clear.accepted.map(item => without(item, 'request')), state.counters), 'CHECKPOINT');
  if (state.complete) check(same(ledger, state.ledger) && same(clear.accepted, state.accepted), 'CHECKPOINT');
  return { state: { ...state, ledger, accepted: clear.accepted, complete: true }, projection, digest };
}
