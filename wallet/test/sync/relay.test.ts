import { describe, expect, it } from 'vitest';
import { as64, pack, protocol, suite, unpack } from '../../src/sync/codec.js';
import { attach, bytesHash } from '../../src/sync/crypto.js';
import {
  linkAdditionFields, makeConsume, makeGrant, makeLinkRequest, signLinkAddition,
} from '../../src/sync/link.js';
import { applyPage, base, continuity, makeSnapshot, rosterHash, verifySnapshot } from '../../src/sync/ops.js';
import { challengeHash, proveRecovery, recoveryPrivate } from '../../src/sync/recovery.js';
import { makeWrapper, verifyTransition } from '../../src/sync/transition.js';
import type { Install, JournalState, Pin, RecoveryProof, Withdraw } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';
import { Relay } from './support/relay-model.js';
import { append, codeOf, genesis, revision, revoke, time, uuid, world, type World } from './support/world.js';

const claim = as64(Uint8Array.from({ length: 16 }, (_, index) => index ? 61 : 1));

async function hosted() {
  const w = await world();
  const relay = new Relay(w.scope, w.a.sign);
  const wire = { v: protocol, suite, ...w.scope };
  const as = (install: Install, epoch = 1) => ({ install: install.id, epoch });
  const first = await genesis(w);
  await relay.append(wire, as(w.a), first.frame);
  return { w, relay, wire, as, state: first.state, genesisFrame: first.frame };
}

type Hosted = Awaited<ReturnType<typeof hosted>>;

// Links install b through the relay and returns the client state after the countersigned addition.
async function linkB({ w, relay, wire }: Hosted, state: JournalState) {
  const request = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', time + 300000);
  relay.registerLink(wire, request, time);
  const grant = await makeGrant({ request, anchor: state.pin!, rosterHash: rosterHash(state.roster!), author: w.a.id,
    approverKey: w.a.sign, recipient: w.recipients.epoch1 }, w.identities.epoch1, w.signing.a, claim, 'Fictional Approver', time);
  const consume = await makeConsume(request, claim, bytesHash('link-frame', grant), w.signing.b);
  const frame = await signLinkAddition(await linkAdditionFields(state, grant, time, claim), w.signing.b, w.signing.a);
  await relay.consumeLink(wire, grant, frame, consume, time);
  return (await applyPage(state, [frame], w.identities.epoch1)).state;
}

// Builds a signed transition with its rotation snapshot and one wrapper per successor.
async function rotation(w: World, state: JournalState, mode: 'survivor' | 'recovery', successors: Install[],
  author: Install, signer: CryptoKey, proof?: RecoveryProof) {
  const pin = state.pin!;
  const snapshot = await makeSnapshot(state, author.id, w.recipients.epoch2, w.identities.epoch2,
    w.signing[author.id === w.c.id ? 'c' : 'a'], 2);
  const wrappers = await Promise.all(successors.map(install => makeWrapper(w.scope, 2, install, w.identities.epoch2, w.recipients.epoch2)));
  const next = { installs: successors, recovery: w.publicKeys.recovery2, epochRecipient: w.recipients.epoch2 };
  const header = { ...base(w.scope, 'transition'), author: author.id, epoch: 2, seq: pin.seq + 1, parent: pin.head,
    rotation: uuid(9001), mode, frozen: pin, rosterHash: rosterHash(next), nextRecipient: w.recipients.epoch2,
    nextRecovery: w.publicKeys.recovery2, replacement: mode === 'recovery' ? author : null,
    challenge: proof ? challengeHash(proof.challenge) : null, snapshot: bytesHash('snapshot-frame', snapshot),
    wrappers: successors.map((install, index) => ({ install: install.id, digest: bytesHash('wrapper-frame', wrappers[index]!) })) };
  const frame = pack(await attach('journal-transition', signer, header));
  return { frame, snapshot, wrappers, rotation: header.rotation, digest: header.snapshot };
}

