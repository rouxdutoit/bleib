import { privateMemory } from '../memory-assistance.js';
import { check, shape } from './codec.js';
import { hash, same, without } from './crypto.js';
import {
  applyReceiptRedaction, receiptChain, receiptHash, receiptRedactions, verifyReceiptLink, verifyReceiptText,
  withoutReceiptText,
} from './receipts.js';
import type {
  Activity, Delete, Id, Insert, Kind, Label, LabelChange, LedgerItem, MemoryProjection, MemoryStatus, Operation,
  PrivateKinds, PrivateSync, ProjectedRevision, Projection, ReceiptAppend, ReceiptHead, Restore, Revision,
  ScrubbedLabel, ScrubbedRevision, Withdraw,
} from './types.js';

type LedgerOp = LedgerItem['op'];
type RevisionOp = Revision | ScrubbedRevision;
type LabelOp = LabelChange | ScrubbedLabel;
type Versioned = RevisionOp | Restore;
type Redact = ReturnType<typeof receiptRedactions>;

const unique = <T extends string>(values: T[]): T[] => [...new Set(values)].sort();
const cmp = (a: string, b: string) => a < b ? -1 : Number(a > b);
const sameIds = (a: readonly string[] | undefined, b: readonly string[]) =>
  a !== undefined && a.length === b.length && a.every((value, index) => value === b[index]);
const permissive = (): Label => ({ sensitive: false, ownerOnly: false, providers: null });
const isLabel = (op: LedgerOp): op is LabelOp => op.type === 'label-restrict' || op.type === 'label-loosen';
const isVersioned = (op: LedgerOp): op is Versioned => op.type === 'revision' || op.type === 'restore';
const memoryOf = (op: LedgerOp) => 'memory' in op ? op.memory : undefined;
const eventTypes = new Set(['receipt-append', 'insert', 'send']);
const privacyBasis = (op: LedgerOp) =>
  op.type === 'receipt-append' || op.type === 'insert' || op.type === 'send' ? op.privateSync : undefined;

export function meet(a: Label, b: Label): Label {
  const providers = a.providers === null ? b.providers : b.providers === null
    ? a.providers : a.providers.filter(provider => b.providers?.includes(provider));
  return { sensitive: a.sensitive || b.sensitive, ownerOnly: a.ownerOnly || b.ownerOnly, providers };
}

// A memory is Private exactly when the wallet's privateMemory() is true for its effective label and kind.
export function isPrivate(label: Label, kind: Kind | undefined, privateKinds: readonly Kind[]) {
  if (kind === undefined) return label.sensitive || label.ownerOnly;
  return privateMemory({ sensitive: label.sensitive, ownerOnly: label.ownerOnly, kind }, new Set(privateKinds));
}

// The operation identity omits the redactable receipt fields and keeps every digest and the record hash.
function operationDigest(op: LedgerOp, author: Id) {
  const identity = op.type === 'receipt-append' ? { ...op, receipt: withoutReceiptText(op.receipt) } : op;
  return hash('operation-id', { author, op: identity });
}

// Deduplicates a verified batch into the causal ledger, sorted by operation ID.
export function ledgerFrom(prior: readonly LedgerItem[], ops: readonly unknown[], author: Id): LedgerItem[] {
  const ledger = new Map(prior.map(item => [item.op.id, item]));
  const redactedAppends: ReceiptAppend['receipt'][] = [];
  for (const op of ops) {
    shape('operation', op);
    if (op.type === 'receipt-append' && !verifyReceiptText(op.receipt)) redactedAppends.push(op.receipt);
    const digest = operationDigest(op, author);
    const previous = ledger.get(op.id);
    check(!previous || previous.digest === digest, 'OP_COLLISION');
    if (!previous) ledger.set(op.id, { op, author, digest });
  }
  const ordered = [...ledger.values()].sort((a, b) => cmp(a.op.id, b.op.id));
  const redaction = receiptRedactions(ordered.map(item => item.op));
  for (const receipt of redactedAppends) check(redaction(receipt), 'RECEIPT_CHAIN');
  return materialize(ordered, redaction).ledger;
}

