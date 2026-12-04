/* eslint-disable @typescript-eslint/no-explicit-any -- The frozen corpus is untyped JSON; the code under test validates every value it reads. */
// Replays the frozen bleib-sync/1 corpus against the production port. Ported from the reviewed case runner
// (tools/vectors-entry.mjs). It runs in Node and in browsers, so it uses Web Crypto and @noble/hashes only.
import { hkdf } from '@noble/hashes/hkdf';
import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
import { bech32 } from '@scure/base';
import { Decrypter, identityToRecipient as upstreamRecipient } from 'age-encryption';
import { canonical, validReceiptChain } from '../../../src/domain.js';
import { privateMemory } from '../../../src/memory-assistance.js';
import { utf8 } from '../../../src/primitives.js';
import { as64, decode, encode, from64, limits, pack, suite, SyncError, unpack } from '../../../src/sync/codec.js';
import {
  attach, bytesHash, deriveMac, hash, identitySeed, mac, sealAt, sign, structured, uuidBytes, verifySignature, without,
} from '../../../src/sync/crypto.js';
import { encodeLinkCode } from '../../../src/sync/link-code.js';
import { decodeLinkCode, deriveClaimKey, linkLocator, makeGrant, makeLinkRequest, openGrant, openLinkRequest } from '../../../src/sync/link.js';
import {
  applyPage, base, checkGap, checkPin, continuity, makeSnapshot, planAppend as planVerifiedAppend, pinOf, start, verifyCommit,
  verifySnapshot,
} from '../../../src/sync/ops.js';
import { applyReceiptRedaction, receiptChain, receiptValue, verifyReceiptChain } from '../../../src/sync/receipts.js';
import { challengeHash, checkRecovery, kitText, makeKit, openKit, recoveryPrivate } from '../../../src/sync/recovery.js';
import { disclosure, isPrivate, ledgerFrom, overlayMemory, reduce, validateSyncBatch } from '../../../src/sync/reducer.js';
import { makeWrapper, openWrapper, verifyTransition } from '../../../src/sync/transition.js';
import { exportV1ReceiptEvidence, projectLocalV1Receipts, projectPreSyncReceipts } from '../../../src/sync/wallet-seam.js';
import { Relay } from './relay-model.js';

type Any = any;
export type Cctv = { payload: string; identities: string[]; body: Uint8Array };
export type Corpus = Record<string, Any>;
export const areas = ['encoding', 'keys', 'commit', 'journal', 'reducer', 'relay', 'snapshot', 'transition', 'link', 'recovery', 'limits'];

// Strict structural equality: own enumerable keys, undefined-valued keys and byte arrays all count.
export function deepEqual(actual: unknown, expected: unknown, label = 'value'): void {
  const fail = (path: string, detail: string) => {
    throw new Error(label + path + ': ' + detail);
  };
  const walk = (a: unknown, e: unknown, path: string) => {
    if (Object.is(a, e)) return;
    if (typeof a !== 'object' || typeof e !== 'object' || a === null || e === null) {
      fail(path, JSON.stringify(a)?.slice(0, 300) + ' !== ' + JSON.stringify(e)?.slice(0, 300));
      return;
    }
    if (a instanceof Uint8Array || e instanceof Uint8Array) {
      if (!(a instanceof Uint8Array && e instanceof Uint8Array && a.length === e.length && a.every((v, i) => v === e[i]))) {
        fail(path, 'byte arrays differ');
      }
      return;
    }
    if (Array.isArray(a) !== Array.isArray(e) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(e)) fail(path, 'types differ');
    const ak = Object.keys(a);
    const ek = Object.keys(e);
    if (ak.length !== ek.length || ak.some(key => !Object.hasOwn(e, key))) {
      fail(path, 'keys ' + JSON.stringify(ak.sort()) + ' !== ' + JSON.stringify(ek.sort()));
    }
    for (const key of ak) walk((a as Any)[key], (e as Any)[key], path + '.' + key);
  };
  walk(actual, expected, '');
}
function assert(condition: unknown, message = 'assertion failed'): asserts condition {
  if (!condition) throw new Error(message);
}
function equal(actual: unknown, expected: unknown, message = 'value') {
  if (!Object.is(actual, expected)) throw new Error(message + ': ' + String(actual) + ' !== ' + String(expected));
}
function throwsCode(work: () => unknown, code: string) {
  try {
    work();
  } catch (error) {
    if (error instanceof SyncError && error.code === code) return;
    throw error;
  }
  throw new Error('Expected ' + code);
}

const format = 'bleib-sync-vectors/1';
const fixtureText = 'Fictional Test Person maps imaginary stars at example.test.';
const time = 1796342400000;
const undoUntil = time + 10 * 60 * 1000;
const uuid = (n: number) => '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
const claim = (n: number) => as64(Uint8Array.from({ length: 16 }, (_, index) => index ? n : 1));
const seed = (n: number) => as64(new Uint8Array(32).fill(n));
const scope = { account: seed(40), vault: uuid(1) };
const wire: Any = { ...base(scope, 'fixture') };
delete wire.type;
const a1 = { install: uuid(11), epoch: 1 };
const b1 = { install: uuid(12), epoch: 1 };
const a2 = { install: uuid(11), epoch: 2 };
const c2 = { install: uuid(13), epoch: 2 };
const identities = Object.fromEntries(Object.entries({ epoch1: 21, epoch2: 22, wrapA: 31, wrapB: 32, wrapC: 33, classical: 34 }).map(
  ([name, num]) => [name, bech32.encodeFromBytes(name === 'classical' ? 'AGE-SECRET-KEY-' : 'AGE-SECRET-KEY-PQ-',
    from64(seed(num))).toUpperCase()]));
const keyData = { identities, signingSeeds: { a: seed(11), b: seed(12), c: seed(13), recovery1: seed(41), recovery2: seed(42) } };
const hex = (value: string | Uint8Array) => bytesToHex(sha256(typeof value === 'string' ? utf8(value) : value));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

