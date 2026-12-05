import { equal, utf8 } from '../primitives.js';
import {
  as64, check, decode, decodeBytes, encode, from64, pack, protocol, shape, suite, SyncError, unpack, version,
} from './codec.js';
import {
  attach, authenticate, bytesHash, checkIdentity, gcmOpen, gcmSeal, hash, hkdf, hybrid, mac, openAt, requireRecipient, same,
  sealAt, sign, structured, uuidBytes, verifySignature,
} from './crypto.js';
import { parseLinkCode } from './link-code.js';
import {
  active, base, established, member, membershipFields, pinOf, rosterHash, scoped, validateInstall, verifyHeader,
} from './ops.js';
import type {
  AgeIdentity, Base64url, Hex, Install, JournalState, LinkConsume, LinkGrantHeader, LinkRequest, LinkTranscript, Pin, Scope,
} from './types.js';

type Scoped = Pick<Scope, 'account' | 'vault'>;

// The user-facing code decodes to the 16-byte claim secret, as base64url.
export function decodeLinkCode(code: string): Base64url {
  const parsed = parseLinkCode(code);
  if (!parsed.ok) throw new SyncError('LINK_CODE');
  return as64(parsed.claim);
}

export const linkLocator = (claim: Base64url) => bytesHash('link-locator', from64(claim));

export function deriveClaimKey(scope: Scoped, claim: Base64url, purpose = 'link-claim-key') {
  shape('scope', { account: scope.account, vault: scope.vault });
  const bytes = from64(claim);
  check(bytes.length === 16, 'LINK_CODE');
  return hkdf(bytes, uuidBytes(scope.vault), structured(purpose, { account: scope.account, vault: scope.vault }));
}

const omit = (record: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(record).filter(([name]) => !keys.includes(name)));

const consumeFields = (request: LinkRequest) => omit(request, 'requestMac', 'consumeVerifier');
const consumeVerifier = (consumeMac: Hex) => hash('link-consume-verifier', consumeMac);
type NameContext = Scoped & { locator: Hex; receiver: Pick<Install, 'id'> };
const nameAad = (request: NameContext) => utf8(structured('link-name-context',
  { account: request.account, vault: request.vault, locator: request.locator, receiver: request.receiver.id }));
const nameKey = (request: Scoped, claim: Base64url) => deriveClaimKey(request, claim, 'link-name-key');

// Device names are at most 128 UTF-8 bytes, not blank, and free of control and format characters.
// A name being made fails SHAPE; a name opened from a sealed field fails DECODED_SHAPE.
function checkName(name: unknown, code: 'SHAPE' | 'DECODED_SHAPE'): asserts name is string {
  shape('deviceName', name, code);
  check(name.trim().length > 0 && !/[\p{Cc}\p{Cf}]/u.test(name), code);
  encode(name);
}

// Each request seals the receiver name under a fresh random 96-bit nonce.
export async function makeLinkRequest(scope: Scope, claim: Base64url, receiver: Install, name: string,
  expires: number): Promise<LinkRequest> {
  checkName(name, 'SHAPE');
  const fields = { v: protocol, suite, account: scope.account, vault: scope.vault, locator: linkLocator(claim), receiver, expires };
  const key = await deriveClaimKey(scope, claim);
  const { nonce, box } = await gcmSeal(await nameKey(fields, claim), nameAad(fields), utf8(name));
  const core = { ...fields, receiverName: { nonce: as64(nonce), box: as64(box) } };
  const request = { ...core, consumeVerifier: consumeVerifier(mac('link-consume', key, core)) };
  const result: unknown = { ...request, requestMac: mac('link-request', key, request) };
  shape('linkRequest', result);
  return result;
}

export function checkLinkRequest(scope: Scope, request: unknown, now: number): asserts request is LinkRequest {
  version(request);
  shape('linkRequest', request);
  scoped(scope, request);
  validateInstall(request.receiver);
  check(request.receiver.status === 'active' && request.expires > now && request.expires - now <= 300000, 'LINK_EXPIRED');
}

// Authenticates the request with the claim key and returns the receiver's device name.
export async function openLinkRequest(scope: Scope, request: unknown, claim: Base64url, now: number) {
  checkLinkRequest(scope, request, now);
  check(request.locator === linkLocator(claim), 'LINK_MISMATCH');
  const key = await deriveClaimKey(scope, claim);
  check(equal(request.requestMac, mac('link-request', key, omit(request, 'requestMac'))) &&
    equal(request.consumeVerifier, consumeVerifier(mac('link-consume', key, consumeFields(request)))), 'MAC');
  const { nonce, box } = request.receiverName;
  let name: string;
  try {
    name = decodeBytes(await gcmOpen(await nameKey(request, claim), from64(nonce), nameAad(request), from64(box)));
  } catch {
    throw new SyncError('MAC');
  }
  checkName(name, 'DECODED_SHAPE');
  return name;
}

const grantFields = (header: LinkGrantHeader | Omit<LinkGrantHeader, 'sig' | 'grantMac'>) => omit(header, 'sig', 'grantMac');
const sealedContext = (header: Parameters<typeof grantFields>[0]) => hash('link-sealed-context', omit(grantFields(header), 'bodyHash'));

// The approver seals the current epoch identity to the receiver's wrap key.
export async function makeGrant(transcript: LinkTranscript, identity: AgeIdentity, key: CryptoKey, claim: Base64url,
  name: string, now: number) {
  requireRecipient(transcript.request.receiver.wrap);
  shape('linkTranscript', transcript);
  await openLinkRequest(transcript.request, transcript.request, claim, now);
  checkName(name, 'SHAPE');
  await checkIdentity(identity, transcript.recipient);
  const fields = { ...base(transcript.request, 'link-grant'), transcript };
  const clear = { context: hash('link-sealed-context', fields), identity, approverName: name };
  const body = await sealAt('link-grant', transcript.request.receiver.wrap, clear);
  const header = { ...fields, bodyHash: bytesHash('link-body', body) };
  const grantMac = mac('link-grant', await deriveClaimKey(transcript.request, claim), header);
  const frame = pack(await attach('link-grant-signature', key, { ...header, grantMac }), body);
  unpack(frame);
  return frame;
}