const scrubbed = (op: LedgerOp) =>
  (op.type === 'revision' && !Object.hasOwn(op, 'text')) || (isLabel(op) && !Object.hasOwn(op, 'label'));

// Checks a checkpoint ledger: order, original digests where the bytes remain, and a fixed point of materialization.
export function validateLedger(ledger: LedgerItem[]) {
  for (const [index, item] of ledger.entries()) {
    const previous = ledger[index - 1];
    check(!previous || previous.op.id < item.op.id, 'CHECKPOINT');
    if (!scrubbed(item.op)) check(operationDigest(item.op, item.author) === item.digest, 'CHECKPOINT');
  }
  check(same(ledger, materialize(ledger).ledger), 'CHECKPOINT');
  return ledger;
}

function register<T>(map: Map<Id, T>, key: Id, value: T) {
  check(!map.has(key), 'OP_COLLISION');
  map.set(key, value);
}
function get<T extends LedgerOp>(map: Map<Id, T>, key: Id, memory?: Id): T {
  const item = map.get(key);
  check(item && (memory === undefined || memoryOf(item) === memory), 'CAUSAL');
  return item;
}
const roots = <T extends { id: Id }>(items: T[], parents: (item: T) => readonly Id[]) => {
  const superseded = new Set(items.flatMap(parents));
  return items.filter(item => !superseded.has(item.id));
};

// The private-sync register: enabled only when every unsuperseded head enables it.
function privateRegister(ops: readonly LedgerOp[]) {
  const values = new Map<Id, PrivateSync>();
  for (const op of ops) if (op.type === 'private-sync') values.set(op.id, op);
  const ancestors = new Map<Id, Set<Id>>();
  const children = new Map<Id, Id[]>();
  const pending = new Map<Id, number>();
  const queue: Id[] = [];
  for (const op of values.values()) {
    check(!op.enabled || op.consent !== null, 'CAUSAL');
    pending.set(op.id, op.parents.length);
    if (!op.parents.length) queue.push(op.id);
    for (const parent of op.parents) {
      get(values, parent);
      children.set(parent, [...children.get(parent) ?? [], op.id]);
    }
  }
  for (const id of queue) {
    const op = get(values, id);
    ancestors.set(id, new Set([id, ...op.parents.flatMap(parent => [...ancestors.get(parent) ?? []])]));
    for (const child of children.get(id) ?? []) {
      const count = (pending.get(child) ?? 0) - 1;
      pending.set(child, count);
      if (count === 0) queue.push(child);
    }
  }
  check(ancestors.size === values.size, 'CAUSAL');
  const current = roots([...values.values()], op => op.parents).sort((a, b) => cmp(a.id, b.id));
  const enabled = current.length > 0 && current.every(op => op.enabled);
  const selected = enabled ? current[0] : current.find(op => !op.enabled);
  const disables = [...values.values()].filter(op => !op.enabled);
  return {
    projection: { enabled, consent: selected?.consent ?? null, heads: current.map(op => op.id) },
    // A private event needs an observed enable that has seen every known disable.
    accepts: (id: Id) => {
      const basis = get(values, id);
      check(basis.enabled, 'CAUSAL');
      return enabled && disables.every(op => ancestors.get(id)?.has(op.id));
    },
  };
}

// Drops private-chain events without an accepted basis, after checking every receipt commitment.
function eligible(unfiltered: readonly LedgerItem[], redaction: Redact, settings: ReturnType<typeof privateRegister>) {
  return unfiltered.filter(({ op, author }) => {
    if (!eventTypes.has(op.type)) return true;
    if (op.type === 'receipt-append') {
      const { receipt } = op;
      check(verifyReceiptText(receipt) || redaction(receipt), 'RECEIPT_CHAIN');
      check(receipt.origin === author && receipt.hash === receiptHash(receipt) &&
        (receipt.chain === 'private') === Boolean(op.privateSync), 'RECEIPT_CHAIN');
      check(receipt.chain !== 'everyday' || receiptChain(receipt) === 'everyday', 'RECEIPT_CHAIN');
    }
    const basis = privacyBasis(op);
    return !basis || settings.accepts(basis);
  });
}

