import { bech32 } from '@scure/base';
import { identityToRecipient } from '../../../src/age.js';
import { from64, pack } from '../../../src/sync/codec.js';
import { attach, bytesHash } from '../../../src/sync/crypto.js';
import { completeLinkAddition } from '../../../src/sync/link.js';
import { applyPage, base, planAppend, signMembership, start, verifyCommit } from '../../../src/sync/ops.js';
import { receiptChain, receiptValue, type ChainChoice } from '../../../src/sync/receipts.js';
import type {
  Id, Install, JournalState, Kind, LocalReceipt, Operation, Pin, Receipt, ReceiptDraft, Revision, Roster, Scope,
} from '../../../src/sync/types.js';
import { fixedSeed, publicKeyFromSeed, signingKeyFromSeed } from './keys.js';

// A synthetic three-install world with fixed keys. Every name, text and host is fictional.
export const uuid = (n: number) => '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
export const time = 1796342400000;
export const fixtureText = 'Fictional Test Person maps imaginary stars at example.test.';
export const hybridIdentity = (n: number) => bech32.encodeFromBytes('AGE-SECRET-KEY-PQ-', from64(fixedSeed(n))).toUpperCase();

const identityNames = { epoch1: 21, epoch2: 22, wrapA: 31, wrapB: 32, wrapC: 33 } as const;
type IdentityName = keyof typeof identityNames;
const signerNames = { a: 11, b: 12, c: 13, recovery1: 41, recovery2: 42 } as const;
type SignerName = keyof typeof signerNames;

export type World = Awaited<ReturnType<typeof makeWorld>>;

async function makeWorld() {
  const scope: Scope = { account: fixedSeed(40), vault: uuid(1) };
  const identities = {} as Record<IdentityName, string>;
  const recipients = {} as Record<IdentityName, string>;
  for (const [name, n] of Object.entries(identityNames) as [IdentityName, number][]) {
    identities[name] = hybridIdentity(n);
    recipients[name] = await identityToRecipient(identities[name]);
  }
  const signing = {} as Record<SignerName, CryptoKey>;
  const publicKeys = {} as Record<SignerName, string>;
  const seeds = {} as Record<SignerName, string>;
  for (const [name, n] of Object.entries(signerNames) as [SignerName, number][]) {
    seeds[name] = fixedSeed(n);
    signing[name] = await signingKeyFromSeed(seeds[name]);
    publicKeys[name] = await publicKeyFromSeed(seeds[name]);
  }
  const install = (name: 'a' | 'b' | 'c', wrap: IdentityName, n: number): Install =>
    ({ id: uuid(n), sign: publicKeys[name], wrap: recipients[wrap], status: 'active' });
  const a = install('a', 'wrapA', 11);
  const b = install('b', 'wrapB', 12);
  const c = install('c', 'wrapC', 13);
  const roster: Roster = { installs: [a], recovery: publicKeys.recovery1, epochRecipient: recipients.epoch1 };
  return { scope, identities, recipients, signing, publicKeys, seeds, a, b, c, roster };
}

let cached: ReturnType<typeof makeWorld> | undefined;
export const world = () => (cached ??= makeWorld());

export function revision(n: number, options: { memory?: number; parents?: Id[]; generation?: Id[]; privacy?: Id[];
  text?: string; kind?: Kind; withdrawals?: Id[] } = {}): Revision {
  const { memory = 100, parents = [], generation = [], privacy = [], text = fixtureText, kind = 'preferences' } = options;
  return { type: 'revision', id: uuid(1000 + n), memory: uuid(memory), revision: uuid(2000 + n),
    parents: [...parents].sort(), generation: [...generation].sort(), privacy: [...privacy].sort(),
    ...(options.withdrawals ? { withdrawals: [...options.withdrawals].sort() } : {}),
    title: 'Fictional astronomy ' + n, text, kind, time: time + n };
}

export const fields = <T extends 'genesis' | 'commit' | 'roster' | 'transition'>(scope: Scope, type: T, author: Id,
  previous: Pin | null) => ({ ...base(scope, type), author, epoch: previous?.epoch ?? 1, seq: (previous?.seq ?? 0) + 1,
  parent: previous?.head ?? null });