async function keys(data: Any) {
  const signing: Any = {}, publicKeys: Any = {}, recipients: Any = {};
  for (const [name, key] of Object.entries<string>(data.signingSeeds)) {
    publicKeys[name] = (await crypto.subtle.exportKey('jwk', await recoveryPrivate(key, true))).x;
    signing[name] = await recoveryPrivate(key);
  }
  for (const [name, identity] of Object.entries<string>(data.identities)) recipients[name] = await upstreamRecipient(identity);
  const [a, b, c] = ['a', 'b', 'c'].map((name, i) => ({ id: uuid(11 + i), sign: publicKeys[name],
    wrap: recipients['wrap' + name.toUpperCase()], status: 'active' }));
  return { ...data, signing, publicKeys, recipients, a, b, c };
}
const heads = (ids: string[] = []) => [...ids].sort();
function revision(n: number, { memory = 100, parents = [] as string[], generation = [] as string[], privacy = [] as string[],
  text = fixtureText, kind = 'preferences' } = {}): Any {
  return { type: 'revision', id: uuid(1000 + n), memory: uuid(memory), revision: uuid(2000 + n),
    parents: heads(parents), generation: heads(generation), privacy: heads(privacy),
    title: 'Fictional astronomy ' + n, text, kind, time: time + n };
}
const smallOp = revision(1);
// Fixture builders also make deliberately invalid journal headers. Pass a real state for policy cases.
const planAppend = (fields: Any, ops: Any[], identity: string, key: CryptoKey, prior?: Any, now?: number) =>
  planVerifiedAppend(fields, ops, identity, key, prior ?? { ...start({ account: fields.account, vault: fields.vault },
    keyData.signingSeeds.a), pin: fields.parent === null ? null : { epoch: fields.epoch, seq: fields.seq - 1, head: fields.parent } }, now);

const privateNote = revision(54, { memory: 154, kind: 'health' });
function makeReceipt(origin: string, id: number, index: number, previous: string | null, browser = false, details: Any = {}) {
  const { includesPrivate, privateKinds, ...overrides } = details;
  void includesPrivate;
  void privateKinds;
  const kinds = details.kinds ?? ['preferences'];
  const chain = receiptChain({ ...details, kinds });
  return receiptValue({
    origin, chain, receiptId: uuid(7000 + id), index, previous, time, agent: 'Fictional Test Person',
    agentId: 'fictional-agent', destination: 'provider:example.test', destinationBasis: 'observed',
    ...(browser ? { browserSite: 'example.test', browserWrite: 'acknowledge' } : {}),
    provider: 'example.test', model: null, purpose: 'Fictional star charts', kinds,
    grantId: 'fictional-grant', grantIds: ['fictional-grant'], content: fixtureText,
    entries: [{ id: smallOp.memory, version: 1 }], ...overrides,
  } as Any, seed(id));
}
const enablePrivateId = uuid(4101);
const privateReceipt = { type: 'receipt-append', id: uuid(4302), privateSync: enablePrivateId,
  receipt: makeReceipt(a1.install, 41, 1, null, false, { kinds: ['health'], entries: [{ id: privateNote.memory, version: 1 }] }) };
const localReceipt = makeReceipt(a1.install, 43, 1, null, false, {
  kinds: ['working-rules'], workingRules: { tool: 'fictional-tool', count: 1, project: 'Fictional lunar survey' },
});
const redactPrivate = { type: 'receipt-redact', id: uuid(4304), receipts: [privateReceipt.receipt.receiptId] };
const ownerOnlyNote = revision(58, { memory: 158 });
const apply = (ledger: Any[], ops: Any[], author = a1.install) => ledgerFrom(ledger, ops, author);
const dropReceiptText = (receipt: Any) => applyReceiptRedaction(receipt, { reason: 'owner', time: null }).receipt;
const snapshotOp = (index: number) => revision(400 + index, { memory: 500 + index });
const fields = (type: string, author: string, prev: Any, extra: Any = {}): Any => ({ ...base(scope, type), author,
  epoch: prev?.epoch ?? 1, seq: (prev?.seq ?? 0) + 1, parent: prev?.head ?? null, ...extra });
const signedFrame = async (label: string, key: CryptoKey, header: Any, body: Uint8Array) => pack(await attach(label, key, header), body);
const headerSize = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
const storageShape = (frame: Uint8Array, prefix: string) => ({ header: headerSize(frame), body: frame.length - 4 - headerSize(frame),
  frame: frame.length, digest: bytesHash(prefix, frame) });
const ageCases: Record<string, string[]> = {
  'classical-only': ['classical'],
  'mixed-classical-first': ['classical', 'epoch1'],
  'mixed-hybrid-first': ['epoch1', 'classical'],
  'duplicate-hybrid': ['epoch1', 'epoch1'],
};

export function readCctv(bytes: Uint8Array): Cctv {
  let end = -1;
  for (let i = 0; i + 1 < bytes.length; i++) if (bytes[i] === 10 && bytes[i + 1] === 10) {
    end = i;
    break;
  }
  assert(end > 0, 'cctv metadata');
  const info = new TextDecoder().decode(bytes.subarray(0, end)).split('\n');
  assert(/^comment: Fictional/u.test(info[0] ?? ''), 'cctv comment');
  equal(info[1], 'expect: success');
  return { payload: (info[2] ?? '').slice(9), identities: info.slice(3).map(line => line.slice(10)), body: bytes.subarray(end + 2) };
}

type Context = { shared: Any; k: Any; fixtures: Record<string, string>; cctv: Record<string, Cctv> };

async function unpackSet(input: Any, context: Context): Promise<Uint8Array> {
  if (typeof input === 'string') {
    if (context.fixtures[input]) return from64(context.fixtures[input]);
    if (context.cctv[input]) return context.cctv[input].body;
    return from64(input);
  }
  if (input.oversize === 'header') return Uint8Array.of(0, 0, 32, 1);
  if (input.oversize === 'payload') {
    const { header, body } = unpack(await unpackSet(input.source, context));
    const bigger = new Uint8Array(limits[header.type === 'snapshot' ? 'snapshot' : 'commit'] + 1);
    bigger.set(body);
    return pack(header, bigger);
  }
  const { header, body } = unpack(await unpackSet(input.source, context));
  const amended = { ...header, ...input.patch };
  return pack(amended, input.age ? await unpackSet(input.age, context) : body);
}
async function genesisState(context: Context) {
  return (await verifyCommit(start(scope, context.k.a.sign), await unpackSet('genesis', context), context.k.identities.epoch1)).state;
}
const pages: Record<string, string[]> = { genesis: [], linked: ['addition'], a: ['addition', 'commitA'],
  tail: ['addition', 'commitA', 'commitB'], moved: ['moveCommit'], withdrawn: ['privacyWithdraw'],
  privateEnabled: ['privacyWithdraw', 'privacyBackfill'], privateDisabled: ['privacyWithdraw', 'privacyBackfill', 'privacyDisable'],
  revoked: ['addition', 'commitA', 'commitB', 'revoke'], branchFrozen: ['addition', 'additionC', 'branchRevoke'] };
async function stateAt(name: string, context: Context): Promise<Any> {
  const { k } = context;
  if (name === 'empty') return start(scope, k.a.sign);
  if (name === 'rotated') {
    const state = await stateAt('revoked', context);
    const result = await verifyTransition(state, await unpackSet('transition', context), await unpackSet('rotationSnapshot', context),
      await unpackSet('wrapperA2', context), k.a.id, k.identities.wrapA);
    return result.state;
  }
  const list = pages[name];
  assert(list, 'Unknown fixture state ' + name);
  const state = await genesisState(context);
  const frames = await Promise.all(list.map(item => unpackSet(item, context)));
  return (await applyPage(state, frames, k.identities.epoch1)).state;
}