type Index = {
  revisions: Map<Id, Versioned>; tombs: Map<Id, Delete>; labels: Map<Id, LabelOp>; kinds: Map<Id, PrivateKinds>;
  receipts: Map<Id, ReceiptAppend>; receiptHashes: Map<Id, ReceiptAppend>; inserts: Map<Id, Insert>;
  withdrawals: Map<Id, Withdraw>; byMemory: Map<Id, LedgerOp[]>;
};

function indexOps(ops: readonly LedgerOp[]): Index {
  const index: Index = { revisions: new Map(), tombs: new Map(), labels: new Map(), kinds: new Map(), receipts: new Map(),
    receiptHashes: new Map(), inserts: new Map(), withdrawals: new Map(), byMemory: new Map() };
  for (const op of ops) {
    const memory = memoryOf(op);
    if (memory !== undefined) index.byMemory.set(memory, [...index.byMemory.get(memory) ?? [], op]);
    if (isVersioned(op)) register(index.revisions, op.revision, op);
    if (op.type === 'withdraw') register(index.withdrawals, op.id, op);
    if (op.type === 'delete') register(index.tombs, op.tombstone, op);
    if (isLabel(op)) register(index.labels, op.id, op);
    if (op.type === 'private-kinds') register(index.kinds, op.id, op);
    if (op.type === 'insert') register(index.inserts, op.id, op);
    if (op.type === 'receipt-append') {
      register(index.receipts, op.receipt.receiptId, op);
      register(index.receiptHashes, op.receipt.hash, op);
    }
  }
  return index;
}

// Every reference must name a known operation of the same memory.
function dependencies(op: LedgerOp, index: Index): LedgerOp[] {
  const memory = memoryOf(op);
  const rev = (ids: readonly Id[]) => ids.map(id => get(index.revisions, id, memory));
  const ts = (ids: readonly Id[]) => ids.map(id => get(index.tombs, id, memory));
  const privacy = (ids: readonly Id[]) => ids.map(id => get(index.labels, id, memory));
  switch (op.type) {
    case 'revision': return [...rev(op.parents), ...ts(op.generation), ...privacy(op.privacy),
      ...(op.withdrawals ?? []).map(id => get(index.withdrawals, id, memory))];
    case 'withdraw': return rev(op.heads);
    case 'delete': return rev(op.revisions);
    case 'restore': return [...ts(op.tombstones), ...rev([op.source, ...op.previous]), ...privacy(op.privacy)];
    case 'purge': return ts(op.tombstones);
    case 'label-restrict': case 'label-loosen': return [...privacy(op.parents), ...rev(op.revisions)];
    case 'private-kinds': return op.parents.map(id => get(index.kinds, id));
    case 'private-sync': case 'receipt-redact': return [];
    case 'receipt-append': return op.receipt.previous === null ? [] : [get(index.receiptHashes, op.receipt.previous)];
    case 'insert': return [get(index.receipts, op.receipt)];
    case 'send': return [get(index.receipts, op.receipt), get(index.inserts, op.insertion)];
  }
}

type Facts = {
  order: LedgerOp[]; generations: Map<Id, Id[]>; sources: Map<Id, RevisionOp>; observedWithdrawals: Map<Id, Set<Id>>;
  knownPrivacy: Map<Id, Set<Id>>; receiptHeads: Map<string, ReceiptHead>; inserted: Set<Id>; sent: Map<Id, number[] | null>;
};

// Kahn traversal avoids a call-stack limit on long valid histories.
function causalOrder(ops: readonly LedgerOp[], index: Index) {
  const forward = new Map<Id, LedgerOp[]>();
  const degrees = new Map<Id, number>();
  const order: LedgerOp[] = [];
  for (const op of ops) {
    const deps = [...new Set(dependencies(op, index))];
    for (const dep of deps) forward.set(dep.id, [...forward.get(dep.id) ?? [], op]);
    degrees.set(op.id, deps.length);
    if (!deps.length) order.push(op);
  }
  return { order, release(op: LedgerOp) {
    for (const dependent of forward.get(op.id) ?? []) {
      const degree = (degrees.get(dependent.id) ?? 0) - 1;
      degrees.set(dependent.id, degree);
      if (!degree) order.push(dependent);
    }
  } };
}

