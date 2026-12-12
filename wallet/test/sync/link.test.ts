import { describe, expect, it } from 'vitest';
import { utf8 } from '../../src/primitives.js';
import { as64, from64, pack, unpack } from '../../src/sync/codec.js';
import { attach, bytesHash, gcmSeal, hash, mac, sealAt, structured } from '../../src/sync/crypto.js';
import { encodeLinkCode } from '../../src/sync/link-code.js';
import {
  decodeLinkCode, deriveClaimKey, grantOuter, linkAdditionFields, linkLocator, makeConsume, makeGrant, makeLinkRequest, openGrant,
  openLinkRequest, verifyConsume, completeLinkAddition,
} from '../../src/sync/link.js';
import { applyPage, base, rosterHash, signMembership } from '../../src/sync/ops.js';
import { makeWrapper, openWrapper } from '../../src/sync/transition.js';
import type { JournalState, LinkRequest, LinkTranscript } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';
import {
  addition, append, codeOf, genesis, revision, revoke, signLinkAddition, time, uuid, world, type World,
} from './support/world.js';

const claimBytes = (n: number) => Uint8Array.from({ length: 16 }, (_, index) => index ? n : 1);
const claim = as64(claimBytes(61));
const expires = time + 300000;

async function ceremony(w: World, state: JournalState) {
  const request = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
  const transcript: LinkTranscript = { request, anchor: state.pin!, rosterHash: rosterHash(state.roster!), author: w.a.id,
    approverKey: w.a.sign, recipient: w.recipients.epoch1 };
  const grant = await makeGrant(transcript, w.identities.epoch1, w.signing.a, claim, 'Fictional Approver', time);
  return { request, transcript, grant };
}

// Reseals a request around any receiver name, with valid MACs, as a hostile receiver could.
async function resealName(request: LinkRequest, name: string): Promise<LinkRequest> {
  const fields = { v: request.v, suite: request.suite, account: request.account, vault: request.vault, locator: request.locator,
    receiver: request.receiver, expires: request.expires };
  const aad = utf8(structured('link-name-context',
    { account: fields.account, vault: fields.vault, locator: fields.locator, receiver: fields.receiver.id }));
  const { nonce, box } = await gcmSeal(await deriveClaimKey(fields, claim, 'link-name-key'), aad, utf8(name));
  const key = await deriveClaimKey(fields, claim);
  const core = { ...fields, receiverName: { nonce: as64(nonce), box: as64(box) } };
  const signed = { ...core, consumeVerifier: hash('link-consume-verifier', mac('link-consume', key, core)) };
  return { ...signed, requestMac: mac('link-request', key, signed) };
}

// Builds a grant around any approver name, as a hostile approver could.
async function sealGrantName(w: World, transcript: LinkTranscript, name: string) {
  const fields = { ...base(transcript.request, 'link-grant'), transcript };
  const clear = { context: hash('link-sealed-context', fields), identity: w.identities.epoch1, approverName: name };
  const body = await sealAt('link-grant', transcript.request.receiver.wrap, clear);
  const header = { ...fields, bodyHash: bytesHash('link-body', body) };
  const grantMac = mac('link-grant', await deriveClaimKey(transcript.request, claim), header);
  return pack(await attach('link-grant-signature', w.signing.a, { ...header, grantMac }), body);
}

const badNames = ['', '   ', 'Fictional\u0007Bell', 'Fictional\u200bJoiner', '\u200b', 'x'.repeat(129)];