function outcomeSync(work: () => void, expected: Any) {
  let code = null;
  try {
    work();
  } catch (error) {
    if (!(error instanceof SyncError)) throw error;
    code = error.code;
  }
  equal(code, expected, 'policy check');
  return true;
}
function reducerCase(input: Any) {
  let ledger: Any[] = [];
  for (const { author, ops } of input.batches) {
    ledger = apply(ledger, ops, author);
    reduce(ledger);
  }
  const projection = reduce(ledger);
  for (const memory of projection.memories) {
    for (const { kind } of memory.history) {
      const entry = { ...memory.label, kind };
      equal(privateMemory(entry, new Set(projection.privateKinds)), isPrivate(memory.label, kind, projection.privateKinds), 'Private rule');
    }
  }
  if (input.invariants) {
    const { enabled, chains, withdrawn, localOnly } = input.invariants;
    if (enabled !== undefined) equal(projection.privateSync.enabled, enabled);
    if (chains) {
      deepEqual(projection.receiptHeads.map(({ chain, index }) => [chain, index]), chains, 'chains');
      for (const { install, chain } of projection.receiptHeads) {
        const records = projection.activity.map(item => item.receipt)
          .filter(receipt => receipt.origin === install && receipt.chain === chain).sort((a, b) => a.index - b.index);
        equal(verifyReceiptChain(install, chain, records)?.index, records.length);
      }
    }
    if (withdrawn) {
      const row = projection.memories.find(item => item.memory === smallOp.memory);
      assert(row);
      equal(row.status, 'withdrawn');
      equal(row.history.length, 0);
      assert(ledger.filter(({ op }) => op.type === 'revision' && op.memory === smallOp.memory).every(({ op }) =>
        ['title', 'text', 'kind', 'time'].every(field => !Object.hasOwn(op, field))));
      const local = reduce(apply([], [smallOp])).memories[0];
      assert(overlayMemory(local, row).label.sensitive);
    }
    if (localOnly) {
      const local = reduce(apply([], [privateNote]));
      equal(local.memories[0]?.history[0]?.text, privateNote.text);
      assert(!projection.memories.some(item => item.memory === privateNote.memory));
    }
  }
  if (input.policyChecks) {
    const actual = input.policyChecks.map(({ ops, result }: Any) => outcomeSync(() => {
      const proposed = apply(ledger, ops);
      validateSyncBatch(ledger, ops, proposed, a1.install);
    }, result));
    assert(actual.every(Boolean));
  }
  return { projection, disclosure: disclosure(projection, input.providers ?? ['example.test']).map(item => ({
    revision: item.revision.id, label: item.label,
  })) };
}
function property(input: Any) {
  let rng = input.seed >>> 0;
  const next = () => {
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return rng >>> 0;
  };
  const fingerprints = [];
  for (const scenario of input.scenarios) {
    const expected = reducerCase({ batches: scenario.nodes.map((node: Any) => node.batch), policyChecks: scenario.policyChecks,
      invariants: scenario.invariants });
    for (let run = 0; run < input.runs; run++) {
      const remaining = scenario.nodes.map((node: Any, id: number) => ({ ...node, id }));
      const seen = new Set();
      const batches: Any[] = [];
      while (remaining.length) {
        const ready = remaining.filter((node: Any) => node.after.every((id: number) => seen.has(id)));
        assert(ready.length);
        const item = ready[next() % ready.length];
        remaining.splice(remaining.indexOf(item), 1);
        batches.push(item.batch);
        seen.add(item.id);
        if (next() % 3 === 0) batches.push(item.batch);
        if (next() % 4 === 0) batches.push(batches[next() % batches.length]);
      }
      deepEqual(reducerCase({ batches, policyChecks: scenario.policyChecks, invariants: scenario.invariants }), expected,
        'Causal projection diverged at run ' + run);
    }
    fingerprints.push(hash('fixture-property', expected));
  }
  return { seed: input.seed, runs: input.runs * input.scenarios.length, fingerprints };
}
const summary = (state: Any) =>
  ({ pin: state.pin, roster: state.roster.installs.map(({ id, status }: Any) => ({ id, status })), frozen: state.frozen });

async function relayTrace(input: Any, context: Context) {
  const r = new Relay(scope, context.k.a.sign);
  const traces = [];
  const { k, shared } = context;
  const frame = (arg: Any) => unpackSet(arg, context);
  const creds: Any = { a1, b1, a2, c2, none: null };
  for (const step of input.steps) {
    const { call, credential = 'a1', at = time, data } = step;
    const c = creds[credential];
    const request = { ...wire, ...step.wire };
    let work: () => unknown;
    switch (call) {
      case 'append': work = async () => r.append(request, c, await frame(data)); break;
      case 'head': work = () => r.head(request, c); break;
      case 'segments': work = () => r.segments(request, c, data[0], data[1]).map(item => pinOf(unpack(item).header as Any)); break;
      case 'publishSnapshot': work = async () => r.publishSnapshot(request, c, await frame(data)); break;
      case 'downloadSnapshot': work = async () => {
        const digest = bytesHash('snapshot-frame', await frame(data));
        return bytesHash('snapshot-frame', r.downloadSnapshot(request, c, digest));
      }; break;
      case 'confirmSnapshot': work = async () => r.confirmSnapshot(request, c, bytesHash('snapshot-frame', await frame(data))); break;
      case 'prune': work = async () => r.prune(request, c, bytesHash('snapshot-frame', await frame(data.frame ?? data)), data.retireOlder); break;
      case 'revoke': work = async () => r.revoke(request, c, await frame(typeof data === 'string' ? data : 'revoke'), data !== false); break;
      case 'registerLink': work = () => r.registerLink(request, data === 'third' ? shared.thirdRequest :
        data === 'second' ? shared.secondRequest : shared.request, at); break;
      case 'consumeLink': work = async () => {
        if (data === 'second') return r.consumeLink(request, await frame('secondGrant'), await frame('additionC'), shared.secondConsume, at);
        if (data === 'third') return r.consumeLink(request, await frame('thirdGrant'), await frame('thirdAddition'), shared.thirdConsume, at);
        const additions: Any = { 'bad-receiver': 'additionWithoutReceiver', moved: 'additionMoved' };
        return r.consumeLink(request, await frame('grant'), await frame(additions[data] ?? 'addition'),
          data === 'wrong' ? { ...shared.consume, consumeMac: '0'.repeat(64) } : shared.consume, at);
      }; break;
      case 'accountErase': work = () => r.accountErase(data ?? scope); break;
      case 'storage': work = () => ({ frames: r.journal.filter(item => item.frame).length, headers: r.journal.length,
        snapshots: r.snapshots.length, grants: r.links.size, stages: r.rotations.size,
        challenges: r.challenges.size, published: Boolean(r.published) }); break;
      case 'recoveryRead': work = () => r.recoveryRead(request, shared.recoveryProof, at, data); break;
      case 'issueRecovery': work = () => r.issueRecovery(request, shared.challenge.nonce, k.c, at); break;
      case 'prepareRotation': work = async () => r.prepareRotation(request, c, await frame(data),
        data === 'recoveryTransition' ? shared.recoveryProof : null, at); break;
      case 'stageRotation': work = async () => r.stageRotation(request, data.rotation, data.snapshot ? await frame(data.snapshot) : null,
        await Promise.all(data.wrappers.map(frame)), c, data.recovery ? shared.recoveryProof : null, at); break;
      case 'downloadStage': work = async () => {
        const staged = await r.downloadStage(request, data.rotation, c, data.recovery ? shared.recoveryProof : null, at);
        return { snapshot: bytesHash('snapshot-frame', staged.snapshot), wrappers: [...staged.wrappers.keys()].sort() };
      }; break;
      case 'confirmRotation': work = async () => r.confirmRotation(request, data.rotation, bytesHash('snapshot-frame', await frame(data.snapshot)),
        c, data.recovery ? shared.recoveryProof : null, at); break;
      case 'publishRotation': work = async () => {
        const selected = await frame(data);
        return r.publishRotation(request, c, (unpack(selected).header as Any).rotation, selected,
          data === 'recoveryTransition' ? shared.recoveryProof : null, at);
      }; break;
      case 'refresh': work = () => r.refresh(request, c.install); break;
      case 'wrapper': work = () => bytesHash('wrapper-frame', r.transitionWrapper(request, c)); break;
      case 'commitments': work = async () => {
        const begin = pinOf(unpack(await frame(data[0])).header as Any);
        const end = pinOf(unpack(await frame(data[1])).header as Any);
        return r.commitments(request, c, begin, end).headers.map(pinOf);
      }; break;
      case 'erase': work = () => r.erase(request, c, shared.erase, data ?? true); break;
      default: throw new Error('Unknown trace action ' + call);
    }
    const result: Any = await outcome(work);
    if (step.error) equal(result.error, step.error, call);
    else equal(result.result, 'ok', call + ': ' + JSON.stringify(result));
    traces.push({ call, ...result, pin: r.state.pin, frozen: r.state.frozen });
  }
  return traces;
}