function applyVersioned(op: Versioned, index: Index, facts: Facts, labelAncestors: Map<Id, Set<Id>>) {
  const revision = (id: Id) => get(index.revisions, id, op.memory);
  const parents = op.type === 'restore' ? [revision(op.source), ...op.previous.map(revision)] : op.parents.map(revision);
  const privacy = new Set(parents.flatMap(parent => [...facts.knownPrivacy.get(parent.revision) ?? []]));
  for (const id of op.privacy) for (const ancestor of labelAncestors.get(id) ?? []) privacy.add(ancestor);
  facts.knownPrivacy.set(op.revision, privacy);
  const barriers = new Set(parents.flatMap(parent => [...facts.observedWithdrawals.get(parent.revision) ?? []]));
  const named = op.type === 'restore' ? [] : op.withdrawals ?? [];
  for (const id of named) barriers.add(id);
  facts.observedWithdrawals.set(op.revision, barriers);
  if (op.type === 'restore') {
    check(op.tombstones.length && op.previous.every(id => revision(id).type === 'restore'), 'GENERATION');
    const prior = unique(parents.flatMap(parent => facts.generations.get(parent.revision) ?? []));
    check(op.tombstones.every(id => !prior.includes(id)), 'GENERATION');
    facts.generations.set(op.revision, unique([...prior, ...op.tombstones]));
    const source = facts.sources.get(op.source);
    if (source) facts.sources.set(op.revision, source);
    return;
  }
  // A re-entering revision names every withdrawn head it observes; other parents share its generation.
  const observedHeads = new Set(named.flatMap(id => index.withdrawals.get(id)?.heads ?? []));
  check([...observedHeads].every(id => op.parents.includes(id)), 'CAUSAL');
  const current = parents.filter(parent => sameIds(facts.generations.get(parent.revision), op.generation));
  check((!op.parents.length && !op.generation.length) ||
    (current.length && parents.every(parent => observedHeads.has(parent.revision) || current.includes(parent))), 'GENERATION');
  facts.generations.set(op.revision, op.generation);
  facts.sources.set(op.revision, op);
}

function labelValue(op: LabelOp): Label {
  check('label' in op, 'CHECKPOINT');
  return op.label;
}

function applyLabel(op: LabelOp, index: Index, purged: ReadonlySet<Id>, labelAncestors: Map<Id, Set<Id>>) {
  check(op.revisions.length, 'CAUSAL');
  labelAncestors.set(op.id, new Set([op.id, ...op.parents.flatMap(id => [...labelAncestors.get(id) ?? []])]));
  check('label' in op || purged.has(op.memory), 'CHECKPOINT');
  if ('label' in op && !purged.has(op.memory)) {
    // A restrict is at least as restrictive as its parents' meet; a loosen at most as restrictive.
    const baseline = op.parents.reduce((result, id) => meet(result, labelValue(get(index.labels, id))), permissive());
    const intersection = meet(baseline, op.label);
    check(same(intersection, op.type === 'label-restrict' ? op.label : baseline), 'LABEL_DIRECTION');
  }
}

function applyAcknowledgement(op: Insert | Extract<Operation, { type: 'send' }>, index: Index, facts: Facts,
  authors: ReadonlyMap<Id, Id>) {
  const append = get(index.receipts, op.receipt);
  const target = append.receipt;
  check(Boolean(append.privateSync) === Boolean(op.privateSync), 'RECEIPT_ACK');
  const named = op.type === 'send' ? index.inserts.get(op.insertion)?.receipt : op.receipt;
  check(target.browserWrite === 'acknowledge' && op.receipt === named && target.origin === authors.get(op.id), 'RECEIPT_ACK');
  if (op.type === 'insert') {
    facts.inserted.add(op.receipt);
    return;
  }
  check(op.kept === null || op.kept.every(position => position < target.entries.length), 'RECEIPT_ACK');
  check(!facts.sent.has(op.receipt) || same(facts.sent.get(op.receipt), op.kept), 'RECEIPT_ACK');
  facts.sent.set(op.receipt, op.kept);
}

