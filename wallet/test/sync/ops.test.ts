import { describe, expect, it } from 'vitest';
import { pack, unpack } from '../../src/sync/codec.js';
import {
  applyPage, checkGap, checkPin, continuity, makeSnapshot, planAppend, signMembership, start, verifyCommit, verifySnapshot,
} from '../../src/sync/ops.js';
import { attach, bytesHash } from '../../src/sync/crypto.js';
import { reduce } from '../../src/sync/reducer.js';
import type { Delete, JournalState, Purge, Restore } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';
import { addition, append, codeOf, fields, genesis, revision, revoke, time, uuid, world } from './support/world.js';

const flip = (frame: Uint8Array, index = frame.length - 1) => {
  const copy = frame.slice();
  copy[index] = (copy[index] ?? 0) ^ 1;
  return copy;
};

describe('bleib-sync/1 journal operations', () => {
  it('plans and verifies a genesis commit', async () => {
    const w = await world();
    const { state } = await genesis(w);
    expect(state.pin).toMatchObject({ epoch: 1, seq: 1 });
    expect(state.roster).toEqual(w.roster);
    expect(state.counters).toEqual([{ install: w.a.id, op: 1, result: state.pin }]);
    expect(reduce(state.ledger).memories.map(memory => memory.status)).toEqual(['active']);
  });

  it('checks scope, signer, epoch identity, ciphertext and sequence in order', async () => {
    const w = await world();
    const { frame, state } = await genesis(w);
    const fresh = start(w.scope, w.a.sign);
    expect(await codeOf(() => verifyCommit(start({ ...w.scope, account: fixedSeed(41) }, w.a.sign), frame, w.identities.epoch1))).toBe('ACCOUNT');
    expect(await codeOf(() => verifyCommit(start({ ...w.scope, vault: uuid(2) }, w.a.sign), frame, w.identities.epoch1))).toBe('VAULT');
    expect(await codeOf(() => verifyCommit(start(w.scope, w.b.sign), frame, w.identities.epoch1))).toBe('SIGNATURE');
    expect(await codeOf(() => verifyCommit(fresh, frame, w.identities.epoch2))).toBe('DECRYPT');
    expect(await codeOf(() => verifyCommit(fresh, flip(frame), w.identities.epoch1))).toBe('DECRYPT');
    const { header, body } = unpack(frame);
    expect(await codeOf(() => verifyCommit(fresh, pack({ ...header, op: 2 } as typeof header, body), w.identities.epoch1))).toBe('SIGNATURE');
    expect(await codeOf(() => verifyCommit(state, frame, w.identities.epoch1))).toBe('GENESIS');
    const second = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    expect(await codeOf(() => verifyCommit(second.state, second.frame, w.identities.epoch1))).toBe('SEQ_GAP');
    expect(await codeOf(() => verifyCommit({ ...state, complete: false }, second.frame, w.identities.epoch1))).toBe('CHECKPOINT');
  });

  it('refuses stale, empty or incomplete plans', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const ops = [revision(2, { parents: [revision(1).revision] })];
    const plan = (overrides: object, prior: JournalState = state, list = ops) =>
      planAppend({ ...fields(w.scope, 'commit', w.a.id, state.pin), op: 2, ...overrides }, list, w.identities.epoch1,
        w.signing.a, prior, time);
    expect(await codeOf(() => plan({ parent: null }))).toBe('STALE_HEAD');
    expect(await codeOf(() => plan({ seq: 3 }))).toBe('STALE_HEAD');
    expect(await codeOf(() => plan({}, state, []))).toBe('OPS_LIMIT');
    expect(await codeOf(() => plan({}, { ...state, complete: false }))).toBe('CHECKPOINT');
    expect(await codeOf(() => plan({ account: fixedSeed(41) }))).toBe('ACCOUNT');
  });

  // Spec over reference: planAppend seals to the authenticated epoch recipient and requires the identity to derive
  // it. The reference sealed to the recipient derived from the supplied identity.
  it('seals only to the authenticated epoch recipient', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const ops = [revision(2, { parents: [revision(1).revision] })];
    expect(await codeOf(() => planAppend({ ...fields(w.scope, 'commit', w.a.id, state.pin), op: 2 }, ops,
      w.identities.epoch2, w.signing.a, state, time))).toBe('RECIPIENT_MISMATCH');
    expect(await codeOf(() => planAppend({ ...fields(w.scope, 'genesis', w.a.id, null), initial: w.roster, op: 1 },
      [revision(1)], w.identities.wrapA, w.signing.a, start(w.scope, w.a.sign), time))).toBe('RECIPIENT_MISMATCH');
  });

  // Each plan below would have been sealed and signed before planAppend applied the receivers' header gates.
  it('refuses a genesis plan on an established journal or with an untrusted initial roster', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const fresh = start(w.scope, w.a.sign);
    const plan = (overrides: object, prior: JournalState = fresh, previous = prior.pin, author = w.a.id) =>
      planAppend({ ...fields(w.scope, 'genesis', author, previous), initial: w.roster, op: 1, ...overrides }, [revision(1)],
        w.identities.epoch1, w.signing.a, prior, time);
    expect(unpack(await plan({})).header.type).toBe('genesis');
    expect(await codeOf(() => plan({}, state))).toBe('GENESIS');
    expect(await codeOf(() => plan({}, start(w.scope, w.b.sign)))).toBe('GENESIS');
    expect(await codeOf(() => plan({ op: 2 }))).toBe('GENESIS');
    expect(await codeOf(() => plan({}, fresh, null, w.b.id))).toBe('GENESIS');
    expect(await codeOf(() => plan({ initial: { ...w.roster, installs: [w.a, w.b] } }))).toBe('GENESIS');
    expect(await codeOf(() => plan({ initial: { ...w.roster, installs: [] } }))).toBe('GENESIS');
    expect(await codeOf(() => plan({ initial: { ...w.roster, installs: [{ ...w.a, status: 'revoked' }] } }))).toBe('GENESIS');
  });

  it('refuses a commit plan from a non-member or revoked author, on a frozen journal or out of counter order', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const ops = [revision(2, { parents: [revision(1).revision] })];
    const plan = (prior: JournalState, who: 'a' | 'b' | 'c', op: number) =>
      planAppend({ ...fields(w.scope, 'commit', w[who].id, prior.pin), op }, ops, w.identities.epoch1, w.signing[who], prior, time);
    expect(unpack(await plan(state, 'a', 2)).header).toMatchObject({ author: w.a.id, op: 2 });
    expect(await codeOf(() => plan(state, 'a', 1))).toBe('COUNTER');
    expect(await codeOf(() => plan(state, 'a', 3))).toBe('COUNTER');
    expect(await codeOf(() => plan(state, 'c', 1))).toBe('MEMBER');

    const added = await addition(w, state, w.b);
    expect(await codeOf(() => plan(added.state, 'b', 2))).toBe('COUNTER');
    const byB = await verifyCommit(added.state, await plan(added.state, 'b', 1), w.identities.epoch1);
    expect(byB.header).toMatchObject({ author: w.b.id, op: 1 });

    const revoked = await revoke(w, byB.state, w.b.id);
    expect(revoked.state.frozen).toBe(true);
    expect(await codeOf(() => plan(revoked.state, 'a', 2))).toBe('FROZEN');
    expect(await codeOf(() => plan(revoked.state, 'b', 2))).toBe('REVOKED');
    expect(await codeOf(() => plan(revoked.state, 'c', 1))).toBe('MEMBER');
    expect(await codeOf(() => plan(start(w.scope, w.a.sign), 'a', 1))).toBe('GENESIS');
  });

  it('classifies relay heads', () => {
    const head = 'a'.repeat(64);
    const local = { epoch: 1, seq: 2, head };
    expect(() => checkPin(local, { epoch: 1, seq: 1, head })).toThrow('LOWER_HEAD');
    expect(() => checkPin(local, { epoch: 1, seq: 2, head: 'b'.repeat(64) })).toThrow('FORK');
    expect(() => checkPin(local, { epoch: 2, seq: 3, head })).toThrow('UNAUTH_EPOCH');
    expect(() => checkPin(local, { epoch: 1, seq: 0, head })).toThrow('SHAPE');
    expect(() => checkPin(local, { epoch: 2, seq: 3, head }, true)).not.toThrow();
    expect(() => checkPin(null, local)).not.toThrow();
    expect(() => checkGap(local, { epoch: 1, seq: 3, head }, 1)).not.toThrow();
    expect(() => checkGap(local, { epoch: 1, seq: 3, head }, 2)).toThrow('PERSISTENT_GAP');
    expect(() => checkGap(local, local, 5)).not.toThrow();
  });

  it('adds a countersigned install, then freezes on revocation', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const added = await addition(w, state, w.b);
    expect(added.state.roster?.installs.map(install => install.id)).toEqual([w.a.id, w.b.id]);
    const byB = await append(w, added.state, [revision(2, { parents: [revision(1).revision] })], 'b');
    expect(byB.state.counters.map(item => item.install)).toEqual([w.a.id, w.b.id]);
    expect(await codeOf(() => addition(w, byB.state, w.b))).toBe('INSTALL_REUSE');

    const proposal = { ...fields(w.scope, 'roster', w.a.id, state.pin),
      change: { action: 'add' as const, target: w.c, grant: bytesHash('link-frame', new Uint8Array([1])) } };
    const forged = pack(await attach('journal-roster', w.signing.a,
      { ...proposal, change: { ...proposal.change, receiverAck: await signMembership(w.signing.b, proposal) } }));
    expect(await codeOf(() => applyPage(state, [forged], w.identities.epoch1))).toBe('SIGNATURE');

    expect(await codeOf(() => revoke(w, byB.state, w.a.id))).toBe('MEMBER');
    const revoked = await revoke(w, byB.state, w.b.id);
    expect(revoked.state.frozen).toBe(true);
    expect(revoked.state.roster?.installs.find(install => install.id === w.b.id)?.status).toBe('revoked');
    expect(await codeOf(() => append(w, revoked.state, [revision(3, { parents: [revision(2).revision] })]))).toBe('FROZEN');
    expect(await codeOf(() => append(w, revoked.state, [revision(3, { parents: [revision(2).revision] })], 'b'))).toBe('REVOKED');
    expect(await codeOf(() => addition(w, revoked.state, w.c))).toBe('FROZEN');
  });

  it('plans purges after the Undo window and the peer grace period', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const memory = uuid(100);
    const undoUntil = time + 1000;
    const deletion: Delete = { type: 'delete', id: uuid(3001), memory, tombstone: uuid(4001),
      revisions: [revision(1).revision], undoUntil };
    const purge: Purge = { type: 'purge', id: uuid(3002), memory, tombstones: [uuid(4001)], time: undoUntil };
    const deleted = await append(w, (await addition(w, state, w.b)).state, [deletion]);
    expect(deleted.projection.memories[0]?.status).toBe('deleted');
    expect(await codeOf(() => append(w, deleted.state, [purge], 'a', undoUntil - 1))).toBe('PURGE_EARLY');
    const purged = await append(w, deleted.state, [purge], 'a', undoUntil);
    expect(purged.projection.memories[0]).toMatchObject({ status: 'purged', history: [], heads: [] });
    expect(purged.state.ledger.find(item => item.op.id === revision(1).id)?.op).not.toHaveProperty('text');

    const day = 24 * 60 * 60 * 1000;
    expect(await codeOf(() => append(w, deleted.state, [purge], 'b', undoUntil + day))).toBe('PURGE_EARLY');
    expect((await append(w, deleted.state, [purge], 'b', undoUntil + day + 1)).projection.memories[0]?.status).toBe('purged');

    const restore: Restore = { type: 'restore', id: uuid(3003), memory, tombstones: [uuid(4001)], revision: uuid(2050),
      source: revision(1).revision, previous: [], privacy: [] };
    const restored = await append(w, deleted.state, [restore]);
    expect(restored.projection.memories[0]?.status).toBe('active');
    expect(await codeOf(() => append(w, restored.state, [purge], 'a', undoUntil + day * 2))).toBe('CAUSAL');
  });

  it('applies a page transactionally', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const second = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    const third = await append(w, second.state, [revision(3, { parents: [revision(2).revision] })]);
    const page = await applyPage(state, [second.frame, third.frame], w.identities.epoch1);
    expect(page.state).toEqual(third.state);
    const before = structuredClone(state);
    expect(await codeOf(() => applyPage(state, [second.frame, flip(third.frame)], w.identities.epoch1))).toBe('DECRYPT');
    expect(state).toEqual(before);
    expect(await codeOf(() => applyPage(state, Array.from({ length: 33 }, () => second.frame), w.identities.epoch1)))
      .toBe('PAGE_LIMIT');
  });

  it('authenticates continuity and hydrates it from a checkpoint', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const second = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    const third = await append(w, second.state, [revision(3, { parents: [revision(2).revision] })]);
    const headers = [unpack(second.frame).header, unpack(third.frame).header];
    const proof = { start: state.pin, end: third.state.pin, headers };
    const control = await continuity(state, proof);
    expect(control).toMatchObject({ pin: third.state.pin, complete: false, ledger: state.ledger });
    expect(await codeOf(() => continuity(state, { ...proof, start: second.state.pin }))).toBe('CONTINUITY');
    expect(await codeOf(() => continuity(state, { ...proof, end: second.state.pin }))).toBe('CONTINUITY');
    expect(await codeOf(() => continuity(state, { ...proof, headers: [headers[1]] }))).toBe('CONTINUITY');
    expect(await codeOf(() => continuity(state, { ...proof, headers: [{ ...headers[0], op: 9 }, headers[1]] }))).toBe('CONTINUITY');

    const snapshot = await makeSnapshot(third.state, w.a.id, w.recipients.epoch1, w.identities.epoch1, w.signing.a);
    const hydrated = await verifySnapshot(control, snapshot, w.identities.epoch1);
    expect(hydrated.state).toEqual(third.state);
    expect(hydrated.projection).toEqual(third.projection);
    expect((await verifySnapshot(third.state, snapshot, w.identities.epoch1)).state).toEqual(third.state);
    expect(await codeOf(() => verifySnapshot(second.state, snapshot, w.identities.epoch1))).toBe('STALE_HEAD');
    expect(await codeOf(() => verifySnapshot(control, flip(snapshot), w.identities.epoch1))).toBe('DIGEST');
    expect(await codeOf(() => makeSnapshot(third.state, w.a.id, w.recipients.epoch1, w.identities.epoch2, w.signing.a)))
      .toBe('RECIPIENT_MISMATCH');
    const other = await makeSnapshot(second.state, w.a.id, w.recipients.epoch1, w.identities.epoch1, w.signing.a);
    expect(await codeOf(() => verifySnapshot({ ...second.state, ledger: state.ledger }, other, w.identities.epoch1))).toBe('CHECKPOINT');
  });
});