async function evaluate(input: Any, context: Context): Promise<unknown> {
  const { k, shared } = context;
  const get = (arg: Any) => unpackSet(arg, context);
  switch (input.kind) {
    case 'encode': return { utf8: bytesToHex(utf8(encode(input.value))), text: encode(input.value) };
    case 'undefined': return encode({ value: undefined });
    case 'decode': return decode(input.text);
    case 'b64': return as64(from64(input.text));
    case 'frame': {
      const parsed = unpack(await get(input.frame));
      return { header: parsed.header, bodyBytes: parsed.body.length };
    }
    case 'keys': {
      const key = await deriveMac(k.identities.epoch1, scope.vault, 1);
      const signature = await sign('journal-commit', k.signing.a, input.data);
      await verifySignature('journal-commit', k.a.sign, signature, input.data);
      const label = structured('epoch-mac-key', { epoch: 1 });
      equal(as64(key), as64(hkdf(sha256, identitySeed(k.identities.epoch1), uuidBytes(scope.vault), utf8(label), 32)), 'HKDF');
      const tag = mac('payload-mac', key, input.data);
      equal(tag, bytesToHex(hmac(sha256, key, utf8(structured('payload-mac', input.data)))), 'HMAC');
      return { publicKeys: k.publicKeys, recipients: k.recipients, seed: as64(identitySeed(k.identities.epoch1)), hkdf: as64(key),
        hmac: tag, signature, hash: hash('journal-head', input.data), domainInput: as64(utf8(structured('journal-commit', input.data))) };
    }
    case 'rfc8032': {
      const key = await recoveryPrivate(input.seed);
      const signature = as64(new Uint8Array(await crypto.subtle.sign('Ed25519', key, new Uint8Array())));
      equal(bytesToHex(from64(signature)), input.expectedHex, 'RFC 8032');
      return signature;
    }
    case 'commit': {
      const frame = await get(input.frame);
      const result = await verifyCommit(await stateAt(input.before, context), frame, k.identities[input.identity ?? 'epoch1']);
      // With sizesOnly the storage shape's header size replaces the header, as in the reference runner.
      const tail: Any = input.sizesOnly ? storageShape(frame, 'append-request') : { projection: result.projection };
      return { ...summary(result.state), header: result.header, ops: input.sizesOnly ? result.ops.length : result.ops, ...tail };
    }
    case 'boundaryCommit': return boundaryCommit(input.recipe, await stateAt('linked', context), k);
    case 'withdraw-reserve': return measureWithdrawBatch(await stateAt('linked', context), k, input.count);
    case 'undo-purge': return exerciseUndoPurge(await stateAt('linked', context), k, input);
    case 'pre-sync-receipts': return checkPreSyncSeam(input.chains);
    case 'local-v1-redaction': {
      const rows = projectLocalV1Receipts([localReceipt, privateReceipt.receipt], [redactPrivate as Any,
        { type: 'purge', id: uuid(7170), memory: smallOp.memory, tombstones: [uuid(7171)], time }]);
      return rows.map(({ receipt, redaction }) => {
        assert(['content', 'purpose', 'salt'].every(field => !Object.hasOwn(receipt, field)));
        if (receipt.chain === 'local') deepEqual(receipt.workingRules, without(localReceipt.workingRules as Any, 'project'));
        equal(verifyReceiptChain(a1.install, receipt.chain, [receipt])?.hash, receipt.hash);
        assert(redaction);
        return { chain: receipt.chain, redaction };
      });
    }
    case 'local-working-rules-redaction': {
      const { record, redact } = input;
      const before = verifyReceiptChain(record.origin, 'local', [record]);
      const [row] = projectLocalV1Receipts([record], [redact]);
      assert(row);
      deepEqual(verifyReceiptChain(record.origin, 'local', [row.receipt]), before);
      deepEqual(row.receipt.workingRules, without(record.workingRules, 'project'));
      throwsCode(() => projectLocalV1Receipts([{ ...record,
        workingRules: { ...record.workingRules, project: 'Forged fictional project' } }], [redact]), 'DIGEST');
      throwsCode(() => verifyReceiptChain(record.origin, 'local', [{ ...record, workingRules: without(record.workingRules, 'project') }]),
        'RECEIPT_CHAIN');
      throwsCode(() => apply([], [{ type: 'receipt-append', id: redact.id, receipt: record }]), 'SHAPE');
      return row;
    }
    case 'receipt-creation': {
      const { entry, privateKinds, ...rest } = input.receipt;
      const record = makeReceipt(a1.install, 47, 1, null, false, {
        ...rest, privateKinds, includesPrivate: entry && isPrivate(entry, entry.kind, privateKinds ?? []),
      });
      equal(record.origin, a1.install);
      equal(verifyReceiptChain(a1.install, record.chain, [record])?.index, 1);
      return record.chain;
    }
    case 'receipt-verify': return verifyReceiptChain(input.origin ?? a1.install, input.chain, input.records);
    case 'unchecked-append': {
      const state = await stateAt(input.before, context);
      const header = fields('commit', k.a.id, state.pin, { op: 2 });
      const payload = { context: hash('payload-context', header), ops: input.ops };
      const key = await deriveMac(k.identities.epoch1, scope.vault, 1);
      const body = await sealAt('payload', k.recipients.epoch1, { ...payload, mac: mac('payload-mac', key, payload) });
      const frame = await signedFrame('journal-commit', k.signing.a, { ...header, bodyHash: bytesHash('payload-body', body) }, body);
      return verifyCommit(state, frame, k.identities.epoch1);
    }
    case 'privacy-plan': {
      const state = await stateAt(input.before, context);
      const ops = input.ops;
      if (input.expectLocal) {
        const refused: Any = await outcome(() => planAppend(fields('commit', k.a.id, state.pin, { op: 2 }),
          ops, k.identities.epoch1, k.signing.a, state));
        equal(refused.error, 'PRIVATE_SYNC_OFF');
        return { pin: state.pin, local: reduce(apply(state.ledger, ops)), remote: reduce(state.ledger) };
      }
      const frame = await planAppend(fields('commit', k.a.id, state.pin, { op: 2 }), ops, k.identities.epoch1, k.signing.a, state);
      const { projection } = await verifyCommit(state, frame, k.identities.epoch1);
      return { memory: projection.memories[0], disclosureCandidates: disclosure(projection, input.providers ?? ['example.test']).length };
    }
    case 'privacy-apply': {
      const local = reduce((await genesisState(context)).ledger).memories[0];
      const verified = await verifyCommit(await genesisState(context), await get('privacyWithdraw'), k.identities.epoch1);
      const remote = verified.projection.memories[0]!;
      return { remote, local: overlayMemory(local, remote), emptyPeer: overlayMemory(undefined, remote) };
    }
    case 'privacy-checkpoint': {
      const genesis = await genesisState(context);
      const head = unpack(await get(input.commit ?? 'privacyWithdraw')).header as Any;
      const headers = [unpack(await get('privacyWithdraw')).header];
      if (input.commit) {
        headers.push(unpack(await get('privacyBackfill')).header);
        if (input.commit === 'privacyDisable') headers.push(head);
      }
      const state = await continuity(genesis, { start: genesis.pin, end: pinOf(head), headers });
      const result = await verifySnapshot(state, await get(input.frame), k.identities.epoch1);
      return { projection: result.projection, ledger: result.state.ledger };
    }
    case 'operationLimit': {
      const state = await stateAt('linked', context);
      const operations = input.test === 'too-many' ?
        Array.from({ length: 65 }, (_, i) => revision(i + 100, { memory: 200 + i })) :
        [revision(1, { text: 'F'.repeat(limits.note + 1) })];
      return planAppend(fields('commit', k.a.id, state.pin, { op: 2 }), operations, k.identities.epoch1, k.signing.a, state);
    }
    case 'sealClassical': {
      const recipient = k.recipients.classical;
      const state = await genesisState(context);
      if (input.ingress === 'payload') return planAppend(fields('genesis', k.a.id, null, { initial: { ...state.roster, epochRecipient: recipient },
        op: 1 }), [smallOp], k.identities.epoch1, k.signing.a);
      if (input.ingress === 'wrapper') return makeWrapper(scope, 1, { ...k.a, wrap: recipient }, k.identities.epoch1, k.recipients.epoch1);
      if (input.ingress === 'link-grant') return makeGrant({ ...shared.transcript,
        request: { ...shared.request, receiver: { ...k.b, wrap: recipient } } }, k.identities.epoch1, k.signing.a, claim(61),
      'Fictional Approver', time);
      if (input.ingress === 'snapshot') return makeSnapshot(state, k.a.id, recipient, k.identities.epoch1, k.signing.a);
      if (input.ingress === 'recovery-kit') return makeKit('en', k.identities.epoch1, { ...shared.kit, recipient });
      throw new Error('Unknown encrypted ingress');
    }
    case 'page': {
      const state = await stateAt(input.before, context);
      const result = await applyPage(state, await Promise.all(input.frames.map(get)), k.identities.epoch1);
      return { ...summary(result.state), projection: result.projection };
    }
    case 'pin': {
      const state = await stateAt(input.before, context);
      const remote = { ...(await stateAt(input.after, context)).pin, ...input.patch };
      if (input.emptyReads !== undefined) checkGap(state.pin, remote, input.emptyReads);
      else checkPin(state.pin, remote, input.authenticated);
      return remote;
    }
    case 'continuity': {
      const startState = await stateAt(input.before, context);
      const headers = await Promise.all(input.frames.map(async (name: string) => unpack(await get(name)).header));
      const end = (await stateAt(input.end, context)).pin;
      return summary(await continuity(startState, { start: startState.pin, end, headers }));
    }
    case 'checkpoint-catchup': {
      const startState = await stateAt(input.before, context);
      const headers = await Promise.all(input.frames.map(async (name: string) => unpack(await get(name)).header));
      const end = (await stateAt('tail', context)).pin;
      const proven = await continuity(startState, { start: startState.pin, end, headers });
      const result = await verifySnapshot(proven, await get('snapshot'), k.identities.epoch1);
      return { pin: result.state.pin, projection: result.projection, accepted: result.state.accepted };
    }
    case 'reducer': return reducerCase(input);
    case 'property': return property(input);
    case 'relay': return relayTrace(input, context);
    case 'snapshot': {
      const state = await stateAt(input.before, context);
      if (input.sizesOnly) state.complete = false;
      const frame = input.recipe ? await makeSnapshot({ ...state,
        ledger: apply([], Array.from({ length: input.recipe }, (_, i) => snapshotOp(i))) },
      k.a.id, k.recipients.epoch1, k.identities.epoch1, k.signing.a) : await get(input.frame);
      const result = await verifySnapshot(state, frame, k.identities[input.identity ?? 'epoch1']);
      const storage = storageShape(frame, 'snapshot-frame');
      return { ...(input.recipe ? without(storage, 'digest') : storage), accepted: result.state.accepted,
        projection: input.sizesOnly ? { memoryCount: result.projection.memories.length,
          hash: hash('fixture-projection', result.projection) } : result.projection };
    }
    case 'transition': {
      const frame = await get(input.frame);
      const snapshot = await get(input.snapshot ?? 'rotationSnapshot');
      const wrapper = await get(input.wrapper ?? 'wrapperA2');
      const install = input.recovery || input.asSecondSurvivor ? k.c : k.a;
      const result = await verifyTransition(await stateAt(input.before, context), frame, snapshot, wrapper, install.id,
        k.identities[input.recovery || input.asSecondSurvivor ? 'wrapC' : 'wrapA']);
      return { ...summary(result.state), projection: result.projection, identity: result.identity };
    }
    case 'wrapper': {
      const state = await stateAt(input.before, context);
      const frame = await get(input.frame);
      const result = await openWrapper(scope, state.pin.epoch, state.roster,
        [{ install: k.a.id, digest: bytesHash('wrapper-frame', frame) }], k.a.id, k.identities[input.identity ?? 'wrapA'], frame);
      return { identity: result, ...storageShape(frame, 'wrapper-frame') };
    }
    case 'link-code': {
      const code = input.code ?? shared.code;
      equal(encodeLinkCode(from64(claim(61))), shared.code, 'link code');
      const value = decodeLinkCode(code);
      const key = await deriveClaimKey(scope, value);
      const info = structured('link-claim-key', scope);
      equal(as64(key), as64(hkdf(sha256, from64(value), uuidBytes(scope.vault), utf8(info), 32)), 'claim key');
      return { claim: value, locator: linkLocator(value), claimKey: as64(key) };
    }
    case 'link-request': {
      const claimValue = input.code ? decodeLinkCode(input.code) : claim(61);
      const relay = new Relay(scope, k.a.sign);
      relay.registerLink(wire, { ...shared.request, ...input.patch }, input.now);
      return openLinkRequest(scope, relay.pendingLink(wire, linkLocator(claimValue)), claimValue, input.now);
    }
    case 'link-random-nonces': {
      const requests = await Promise.all([0, 1].map(() => makeLinkRequest(scope, claim(61), k.b, 'Fictional Receiver', time + 300000)));
      assert(requests[0]!.receiverName.nonce !== requests[1]!.receiverName.nonce, 'distinct nonces');
      for (const request of requests) equal(await openLinkRequest(scope, request, claim(61), time), 'Fictional Receiver');
      return { distinctNonces: true };
    }
    case 'link': {
      const state = await stateAt(input.before ?? 'genesis', context);
      const frame = await get(input.frame);
      const headers = input.ancestry && await Promise.all(input.ancestry.map(async (name: string) => unpack(await get(name)).header));
      const proof = headers && { start: shared.transcript.anchor, end: state.pin, headers };
      const result = await openGrant(state, frame, input.now ?? time, shared.request, input.claim ?? claim(61),
        k.identities[input.identity ?? 'wrapB'], proof);
      return { ...result, ...storageShape(frame, 'link-frame') };
    }
    case 'kit': {
      const en = input.language !== 'de';
      const original: string = input.next ? shared.nextKitEn : en ? shared.kitEn : shared.kitDe;
      let text = original;
      if (input.age || input.identity) {
        const sealed = input.age ? await get(input.age) : from64(original.split('\n')[7] ?? '');
        text = kitText(en ? 'en' : 'de', k.identities[input.identity ?? 'epoch1'], sealed);
      }
      if (input.crlf) text = text.replaceAll('\n', '\r\n');
      if (input.append) text += input.append;
      const { identity, clear } = await openKit(text, { ...(input.next ? shared.nextKit : shared.kit), ...input.trusted });
      return { identity, clear, bytes: utf8(text).length };
    }
    case 'challenge': {
      const state = await stateAt(input.before, context);
      await checkRecovery(state, { ...shared.recoveryProof, ...input.patch }, input.now ?? time, shared.challenge);
      return { hash: challengeHash(shared.challenge), sig: shared.recoveryProof.sig };
    }
    case 'ageRaw': {
      const file = context.cctv[input.file];
      assert(file, 'cctv file');
      const stanzaTypes = new TextDecoder().decode(file.body.subarray(0, 4096)).split('\n')
        .filter(line => line.startsWith('-> ')).map(line => line.split(' ')[1]);
      const name: string = input.file.slice(0, -7);
      deepEqual(stanzaTypes, (ageCases[name] ?? ['epoch1']).map(key => key === 'classical' ? 'X25519' : 'mlkem768x25519'), 'stanzas');
      for (const identity of file.identities) {
        const decrypter = new Decrypter();
        decrypter.addIdentity(identity);
        equal(hex(await decrypter.decrypt(file.body)), file.payload, 'cctv payload');
      }
      return { payload: file.payload, decryptions: file.identities.length };
    }
    default: throw new Error('Unknown case type ' + input.kind);
  }
}
async function outcome(work: () => unknown) {
  try {
    return { result: 'ok', state: await work() };
  } catch (error) {
    if (!(error instanceof SyncError)) throw error;
    return { result: 'reject', error: error.code, ...(error.detail === undefined ? {} : { state: error.detail }) };
  }
}