function traverse(ops: readonly LedgerOp[], index: Index, purged: ReadonlySet<Id>, authors: ReadonlyMap<Id, Id>): Facts {
  const { order, release } = causalOrder(ops, index);
  const facts: Facts = { order, generations: new Map(), sources: new Map(), observedWithdrawals: new Map(),
    knownPrivacy: new Map(), receiptHeads: new Map(), inserted: new Set(), sent: new Map() };
  const labelAncestors = new Map<Id, Set<Id>>();
  for (let cursor = 0; cursor < order.length; cursor++) {
    const op = order[cursor]!;
    if (isVersioned(op)) applyVersioned(op, index, facts, labelAncestors);
    if (op.type === 'delete') check(op.revisions.length, 'CAUSAL');
    if (op.type === 'withdraw') check(op.heads.length, 'CAUSAL');
    if (op.type === 'receipt-redact') check(op.receipts.length, 'CAUSAL');
    if (op.type === 'purge') check(op.tombstones.length, 'CAUSAL');
    if (isLabel(op)) applyLabel(op, index, purged, labelAncestors);
    if (op.type === 'receipt-append') {
      const item = op.receipt;
      const chain = item.origin + '/' + item.chain;
      verifyReceiptLink(item, facts.receiptHeads.get(chain));
      facts.receiptHeads.set(chain, { install: item.origin, chain: item.chain, index: item.index, hash: item.hash });
    }
    if (op.type === 'insert' || op.type === 'send') applyAcknowledgement(op, index, facts, authors);
    release(op);
  }
  check(order.length === ops.length, 'CAUSAL');
  return facts;
}

type MemoryView = { projection: MemoryProjection; strip: Id[] };

// Projects one memory: D5 generations, withdrawal barriers, heads, status, label meet and retained history.
function projectMemory(memory: Id, group: LedgerOp[], index: Index, facts: Facts, purged: boolean): MemoryView {
  const tombstones = unique(group.flatMap(op => op.type === 'delete' ? [op.tombstone] : []));
  const restored = new Set(group.flatMap(op => op.type === 'restore' ? op.tombstones : []));
  const activeTombstones = tombstones.filter(id => !restored.has(id));
  const barriers = group.filter((op): op is Withdraw => op.type === 'withdraw');
  const withdrawals = barriers.map(op => op.id).sort();
  const withdrawnHeads = unique(barriers.flatMap(op => op.heads));
  const versions = group.filter(isVersioned);
  const observes = (id: Id) => withdrawals.every(barrier => facts.observedWithdrawals.get(id)?.has(barrier));
  const strip: Id[] = [];
  for (const op of versions) {
    if (op.type !== 'revision') continue;
    if (purged || !observes(op.revision)) strip.push(op.id);
    else check(Object.hasOwn(op, 'text'), 'CHECKPOINT');
  }
  const sourceOf = (op: Versioned) => facts.sources.get(op.revision);
  const retained = versions.filter(op => observes(op.revision) && observes(sourceOf(op)?.revision ?? ''));
  const candidates = retained.filter(op => sameIds(facts.generations.get(op.revision), tombstones));
  const heads = activeTombstones.length || purged ? [] :
    roots(candidates.map(op => ({ id: op.revision, parents: op.type === 'restore' ? op.previous : op.parents })),
      op => op.parents).map(op => op.id).sort();
  const withdrawn = withdrawals.length > 0 && !retained.length;
  const status: MemoryStatus = purged ? 'purged' : activeTombstones.length ? 'deleted' : withdrawn ? 'withdrawn' :
    heads.length > 1 ? 'conflict' : heads.length === 1 ? 'active' : 'review';
  const suppressed = purged ? [] : versions.filter(op => activeTombstones.length ||
    !sameIds(facts.generations.get(op.revision), tombstones)).map(op => op.revision).sort();
  const label = purged ? permissive() : memoryLabel(memory, group, index, facts, heads);
  const history = purged ? [] : retained.map((op): ProjectedRevision => {
    const source = sourceOf(op);
    check(source && 'text' in source, 'CHECKPOINT');
    return { id: op.revision, title: source.title, text: source.text, kind: source.kind, time: source.time };
  }).sort((a, b) => cmp(a.id, b.id));
  return { strip, projection: { memory, status, heads, suppressed, tombstones, activeTombstones, label, history,
    withdrawals, withdrawnHeads } };
}