describe('bleib-sync/1 link ceremony', () => {
  it('round-trips the code to the claim secret', () => {
    expect(decodeLinkCode(encodeLinkCode(claimBytes(61)))).toBe(claim);
    expect(decodeLinkCode(encodeLinkCode(claimBytes(61)).toLowerCase().replaceAll('-', ''))).toBe(claim);
    expect(() => decodeLinkCode('017MY-KTF9X-7MYKT-F9X7M-YKTF9X0')).toThrow('LINK_CODE');
    expect(() => decodeLinkCode('not a code')).toThrow('LINK_CODE');
    expect(linkLocator(claim)).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('seals the receiver name under a fresh nonce for every request', async () => {
    const w = await world();
    const first = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
    const second = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
    expect(first.receiverName.nonce).not.toBe(second.receiverName.nonce);
    expect(first.receiverName.box).not.toBe(second.receiverName.box);
    expect(await openLinkRequest(w.scope, first, claim, time)).toBe('Fictional Receiver');
    expect(await openLinkRequest(w.scope, second, claim, time)).toBe('Fictional Receiver');
  });

  it('authenticates and bounds the request', async () => {
    const w = await world();
    const request = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
    const open = (value: unknown, secret = claim, now = time) => openLinkRequest(w.scope, value, secret, now);
    expect(await codeOf(() => open(request, as64(claimBytes(62))))).toBe('LINK_MISMATCH');
    expect(await codeOf(() => open({ ...request, requestMac: '0'.repeat(64) }))).toBe('MAC');
    expect(await codeOf(() => open({ ...request, receiverName: { ...request.receiverName, nonce: as64(new Uint8Array(12)) } })))
      .toBe('MAC');
    expect(await codeOf(() => open(request, claim, expires))).toBe('LINK_EXPIRED');
    expect(await codeOf(() => open(request, claim, time - 1))).toBe('LINK_EXPIRED');
    expect(await codeOf(() => open({ ...request, receiver: { ...w.b, status: 'revoked' } }))).toBe('LINK_EXPIRED');
    expect(await codeOf(() => open({ ...request, v: 'bleib-sync/2' }))).toBe('UPDATE_REQUIRED');
    expect(await codeOf(() => openLinkRequest({ ...w.scope, vault: uuid(2) }, request, claim, time))).toBe('VAULT');
    for (const name of ['', '   ', 'Fictional\u0007Bell', 'Fictional​Joiner', 'x'.repeat(129)]) {
      expect(await codeOf(() => makeLinkRequest(w.scope, claim, w.b, name, expires))).toBe('SHAPE');
    }
    expect(await codeOf(() => makeLinkRequest(w.scope, as64(new Uint8Array(15)), w.b, 'Fictional Receiver', expires)))
      .toBe('LINK_CODE');
  });

  it('rejects a sealed receiver name that fails the visible-text rule as DECODED_SHAPE', async () => {
    const w = await world();
    const request = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
    const resealed = await resealName(request, 'Fictional Receiver');
    expect(await openLinkRequest(w.scope, resealed, claim, time)).toBe('Fictional Receiver');
    for (const name of badNames) {
      expect(await codeOf(() => makeLinkRequest(w.scope, claim, w.b, name, expires))).toBe('SHAPE');
      // The outer box holds 1 to 128 name bytes plus the tag, so empty and 129-byte names fail the outer schema.
      const outer = name.length === 0 || name.length > 128;
      expect(await codeOf(async () => openLinkRequest(w.scope, await resealName(request, name), claim, time)))
        .toBe(outer ? 'SHAPE' : 'DECODED_SHAPE');
    }
  });

  it('rejects an approver name as SHAPE when making and DECODED_SHAPE when opening', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const { request, transcript } = await ceremony(w, state);
    const handBuilt = await sealGrantName(w, transcript, 'Fictional Approver');
    expect((await openGrant(state, handBuilt, time, request, claim, w.identities.wrapB)).approverName).toBe('Fictional Approver');
    for (const name of badNames) {
      expect(await codeOf(() => makeGrant(transcript, w.identities.epoch1, w.signing.a, claim, name, time))).toBe('SHAPE');
      const grant = await sealGrantName(w, transcript, name);
      expect(await codeOf(() => openGrant(state, grant, time, request, claim, w.identities.wrapB))).toBe('DECODED_SHAPE');
    }
  });

  it('grants the epoch identity to the receiver only', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const { request, transcript, grant } = await ceremony(w, state);
    const opened = await openGrant(state, grant, time, request, claim, w.identities.wrapB);
    expect(opened).toEqual({ identity: w.identities.epoch1, pin: state.pin, approverName: 'Fictional Approver' });
    expect(await codeOf(() => openGrant(state, grant, time, request, claim, w.identities.wrapC))).toBe('RECIPIENT_MISMATCH');
    expect(await codeOf(() => openGrant(state, grant, time, request, as64(claimBytes(62)), w.identities.wrapB))).toBe('LINK_MISMATCH');
    const other = await makeLinkRequest(w.scope, claim, w.b, 'Fictional Receiver', expires);
    expect(await codeOf(() => openGrant(state, grant, time, other, claim, w.identities.wrapB))).toBe('LINK_MISMATCH');
    const flipped = grant.slice();
    flipped[flipped.length - 1] = (flipped.at(-1) ?? 0) ^ 1;
    expect(await codeOf(() => openGrant(state, flipped, time, request, claim, w.identities.wrapB))).toBe('DIGEST');
    expect(await codeOf(() => makeGrant(transcript, w.identities.epoch2, w.signing.a, claim, 'Fictional Approver', time)))
      .toBe('RECIPIENT_MISMATCH');
    const outsider = await makeGrant({ ...transcript, author: w.c.id, approverKey: w.c.sign }, w.identities.epoch1,
      w.signing.c, claim, 'Fictional Approver', time);
    expect(await codeOf(() => openGrant(state, outsider, time, request, claim, w.identities.wrapB))).toBe('MEMBER');
    const forged = await makeGrant({ ...transcript, approverKey: w.b.sign }, w.identities.epoch1, w.signing.a, claim,
      'Fictional Approver', time);
    expect(await codeOf(() => openGrant(state, forged, time, request, claim, w.identities.wrapB))).toBe('LINK_MISMATCH');
  });

  it('consumes a grant once with the receiver proof', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const { request, grant } = await ceremony(w, state);
    const outer = await grantOuter(state, grant, time);
    expect(outer.digest).toBe(bytesHash('link-frame', grant));
    const consume = await makeConsume(request, claim, outer.digest, w.signing.b);
    await expect(verifyConsume(outer, consume, request.consumeVerifier)).resolves.toBeUndefined();
    expect(await codeOf(() => verifyConsume(outer, consume, '0'.repeat(64)))).toBe('MAC');
    expect(await codeOf(() => verifyConsume(outer, { ...consume, grant: '0'.repeat(64) }, request.consumeVerifier)))
      .toBe('LINK_MISMATCH');
    const wrongSigner = await makeConsume(request, claim, outer.digest, w.signing.c);
    expect(await codeOf(() => verifyConsume(outer, wrongSigner, request.consumeVerifier))).toBe('SIGNATURE');
  });

  it('verifies the receiver countersignature before the approver signs the addition', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const { grant } = await ceremony(w, state);
    const fields = await linkAdditionFields(state, grant, time, claim);
    const ack = await signMembership(w.signing.b, fields);
    const frame = await completeLinkAddition(fields, ack, w.signing.a);
    expect(unpack(frame).header).toMatchObject({ author: w.a.id, change: { target: w.b, receiverAck: ack } });
    const added = await applyPage(state, [frame], w.identities.epoch1);
    expect(added.state.roster?.installs.map(install => install.id)).toEqual([w.a.id, w.b.id]);

    // A countersignature by another key, over other fields, or of the wrong form fails closed.
    const otherFields = { ...fields, seq: fields.seq + 1 };
    const forged = [await signMembership(w.signing.c, fields), await signMembership(w.signing.b, otherFields),
      as64(new Uint8Array(64)), 'not base64url', ''];
    // A verify-only approver key proves the check runs first: signing with it would throw a DOMException instead.
    const verifyOnly = await crypto.subtle.importKey('raw', from64(w.a.sign), 'Ed25519', false, ['verify']);
    for (const receiverAck of forged) {
      expect(await codeOf(() => completeLinkAddition(fields, receiverAck, w.signing.a))).toBe('SIGNATURE');
      expect(await codeOf(() => completeLinkAddition(fields, receiverAck, verifyOnly))).toBe('SIGNATURE');
    }
    expect(await codeOf(() => completeLinkAddition(fields, ack, verifyOnly))).not.toBe('SIGNATURE');
  });

  it('re-signs at a head moved by commits and refuses a changed roster', async () => {
    const w = await world();
    const { state } = await genesis(w);
    const { request, grant } = await ceremony(w, state);
    const moved = await append(w, state, [revision(2, { parents: [revision(1).revision] })]);
    const ancestry = { start: state.pin, end: moved.state.pin, headers: [unpack(moved.frame).header] };
    expect(await codeOf(() => openGrant(moved.state, grant, time, request, claim, w.identities.wrapB))).toBe('LINK_MISMATCH');
    expect((await openGrant(moved.state, grant, time, request, claim, w.identities.wrapB, ancestry)).pin).toEqual(state.pin);
    expect(await codeOf(() => grantOuter(moved.state, grant, time, { ...ancestry, headers: [] }))).toBe('LINK_MISMATCH');

    const fields = await linkAdditionFields(moved.state, grant, time, claim, ancestry);
    expect(fields).toMatchObject({ seq: 3, parent: moved.state.pin?.head, change: { target: request.receiver } });
    const frame = await signLinkAddition(fields, w.signing.b, w.signing.a);
    const added = await applyPage(moved.state, [frame], w.identities.epoch1);
    expect(added.state.roster?.installs.map(install => install.id)).toEqual([w.a.id, w.b.id]);

    // A roster change since the anchor needs a fresh ceremony.
    const changed = await addition(w, state, w.c);
    expect(await codeOf(() => openGrant(changed.state, grant, time, request, claim, w.identities.wrapB))).toBe('LINK_MISMATCH');
    const frozen = await revoke(w, changed.state, w.c.id);
    const fresh = await ceremony(w, frozen.state);
    expect(await codeOf(() => grantOuter(frozen.state, fresh.grant, time))).toBe('FROZEN');
  });

  it('wraps the next epoch identity to one active install', async () => {
    const w = await world();
    const roster = { installs: [w.a, w.b], recovery: w.publicKeys.recovery2, epochRecipient: w.recipients.epoch2 };
    const frame = await makeWrapper(w.scope, 2, w.b, w.identities.epoch2, w.recipients.epoch2);
    const refs = [{ install: w.b.id, digest: bytesHash('wrapper-frame', frame) }];
    expect(await openWrapper(w.scope, 2, roster, refs, w.b.id, w.identities.wrapB, frame)).toBe(w.identities.epoch2);
    expect(await codeOf(() => openWrapper(w.scope, 2, roster, [], w.b.id, w.identities.wrapB, frame))).toBe('DIGEST');
    expect(await codeOf(() => openWrapper(w.scope, 3, roster, refs, w.b.id, w.identities.wrapB, frame))).toBe('EPOCH');
    expect(await codeOf(() => openWrapper(w.scope, 2, roster, refs, w.a.id, w.identities.wrapA, frame))).toBe('WRAPPER_TARGET');
    expect(await codeOf(() => openWrapper({ ...w.scope, account: fixedSeed(41) }, 2, roster, refs, w.b.id, w.identities.wrapB, frame)))
      .toBe('ACCOUNT');
    expect(await codeOf(() => openWrapper(w.scope, 2, { ...roster, installs: [w.a] }, refs, w.b.id, w.identities.wrapB, frame)))
      .toBe('WRAPPER_TARGET');
    expect(await codeOf(() => makeWrapper(w.scope, 2, { ...w.b, status: 'revoked' }, w.identities.epoch2, w.recipients.epoch2)))
      .toBe('WRAPPER_TARGET');
    expect(await codeOf(() => makeWrapper(w.scope, 2, w.b, w.identities.epoch1, w.recipients.epoch2))).toBe('RECIPIENT_MISMATCH');
  });
});