async function boundaryCommit(recipe: string, state: Any, k: Any) {
  const maxNote = revision(5, { memory: 104, text: '\u0000'.repeat(limits.note) });
  const ops = [maxNote];
  const header = fields('commit', k.a.id, state.pin, { op: 2 });
  if (recipe === 'max-commit') {
    ops.push(revision(105, { memory: 105, text: 'F'.repeat(limits.note) }), revision(106, { memory: 106, text: '' }));
    const baseline = utf8(encode({ context: '0'.repeat(64), ops, mac: '0'.repeat(64) })).length;
    // One hybrid stanza and 16 64-KiB age payload chunks at this boundary.
    const overhead = 1659 + 15 * 16;
    ops[2].text = 'F'.repeat(limits.commit - overhead - baseline);
  } else equal(recipe, 'max-note');
  const frame = await planAppend(header, ops, k.identities.epoch1, k.signing.a, state);
  const opened = await verifyCommit(state, frame, k.identities.epoch1);
  deepEqual(opened.ops, ops, 'boundary ops');
  const size = without(storageShape(frame, 'append-request'), 'digest');
  if (recipe === 'max-commit') equal(size.body, limits.commit, 'max commit body');
  return { ...size, operations: ops.length };
}

async function measureWithdrawBatch(state: Any, k: Any, count: number) {
  const memories = Array.from({ length: count }, (_, i) => snapshotOp(i));
  const baseline = await planAppend(fields('commit', k.a.id, state.pin, { op: 2 }), memories, k.identities.epoch1, k.signing.a, state);
  const { state: prior } = await verifyCommit(state, baseline, k.identities.epoch1);
  const ops = memories.map(({ memory, revision: head }, index) => ({ type: 'withdraw', id: uuid(5100 + index), memory, heads: [head] }));
  const frame = await planAppend(fields('commit', k.a.id, prior.pin, { op: 3 }), ops, k.identities.epoch1, k.signing.a, prior);
  const opened = await verifyCommit(prior, frame, k.identities.epoch1);
  deepEqual(opened.ops, ops, 'withdraw ops');
  equal(opened.projection.memories.filter(row => row.status === 'withdrawn').length, count);
  const { header, body } = without(storageShape(frame, 'append-request'), 'digest');
  assert(body <= limits.ingressReserveBytes, 'withdraw reserve');
  return { header, body, frame: frame.length, operations: count };
}