// Meets the effective label heads. A loosen counts only once each current head named or observed it.
function memoryLabel(memory: Id, group: LedgerOp[], index: Index, facts: Facts, heads: Id[]) {
  const values = new Map<Id, Label>();
  const effective = (change: LabelOp): Label => {
    const baseline = change.parents.reduce((state, id) => meet(state, values.get(id) ?? permissive()), permissive());
    if (change.type === 'label-restrict') return meet(baseline, labelValue(change));
    const observed = heads.length && heads.every(id => change.revisions.includes(id) || facts.knownPrivacy.get(id)?.has(change.id));
    return observed ? labelValue(change) : baseline;
  };
  for (const op of facts.order) {
    if (isLabel(op) && op.memory === memory && index.labels.has(op.id)) values.set(op.id, effective(op));
  }
  const changes = roots(group.filter((op): op is LabelOp => isLabel(op) && index.labels.has(op.id)), op => op.parents);
  return changes.reduce((state, change) => meet(state, values.get(change.id) ?? permissive()), permissive());
}

function skeleton(op: RevisionOp): ScrubbedRevision {
  const { type, id, memory, revision, parents, generation, privacy } = op;
  return { type, id, memory, revision, parents, generation, privacy, ...(op.withdrawals ? { withdrawals: op.withdrawals } : {}) };
}

// Strips withdrawn or purged revision text, purged label values and redacted receipt text from the ledger.
function normalize(ledger: LedgerItem[], strip: ReadonlySet<Id>, purged: ReadonlySet<Id>, redaction: Redact) {
  return ledger.map((item): LedgerItem => {
    const { op } = item;
    if (op.type === 'revision' && strip.has(op.id)) return { ...item, op: skeleton(op) };
    if (isLabel(op) && purged.has(op.memory) && 'label' in op) return { ...item, op: without(op, 'label') };
    if (op.type === 'receipt-append') {
      const { receipt } = applyReceiptRedaction(op.receipt, redaction(op.receipt));
      if (receipt !== op.receipt) return { ...item, op: { ...op, receipt } };
    }
    return item;
  });
}

function activityRows(ledger: LedgerItem[], facts: Facts, redaction: Redact): Activity[] {
  return ledger.flatMap(({ op }) => op.type === 'receipt-append' ? [op.receipt] : []).map(receipt => ({
    receipt,
    insertion: receipt.browserWrite !== 'acknowledge' ? null :
      facts.sent.has(receipt.receiptId) ? 'sent' as const : facts.inserted.has(receipt.receiptId) ? 'unsent' as const : 'unconfirmed' as const,
    kept: facts.sent.get(receipt.receiptId) ?? null,
    redaction: redaction(receipt),
  })).sort((a, b) => a.receipt.time - b.receipt.time || cmp(a.receipt.origin, b.receipt.origin) ||
    cmp(a.receipt.receiptId, b.receipt.receiptId));
}

function materialize(unfiltered: readonly LedgerItem[], redaction = receiptRedactions(unfiltered.map(item => item.op))) {
  const settings = privateRegister(unfiltered.map(item => item.op));
  const ledger = eligible(unfiltered, redaction, settings);
  const ops = ledger.map(item => item.op);
  const purged = new Set(ops.flatMap(op => op.type === 'purge' ? [op.memory] : []));
  const authors = new Map(ledger.map(item => [item.op.id, item.author]));
  const index = indexOps(ops);
  const facts = traverse(ops, index, purged, authors);
  const privateKinds = unique(roots([...index.kinds.values()], op => op.parents).flatMap(op => op.kinds));
  const strip = new Set<Id>();
  const memories = [...index.byMemory.entries()].sort(([a], [b]) => cmp(a, b)).map(([memory, group]) => {
    const view = projectMemory(memory, group, index, facts, purged.has(memory));
    for (const id of view.strip) strip.add(id);
    return view.projection;
  });
  const normalized = normalize(ledger, strip, purged, redaction);
  const receiptHeads = [...facts.receiptHeads.values()].sort((a, b) => cmp(a.install, b.install) || cmp(a.chain, b.chain));
  const projection: Projection = { memories, privateKinds, privateSync: settings.projection,
    activity: activityRows(normalized, facts, redaction), receiptHeads };
  return { ledger: normalized, projection };
}