describe('bleib-sync/1 relay model', () => {
  it('gates version, scope and credentials and replays appends idempotently', async () => {
    const { w, relay, wire, as, state, genesisFrame } = await hosted();
    expect(relay.head(wire, as(w.a))).toMatchObject({ pin: state.pin, snapshot: null, frozen: false });
    expect(await codeOf(() => relay.head({ ...wire, v: 'bleib-sync/2' }, as(w.a)))).toBe('UPDATE_REQUIRED');
    expect(await codeOf(() => relay.head({ ...wire, account: fixedSeed(41) }, as(w.a)))).toBe('ACCOUNT');
    expect(await codeOf(() => relay.head(wire, as(w.b)))).toBe('MEMBER');
    expect(await codeOf(() => relay.head(wire, as(w.a, 2)))).toBe('EPOCH');
    expect(await relay.append(wire, as(w.a), genesisFrame)).toEqual(state.pin);
    const second = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    expect(await relay.append(wire, as(w.a), second.frame)).toEqual(second.state.pin);
    expect(await relay.append(wire, as(w.a), second.frame)).toEqual(second.state.pin);
    const changed = await append(w, state, [revision(3, { parents: [revision(1).revision] })]);
    expect(await codeOf(() => relay.append(wire, as(w.a), changed.frame))).toBe('COUNTER_REUSED');
    expect(relay.segments(wire, as(w.a), 0, 32)).toEqual([genesisFrame, second.frame]);
    expect(await codeOf(() => relay.segments(wire, as(w.a), 0, 33))).toBe('PAGE_LIMIT');
    expect(relay.commitments(wire, as(w.a), state.pin, second.state.pin).headers).toEqual([unpack(second.frame).header]);
  });

  it('compacts withdrawn history behind a confirmed snapshot', async () => {
    const { w, relay, wire, as, state } = await hosted();
    const withdraw: Withdraw = { type: 'withdraw', id: uuid(3301), memory: uuid(100), heads: [revision(1).revision] };
    const withdrawn = await append(w, state, [withdraw]);
    await relay.append(wire, as(w.a), withdrawn.frame);
    const snapshot = await makeSnapshot(withdrawn.state, w.a.id, w.recipients.epoch1, w.identities.epoch1, w.signing.a);
    const digest = await relay.publishSnapshot(wire, as(w.a), snapshot);
    expect(relay.head(wire, as(w.a)).snapshot).toBe(digest);
    expect(await codeOf(() => relay.prune(wire, as(w.a), digest))).toBe('SNAPSHOT_UNCONFIRMED');
    expect(await codeOf(() => relay.confirmSnapshot(wire, as(w.a), digest))).toBe('SNAPSHOT_UNCONFIRMED');
    relay.downloadSnapshot(wire, as(w.a), digest);
    expect(relay.confirmSnapshot(wire, as(w.a), digest)).toEqual(withdrawn.state.pin);
    relay.prune(wire, as(w.a), digest, true);
    expect(await codeOf(() => relay.segments(wire, as(w.a), 0, 4))).toBe('PRUNED');
    expect(relay.segments(wire, as(w.a), 2, 4)).toEqual([]);

    // A device behind the anchor catches up from authenticated headers and the skeleton checkpoint.
    const proof = relay.commitments(wire, as(w.a), state.pin, withdrawn.state.pin);
    const control = await continuity(state, proof);
    const hydrated = await verifySnapshot(control, relay.downloadSnapshot(wire, as(w.a), digest), w.identities.epoch1);
    expect(hydrated.projection.memories[0]).toMatchObject({ status: 'withdrawn', history: [] });
    expect(hydrated.state.ledger.find(item => item.op.id === revision(1).id)?.op).not.toHaveProperty('text');
  });

  it('consumes a link once at a moved head', async () => {
    const { w, relay, wire, as, state } = await hosted();
    const request = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', time + 300000);
    const locator = relay.registerLink(wire, request, time);
    expect(relay.pendingLink(wire, locator)).toEqual(request);
    expect(await codeOf(() => relay.registerLink(wire, request, time))).toBe('LINK_CONSUMED');
    expect(await codeOf(() => relay.pendingLink(wire, '0'.repeat(64)))).toBe('LINK_UNKNOWN');
    const transcript = { request, anchor: state.pin!, rosterHash: rosterHash(state.roster!), author: w.a.id,
      approverKey: w.a.sign, recipient: w.recipients.epoch1 };
    const grant = await makeGrant(transcript, w.identities.epoch1, w.signing.a, claim, 'Fictional Approver', time);
    const moved = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    await relay.append(wire, as(w.a), moved.frame);
    const ancestry = relay.proof(state.pin!, moved.state.pin!);
    const consume = await makeConsume(request, claim, bytesHash('link-frame', grant), w.signing.b);
    const stale = await signLinkAddition({ ...await linkAdditionFields(moved.state, grant, time, claim, ancestry),
      seq: 2, parent: state.pin!.head }, w.signing.b, w.signing.a);
    expect(await codeOf(() => relay.consumeLink(wire, grant, stale, consume, time))).toBe('STALE_HEAD');
    const frame = await signLinkAddition(await linkAdditionFields(moved.state, grant, time, claim, ancestry), w.signing.b, w.signing.a);
    const pin = await relay.consumeLink(wire, grant, frame, consume, time);
    expect(pin?.seq).toBe(3);
    expect(relay.state.roster?.installs.map(install => install.id)).toEqual([w.a.id, w.b.id]);
    expect(await codeOf(() => relay.consumeLink(wire, grant, frame, consume, time))).toBe('LINK_CONSUMED');
    expect(relay.head(wire, as(w.b)).pin).toEqual(pin);
  });

  it('rotates to a new epoch after a survivor revocation', async () => {
    const h = await hosted();
    const { w, relay, wire, as } = h;
    const linked = await linkB(h, h.state);
    const revoked = await revoke(w, linked, w.b.id);
    expect(await codeOf(() => relay.revoke(wire, as(w.a), revoked.frame, false))).toBe('OWNER_AUTH');
    await relay.revoke(wire, as(w.a), revoked.frame, true);
    expect(relay.head(wire, as(w.a)).frozen).toBe(true);
    expect(await codeOf(() => relay.registerLink(wire, {}, time))).toBe('FROZEN');

    const r = await rotation(w, revoked.state, 'survivor', [w.a], w.a, w.signing.a);
    expect(await codeOf(() => relay.prepareRotation(wire, as(w.b), r.frame, null, time))).toBe('REVOKED');
    expect((await relay.prepareRotation(wire, as(w.a), r.frame, null, time))?.epoch).toBe(2);
    expect(await codeOf(() => relay.confirmRotation(wire, r.rotation, r.digest, as(w.a), null, time))).toBe('ROTATION_STAGE');
    expect(await relay.stageRotation(wire, r.rotation, r.snapshot, r.wrappers, as(w.a), null, time)).toEqual({ snapshot: true, wrappers: 1 });
    await relay.downloadStage(wire, r.rotation, as(w.a), null, time);
    expect(await codeOf(() => relay.publishRotation(wire, as(w.a), r.rotation, r.frame, null, time))).toBe('ROTATION_STAGE');
    await relay.confirmRotation(wire, r.rotation, r.digest, as(w.a), null, time);
    const pin = await relay.publishRotation(wire, as(w.a), r.rotation, r.frame, null, time);
    expect(pin).toMatchObject({ epoch: 2, seq: revoked.state.pin!.seq + 1 });
    expect(await relay.publishRotation(wire, as(w.a, 2), r.rotation, r.frame, null, time)).toEqual(pin);
    expect(relay.head(wire, as(w.a, 2))).toMatchObject({ frozen: false, snapshot: r.digest });
    expect(await codeOf(() => relay.head(wire, as(w.a)))).toBe('EPOCH');

    const wrapper = relay.transitionWrapper(wire, as(w.a, 2));
    const result = await verifyTransition(revoked.state, r.frame, r.snapshot, wrapper, w.a.id, w.identities.wrapA);
    expect(result.identity).toBe(w.identities.epoch2);
    expect(result.state).toMatchObject({ pin, frozen: false, complete: true });
    expect(result.state.roster).toEqual({ installs: [w.a], recovery: w.publicKeys.recovery2, epochRecipient: w.recipients.epoch2 });
    const next = await append({ ...w, identities: { ...w.identities, epoch1: w.identities.epoch2 } }, result.state,
      [revision(2, { parents: [revision(1).revision] })]);
    expect(next.state.pin).toMatchObject({ epoch: 2, seq: pin!.seq + 1 });
  });

  it('recovers with the kit key and a pending challenge', async () => {
    const { w, relay, wire, state } = await hosted();
    const challenge = relay.issueRecovery(wire, fixedSeed(50), w.c, time);
    const proof = await proveRecovery(challenge, await recoveryPrivate(w.seeds.recovery1));
    expect(await relay.recoveryRead(wire, proof, time, { type: 'head' })).toEqual({ pin: state.pin, snapshot: null });
    const forged = await proveRecovery(challenge, await recoveryPrivate(w.seeds.recovery2));
    expect(await codeOf(() => relay.recoveryRead(wire, forged, time, { type: 'head' }))).toBe('SIGNATURE');
    expect(await codeOf(() => relay.issueRecovery(wire, fixedSeed(50), w.c, time))).toBe('RECOVERY_CHALLENGE');

    const recoveryKey = await recoveryPrivate(w.seeds.recovery1);
    const r = await rotation(w, state, 'recovery', [w.c], w.c, recoveryKey, proof);
    expect(await codeOf(() => relay.prepareRotation(wire, null, r.frame, forged, time))).toBe('SIGNATURE');
    await relay.prepareRotation(wire, null, r.frame, proof, time);
    await relay.stageRotation(wire, r.rotation, r.snapshot, r.wrappers, null, proof, time);
    await relay.downloadStage(wire, r.rotation, null, proof, time);
    await relay.confirmRotation(wire, r.rotation, r.digest, null, proof, time);
    const pin = await relay.publishRotation(wire, null, r.rotation, r.frame, proof, time);
    expect(pin?.epoch).toBe(2);
    expect(relay.state.roster?.installs).toEqual([w.c]);
    expect(await codeOf(() => relay.head(wire, { install: w.a.id, epoch: 2 }))).toBe('MEMBER');
    const result = await verifyTransition(state, r.frame, r.snapshot, relay.transitionWrapper(wire, { install: w.c.id, epoch: 2 }),
      w.c.id, w.identities.wrapC);
    expect(result.identity).toBe(w.identities.epoch2);
    expect(result.state.roster?.recovery).toBe(w.publicKeys.recovery2);
  });

  it('erases by install with step-up or by the account', async () => {
    const { w, relay, wire, as, state } = await hosted();
    const request = (anchor: Pin, key = w.signing.a) =>
      attach('erase-signature', key, { ...base(w.scope, 'erase' as const), anchor, author: w.a.id });
    expect(await codeOf(async () => relay.erase(wire, as(w.a), await request(state.pin!), false))).toBe('OWNER_AUTH');
    expect(await codeOf(async () => relay.erase(wire, as(w.a), await request({ ...state.pin!, seq: 2 }), true))).toBe('STALE_HEAD');
    expect(await codeOf(async () => relay.erase(wire, as(w.a), await request(state.pin!, w.signing.b), true))).toBe('SIGNATURE');
    expect(await relay.erase(wire, as(w.a), await request(state.pin!), true)).toBe(true);
    expect(await codeOf(() => relay.head(wire, as(w.a)))).toBe('ERASED');
    expect(relay.journal).toEqual([]);

    const other = await hosted();
    expect(await codeOf(() => other.relay.accountErase({ ...w.scope, vault: uuid(2) }))).toBe('VAULT');
    expect(await other.relay.accountErase(w.scope)).toBe(true);
    expect(await codeOf(() => other.relay.segments(other.wire, other.as(w.a), 0, 1))).toBe('ERASED');
  });
});