async function exerciseUndoPurge(state: Any, k: Any, { action, author = 'a', clock, display, restoreFirst = false }: Any) {
  const { memory, revision: head } = smallOp;
  const deletion = { type: 'delete', id: uuid(7100), memory, tombstone: uuid(7101), revisions: [head], undoUntil };
  const append = async (prior: Any, ops: Any[], who: string, op: number, now: number) => {
    const frame = await planAppend(fields('commit', k[who].id, prior.pin, { op }), ops, k.identities.epoch1, k.signing[who], prior, now);
    return verifyCommit(prior, frame, k.identities.epoch1);
  };
  const deleted = await append(state, [deletion], 'a', 2, time);
  equal((deleted.ops[0] as Any).undoUntil, undoUntil);
  equal(deleted.projection.memories[0]?.status, 'deleted');
  if (action === 'delete') return { undoUntil, status: 'deleted' };
  const restore = { type: 'restore', id: uuid(7102), memory, tombstones: [deletion.tombstone],
    revision: uuid(7103), source: head, previous: [], privacy: [] };
  const restored = action === 'restore' || restoreFirst ? await append(deleted.state, [restore], 'a', 3, undoUntil - 1) : null;
  if (action === 'restore') {
    equal(restored?.projection.memories[0]?.status, 'active');
    return { undoUntil, restoredAt: undoUntil - 1, status: 'active' };
  }
  const purge = { type: 'purge', id: uuid(7104), memory, tombstones: [deletion.tombstone],
    ...(display === undefined ? {} : { time: undoUntil + display }) };
  const purged = await append(restored?.state ?? deleted.state, [purge], author,
    author === 'a' ? (restored ? 4 : 3) : 1, undoUntil + clock);
  equal(purged.projection.memories[0]?.status, 'purged');
  return { undoUntil, author: k[author].id, status: 'purged' };
}