export function reduce(ledger: readonly LedgerItem[]): Projection {
  return materialize(ledger).projection;
}

// The Private eligibility gate for planning, remote apply and checkpoints.
export function validateSyncBatch(prior: readonly LedgerItem[], ops: readonly Operation[], ledger: readonly LedgerItem[], author: Id) {
  const before = reduce(prior);
  const after = reduce(ledger);
  const memories = new Map(after.memories.map(memory => [memory.memory, memory]));
  const previous = new Map(before.memories.map(memory => [memory.memory, memory]));
  const oldIds = new Set(prior.map(item => item.op.id));
  const revisions = new Map<Id, Versioned>();
  for (const op of [...prior.map(item => item.op), ...ops]) if (isVersioned(op)) revisions.set(op.revision, op);
  const sourceKind = (id: Id) => {
    let source = revisions.get(id);
    while (source?.type === 'restore') source = revisions.get(source.source);
    return source && 'kind' in source ? source.kind : undefined;
  };
  const settings = privateRegister(ledger.map(item => item.op));
  for (const op of ops) {
    if (oldIds.has(op.id)) continue;
    const basis = privacyBasis(op);
    if (basis) check(settings.accepts(basis), 'PRIVATE_SYNC_OFF');
    if (op.type === 'receipt-append') check(op.receipt.origin === author, 'RECEIPT_CHAIN');
    const memoryId = memoryOf(op);
    const memory = memoryId === undefined ? undefined : memories.get(memoryId);
    if (!memory || memoryId === undefined) continue;
    const observed = previous.get(memoryId);
    if (op.type === 'withdraw') {
      // A sweep withdraws every observed current head. Deleted or review state uses retained history.
      const current = observed?.heads.length ? observed.heads : observed?.history.map(item => item.id) ?? [];
      check(current.length > 0 && sameIds(op.heads, current), 'CAUSAL');
    }
    if (op.type === 'revision' || op.type === 'restore' || op.type === 'label-loosen') {
      const kind = op.type === 'revision' ? op.kind : op.type === 'restore' ? sourceKind(op.source) : undefined;
      const hasMaterial = memory.history.length > 0;
      const pendingLocal = observed?.withdrawals.length && !observed.history.length;
      if (!after.privateSync.enabled) {
        check(!isPrivate(memory.label, kind, after.privateKinds) && (hasMaterial || !pendingLocal), 'PRIVATE_SYNC_OFF');
      }
      if (op.type === 'revision') {
        check(memory.status === 'purged' || memory.history.some(item => item.id === op.revision),
          after.privateSync.enabled ? 'CAUSAL' : 'PRIVATE_SYNC_OFF');
      }
    }
  }
  if (!after.privateSync.enabled) {
    check(after.memories.every(memory => memory.history.every(item => !isPrivate(memory.label, item.kind, after.privateKinds))),
      'PRIVATE_SYNC_OFF');
  }
}

// The wallet applies this overlay atomically with its pin and writes no outbox echo.
export function overlayMemory(local: MemoryProjection | undefined, remote: MemoryProjection): MemoryProjection {
  const withdrawn = remote.withdrawals.length > 0 && remote.history.length === 0 && remote.status !== 'purged';
  if (!withdrawn) return remote;
  return { ...remote, history: local?.history ?? [] };
}

// Active memories that the disclosure adapter may offer: owner-only, unmapped or empty provider scopes stay local.
export function disclosure(projection: Projection, knownProviders: readonly string[]) {
  return projection.memories.flatMap(memory => {
    if (memory.status !== 'active') return [];
    const revision = memory.history.find(item => item.id === memory.heads[0]);
    check(revision, 'CHECKPOINT');
    const { providers } = memory.label;
    if (memory.label.ownerOnly || (providers !== null &&
      (providers.length === 0 || providers.some(provider => !knownProviders.includes(provider))))) return [];
    return [{ revision, label: memory.label }];
  });
}