export async function genesis(w: World, ops: Operation[] = [revision(1)]) {
  const frame = await planAppend({ ...fields(w.scope, 'genesis', w.a.id, null), initial: w.roster, op: 1 }, ops,
    w.identities.epoch1, w.signing.a, start(w.scope, w.a.sign));
  const { state } = await verifyCommit(start(w.scope, w.a.sign), frame, w.identities.epoch1);
  return { frame, state };
}

// Appends ops as an install and returns the verified result.
export async function append(w: World, state: JournalState, ops: Operation[], who: 'a' | 'b' | 'c' = 'a', now = time) {
  const author = w[who].id;
  const op = (state.counters.find(item => item.install === author)?.op ?? 0) + 1;
  const frame = await planAppend({ ...fields(w.scope, 'commit', author, state.pin), op }, ops, w.identities.epoch1,
    w.signing[who], state, now);
  return { frame, ...await verifyCommit(state, frame, w.identities.epoch1) };
}

// Builds a countersigned roster addition, as the link ceremony does at the current head.
export async function addition(w: World, state: JournalState, target: Install, grantFrame = new Uint8Array([1])) {
  const add = { ...fields(w.scope, 'roster', w.a.id, state.pin),
    change: { action: 'add' as const, target, grant: bytesHash('link-frame', grantFrame) } };
  const who = target.id === w.b.id ? 'b' : 'c';
  const frame = pack(await attach('journal-roster', w.signing.a,
    { ...add, change: { ...add.change, receiverAck: await signMembership(w.signing[who], add) } }));
  return { frame, ...await applyPage(state, [frame], w.identities.epoch1) };
}

// Plays both devices of the link addition: the receiver countersigns, then the approver verifies and signs.
export async function signLinkAddition(fields: Parameters<typeof completeLinkAddition>[0], receiverKey: CryptoKey,
  approverKey: CryptoKey) {
  return completeLinkAddition(fields, await signMembership(receiverKey, fields), approverKey);
}

export async function revoke(w: World, state: JournalState, target: Id, who: 'a' | 'b' | 'c' = 'a') {
  const frame = pack(await attach('journal-roster', w.signing[who],
    { ...fields(w.scope, 'roster', w[who].id, state.pin), change: { action: 'revoke' as const, target } }));
  return { frame, ...await applyPage(state, [frame], w.identities.epoch1) };
}

type ReceiptOptions = Partial<ReceiptDraft> & Pick<ChainChoice, 'includesPrivate' | 'privateKinds'>;

// A synced (everyday or private) receipt unless the options carry working rules; see localReceipt.
export function receipt(origin: Id, n: number, index: number, previous: string | null, options: ReceiptOptions = {}): Receipt {
  return v1Receipt(origin, n, index, previous, options) as Receipt;
}

export const localReceipt = (origin: Id, n: number, index: number, previous: string | null, options: ReceiptOptions = {}) =>
  v1Receipt(origin, n, index, previous, options) as LocalReceipt;

function v1Receipt(origin: Id, n: number, index: number, previous: string | null, options: ReceiptOptions) {
  const { includesPrivate, privateKinds, ...overrides } = options;
  const kinds = overrides.kinds ?? ['preferences'];
  const chain = receiptChain({ ...overrides, kinds, includesPrivate, privateKinds } as ChainChoice);
  return receiptValue({
    origin, chain, receiptId: uuid(7000 + n), index, previous, time, agent: 'Fictional Test Person',
    agentId: 'fictional-agent', destination: 'provider:example.test', destinationBasis: 'observed',
    provider: 'example.test', model: null, purpose: 'Fictional star charts', kinds,
    grantId: 'fictional-grant', grantIds: ['fictional-grant'], content: fixtureText,
    entries: [{ id: uuid(100), version: 1 }], ...overrides,
  } as ReceiptDraft, fixedSeed(n));
}

export async function codeOf(work: () => unknown) {
  try {
    await work();
  } catch (error) {
    if (error instanceof Error && 'code' in error) return error.code;
    throw error;
  }
  return null;
}