// The grant anchors the approver's head. A moved head needs same-epoch commit ancestry and no roster change.
export async function checkLinkHead(state: JournalState, transcript: LinkTranscript, proof?: unknown) {
  const { pin, roster } = state;
  check(pin && roster && transcript.anchor.epoch === pin.epoch && transcript.rosterHash === rosterHash(roster) &&
    transcript.recipient === roster.epochRecipient, 'LINK_MISMATCH');
  check(!state.frozen, 'FROZEN');
  if (same(transcript.anchor, pin)) return;
  check(proof, 'LINK_MISMATCH');
  shape('continuity', proof, 'LINK_MISMATCH');
  check(same(proof.start, transcript.anchor) && same(proof.end, pin), 'LINK_MISMATCH');
  let current: Pin = proof.start;
  for (const header of proof.headers) {
    check(header.type === 'commit' && header.epoch === current.epoch &&
      header.parent === current.head && header.seq === current.seq + 1, 'LINK_MISMATCH');
    await verifyHeader(state, header);
    current = pinOf(header);
  }
  check(same(current, pin), 'LINK_MISMATCH');
}

// The relay-checkable outer grant. A changed authorization state requires a fresh ceremony.
export async function grantOuter(state: JournalState, frame: Uint8Array, now: number, ancestry?: unknown) {
  const { header, body } = unpack(frame);
  check(header.type === 'link-grant', 'SHAPE');
  scoped(state.scope, header);
  const t = header.transcript;
  await checkLinkHead(state, t, ancestry);
  const author = member(state.roster, t.author);
  await authenticate('link-grant-signature', author?.sign, header);
  const approver = active(state.roster, t.author);
  checkLinkRequest(state.scope, t.request, now);
  requireRecipient(t.recipient);
  check(t.approverKey === approver.sign, 'LINK_MISMATCH');
  hybrid(body);
  check(header.bodyHash === bytesHash('link-body', body), 'DIGEST');
  return { header, body, digest: bytesHash('link-frame', frame) };
}

function checkGrantMac(header: LinkGrantHeader, key: Uint8Array) {
  check(equal(header.grantMac, mac('link-grant', key, grantFields(header))), 'MAC');
}

// The receiver opens the grant with the claim and its wrap identity, then pins the anchor.
export async function openGrant(state: JournalState, frame: Uint8Array, now: number, request: LinkRequest, claim: Base64url,
  wrapIdentity: AgeIdentity, ancestry?: unknown) {
  const outer = await grantOuter(state, frame, now, ancestry);
  const t = outer.header.transcript;
  check(same(request, t.request), 'LINK_MISMATCH');
  await openLinkRequest(state.scope, request, claim, now);
  checkGrantMac(outer.header, await deriveClaimKey(state.scope, claim));
  await checkIdentity(wrapIdentity, request.receiver.wrap);
  const clear = decode(await openAt('link-grant', wrapIdentity, outer.body));
  shape('linkClear', clear, 'DECODED_SHAPE');
  check(clear.context === sealedContext(outer.header), 'DIGEST');
  await checkIdentity(clear.identity, t.recipient);
  checkName(clear.approverName, 'DECODED_SHAPE');
  return { identity: clear.identity, pin: t.anchor, approverName: clear.approverName };
}

export async function makeConsume(request: LinkRequest, claim: Base64url, grant: Hex, key: CryptoKey): Promise<LinkConsume> {
  const fields = { locator: request.locator, grant,
    consumeMac: mac('link-consume', await deriveClaimKey(request, claim), consumeFields(request)) };
  return { ...fields, proof: await sign('link-receiver-proof', key, fields) };
}

export async function verifyConsume(outer: Awaited<ReturnType<typeof grantOuter>>, consume: unknown, verifier: Hex) {
  shape('linkConsume', consume);
  const request = outer.header.transcript.request;
  check(consume.locator === request.locator && consume.grant === outer.digest, 'LINK_MISMATCH');
  check(equal(verifier, consumeVerifier(consume.consumeMac)), 'MAC');
  await verifySignature('link-receiver-proof', request.receiver.sign, consume.proof, omit(consume, 'proof'));
}

// The roster addition both devices sign at the approver's current head.
export async function linkAdditionFields(state: JournalState, grant: Uint8Array, now: number, claim: Base64url, ancestry?: unknown) {
  const { header, digest } = await grantOuter(state, grant, now, ancestry);
  const { author, request } = header.transcript;
  await openLinkRequest(state.scope, request, claim, now);
  checkGrantMac(header, await deriveClaimKey(state.scope, claim));
  const { pin } = established(state);
  return { ...base(state.scope, 'roster'), author, epoch: pin.epoch, seq: pin.seq + 1, parent: pin.head,
    change: { action: 'add' as const, target: request.receiver, grant: digest } };
}

// The receiver countersigns the addition fields with signMembership on its own device. The approver
// verifies that countersignature under the receiver's key before it signs the complete roster header.
export async function completeLinkAddition(fields: Awaited<ReturnType<typeof linkAdditionFields>>, receiverAck: Base64url,
  approverKey: CryptoKey) {
  await verifySignature('link-membership-proof', fields.change.target.sign, receiverAck, membershipFields(fields));
  return pack(await attach('journal-roster', approverKey, { ...fields, change: { ...fields.change, receiverAck } }));
}