function checkPreSyncSeam(chains: Any[]) {
  const notice = 'from before sync; the text stays on this device';
  return chains.map(chain => {
    const body = {
      ...(chain === null ? {} : { chain }),
      receipt_id: uuid(7160), time: new Date(time).toISOString(),
      agent: 'Fictional Test Person', agent_id: 'fictional-agent', destination: 'example.test', destination_basis: 'declared',
      provider: null, model: null, purpose: 'Fictional star charts', kinds: ['preferences'],
      grant_id: 'fictional-grant', grant_ids: ['fictional-grant'], content: fixtureText, content_digest: hex(fixtureText),
      outbound_digest: hex('Fictional released payload'),
      working_rules: { tool: 'fictional-tool', project: 'Fictional lunar survey', count: 1 },
      entries: [{ id: 'release-wallet-entry', version: 1 }], prev_hash: null,
    };
    const record: Any = { ...body, hash: hex(canonical(body)) };
    const releaseChain = chain ?? 'device';
    const resolve = ({ id, version }: Any) => id === 'release-wallet-entry' && version === 1 ? smallOp.memory : undefined;
    const view: Any = projectPreSyncReceipts([record], releaseChain, new Set([smallOp.memory]), resolve, true);
    assert(view.valid, 'pre-sync chain valid');
    deepEqual(view.activity[0], { receipt: record, redaction: null, notice }, 'pre-sync activity');
    equal(view.export.receipts[0].notice, notice);
    equal(view.export.receipts[0].content, record.content);
    equal(view.export.receipts[0].purpose, record.purpose);
    deepEqual(view.export.receipts[0].working_rules, record.working_rules, 'working rules');
    deepEqual(view.export.receipts[0].evidence.outbound_payload_digest, { algorithm: 'sha-256', hex: record.outbound_digest }, 'outbound');
    equal(view.export.receipts[0].evidence.receipt_hash, record.hash);
    assert(!validReceiptChain([{ ...record, content: '', purpose: '' }], releaseChain), 'emptied text fails release check');
    const defaultView: Any = projectPreSyncReceipts([record], releaseChain, new Set([smallOp.memory]), resolve);
    equal(defaultView.export.receipts[0].notice, notice);
    assert(!Object.hasOwn(defaultView.export.receipts[0], 'content'));
    const unaffected: Any = projectPreSyncReceipts([record], releaseChain, new Set(), resolve, true);
    assert(!Object.hasOwn(unaffected.export.receipts[0], 'notice'));
    assert(!Object.hasOwn(unaffected.activity[0], 'notice'));
    return { chain, valid: view.valid, notice };
  });
}

export type VectorCounts = { passed: number; traces: number; runs: number };

// Replays every case, then checks the cross-case invariants from the reviewed runner.
export async function verifyVectors(files: Corpus, cctv: Record<string, Cctv>, log: (line: string) => void = () => undefined):
  Promise<VectorCounts> {
  const shared = files.keys.cases.find((item: Any) => item.id === 'fixture-index').input;
  const k = await keys(files.keys.keys);
  const context: Context = { shared, k, fixtures: shared.frames, cctv };
  let passed = 0;
  let traces = 0;
  let runs = 0;
  for (const area of areas) {
    const file = files[area];
    equal(file.format, format, area + ' format');
    equal(file.suite, suite, area + ' suite');
    equal(file.test_only, true, area + ' test_only');
    deepEqual(file.keys, keyData, area + ' keys');
    assert(file.cases.length, area + ' cases');
    const ids = new Set();
    for (const test of file.cases) {
      assert(!ids.has(test.id), 'Duplicate case ' + test.id);
      ids.add(test.id);
      if (test.input.kind === 'fixture-index') {
        deepEqual(test.expect, { result: 'ok', state: { frames: Object.keys(context.fixtures).sort() } }, 'fixture-index');
      } else {
        const actual: Any = await outcome(() => evaluate(test.input, context));
        deepEqual(actual, test.expect, area + '/' + test.id);
        if (test.input.kind === 'relay') traces += actual.state.length;
        if (test.input.kind === 'property') runs += actual.state.runs;
      }
      passed++;
      log('PASS ' + area + '/' + test.id + (test.expect.error ? ' (' + test.expect.error + ')' : ''));
    }
  }
  crossChecks(files);
  log('Passed ' + passed + ' cases, ' + traces + ' relay steps, and ' + runs + ' seeded causal permutations.');
  return { passed, traces, runs };
}

function crossChecks(files: Corpus) {
  const get = (area: string, id: string): Any => files[area].cases.find((item: Any) => item.id === id).expect.state;
  const memory = (id: string) => get('reducer', id).projection.memories[0];
  deepEqual(memory('delete-then-edit'), memory('edit-then-delete'), 'delete and edit commute');
  equal(memory('sibling').status, 'conflict');
  equal(get('reducer', 'sibling').disclosure.length, 0);
  equal(memory('resolution').heads.length, 1);
  equal(memory('restore').status, 'active');
  equal(memory('partial-restore').status, 'deleted');
  equal(memory('purge').history.length, 0);
  equal(memory('purge').tombstones.length, 1);
  for (const id of ['provider-unmapped', 'provider-empty-intersection']) {
    const row = get('reducer', id);
    equal(row.memory.status, 'active');
    equal(row.memory.label.ownerOnly, false);
    equal(row.memory.label.sensitive, false);
    equal(row.disclosureCandidates, 0);
  }
  const restricted = get('reducer', 'owner-only-restrict-withdraw').memory;
  equal(restricted.status, 'withdrawn');
  equal(restricted.label.ownerOnly, true);
  equal(restricted.label.sensitive, false);
  const ownerSave = get('reducer', 'owner-only-save-local');
  assert(ownerSave.local.memories.some((row: Any) => row.memory === ownerOnlyNote.memory && row.label.ownerOnly));
  assert(!ownerSave.remote.memories.some((row: Any) => row.memory === ownerOnlyNote.memory));
  for (const id of ['tap-receipt-private', 'owner-only-receipt-private', 'private-kind-receipt', 'sensitive-kinds-receipt']) {
    equal(get('reducer', id), 'private', id);
  }
  equal(get('reducer', 'working-rules-receipt'), 'local');
  assert(get('limits', 'withdraw-reserve-50').body <= limits.ingressReserveBytes);
  equal(get('limits', 'exact-1mib-ciphertext').body, 1048576);
  deepEqual(get('snapshot', 'restore-compacted').projection, get('snapshot', 'checkpoint').projection, 'restore-compacted');
  const skeleton = get('snapshot', 'withdrawn-skeleton');
  equal(skeleton.projection.memories[0].status, 'withdrawn');
  assert(skeleton.ledger.filter(({ op }: Any) => op.type === 'revision').every(({ op }: Any) =>
    ['title', 'text', 'kind', 'time'].every(field => !Object.hasOwn(op, field))));
  const locallyKept = get('reducer', 'withdraw-keeps-local-copy');
  equal(locallyKept.local.history[0].text, fixtureText);
  assert(locallyKept.local.label.sensitive);
  equal(locallyKept.emptyPeer.history.length, 0);
  const saved = get('reducer', 'private-save-local');
  assert(saved.local.memories.some((item: Any) => item.memory === privateNote.memory));
  assert(!saved.remote.memories.some((item: Any) => item.memory === privateNote.memory));
  equal(memory('enable-then-backfill').history[0].text, fixtureText);
  equal(memory('loosen-then-backfill').label.sensitive, false);
  equal(get('reducer', 'concurrent-disable-wins').projection.privateSync.enabled, false);
  deepEqual(get('reducer', 'private-receipt-backfill').projection.receiptHeads.map(({ chain, index }: Any) => [chain, index]),
    [['everyday', 1], ['private', 2]], 'backfill heads');
  equal(get('reducer', 'private-receipts-withheld').projection.activity.length, 1);
  equal(get('reducer', 'private-receipts-rebackfill').projection.receiptHeads[0].index, 1);
  for (const id of ['receipt-redaction', 'purge-redacts-receipt']) {
    const row = get('reducer', id).projection.activity[0];
    assert(['content', 'purpose', 'salt'].every(field => !Object.hasOwn(row.receipt, field)), id);
  }
  deepEqual(get('reducer', 'receipt-redaction').projection.activity[0].redaction, { reason: 'owner', time }, 'owner redaction');
  deepEqual(get('reducer', 'purge-redacts-receipt').projection.activity[0].redaction, { reason: 'purge', time: time + 1 }, 'purge redaction');
  deepEqual(get('reducer', 'private-receipts-rebackfill').projection.activity[0].redaction, { reason: 'owner', time: null }, 'rebackfill');
  const outboundCase = files.reducer.cases.find((item: Any) => item.id === 'receipt-outbound-redaction');
  const { receipt: outbound } = outboundCase.input.batches[0].ops[0];
  const { receipt: redactedOutbound } = outboundCase.expect.state.projection.activity[0];
  deepEqual(verifyReceiptChain(outbound.origin, 'everyday', [outbound]), verifyReceiptChain(outbound.origin, 'everyday', [redactedOutbound]),
    'outbound chain');
  deepEqual(redactedOutbound, dropReceiptText(outbound), 'redacted outbound');
  assert(!Object.hasOwn(outbound, 'observedOutboundHex'));
  assert(!Object.hasOwn(outbound, 'outbound_digest'));
  const evidence: Any = exportV1ReceiptEvidence(outbound);
  const outboundEvidence = evidence.outbound_payload_digest;
  equal(outboundEvidence.label, 'receipt-outbound');
  equal(outboundEvidence.hex, hex(concat(utf8('bleib-sync/1 receipt-outbound\n'), from64(evidence.salt),
    utf8(JSON.stringify(outboundCase.input.observedOutboundHex)))), 'outbound digest');
  const redactedEvidence = exportV1ReceiptEvidence(redactedOutbound);
  assert(!Object.hasOwn(redactedEvidence, 'salt'));
  deepEqual(redactedEvidence.outbound_payload_digest, outboundEvidence, 'redacted evidence');
  const off = get('snapshot', 'private-disabled-checkpoint');
  assert(off.ledger.every(({ op }: Any) => !op.privateSync && op.receipt?.chain !== 'private'));
  equal(off.projection.receiptHeads[0].chain, 'everyday');
  assert(['content', 'purpose', 'salt'].every(field => !Object.hasOwn(off.projection.activity[0].receipt, field)));
  equal(get('reducer', 'everyday-verifies-alone').index, 2);
  deepEqual(get('relay', 'privacy-compaction').filter((step: Any) => step.call === 'storage').map((step: Any) => step.state.frames), [4, 0],
    'privacy compaction');
  assert(get('relay', 'account-erase').filter((step: Any) => step.call === 'storage').at(-1).state.frames === 0);
  const retries = get('relay', 'stale-rebase-lost-ack-compaction').filter((step: Any) =>
    step.call === 'append' && step.result === 'ok' && step.state.seq === 3);
  equal(retries.length, 3);
  deepEqual(retries[0].state, retries[2].state, 'retries');
  const rotated = get('transition', 'survivor');
  equal(rotated.pin.epoch, 2);
  equal(rotated.pin.seq, get('snapshot', 'checkpoint').accepted.at(-1).result.seq + 2);
}
