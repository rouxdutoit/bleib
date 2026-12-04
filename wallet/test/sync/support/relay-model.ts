// Test-only model of the hosted relay's bleib-sync/1 rules, ported from the reviewed reference model. The relay
// sees only outer frames, digests and signatures; it never holds an epoch identity.
import { check, field, limits, protocol, shape, suite, unpack, version } from '../../../src/sync/codec.js';
import { authenticate, bytesHash, hybrid, same } from '../../../src/sync/crypto.js';
import { checkLinkRequest, grantOuter, verifyConsume } from '../../../src/sync/link.js';
import { active, advanceHeader, established, member, scoped, snapshotOuter, start, verifyHeader } from '../../../src/sync/ops.js';
import { challengeHash, checkRecovery, createChallenge } from '../../../src/sync/recovery.js';
import { wrapperOuter } from '../../../src/sync/transition.js';
import type {
  Base64url, Challenge, ContinuityProof, Hex, Install, JournalHeader, JournalState, LinkRequest, Pin, RecoveryProof,
  RelayCredential, Scope, TransitionHeader,
} from '../../../src/sync/types.js';

type Credential = RelayCredential | null | undefined;
type RecordEntry = { header: JournalHeader; frame: Uint8Array | null };
type Stage = { header: TransitionHeader; snapshot: Uint8Array | null; wrappers: Map<string, Uint8Array>; confirmed: boolean;
  downloaded: boolean };
type Snapshot = { frame: Uint8Array; digest: Hex; anchor: Pin; epoch: number; confirmed: boolean; downloads: Set<string> };
type Published = { frame: Uint8Array; result: { epoch: number; pin: Pin; recoveryProof: unknown }; wrappers: Map<string, Uint8Array> };
export type RecoveryRead = { type: 'head' } | { type: 'proof'; begin: unknown; end: unknown } |
  { type: 'snapshot'; digest: Hex } | { type: 'segments'; after: number; limit: number };

function compareAndSet(pin: Pin | null, header: JournalHeader) {
  check(header.seq === (pin?.seq ?? 0) + 1 && header.parent === (pin?.head ?? null), 'STALE_HEAD', pin);
}
const scopeOf = (wire: unknown) => ({ account: field(wire, 'account'), vault: field(wire, 'vault') });
const nonceOf = (proof: unknown) => field(field(proof, 'challenge'), 'nonce');

export class Relay {
  state: JournalState;
  journal: RecordEntry[] = [];
  snapshots: Snapshot[] = [];
  rotations = new Map<string, Stage>();
  published: Published | null = null;
  links = new Map<string, { request: LinkRequest; verifier: Hex; consumed: boolean }>();
  challenges = new Map<string, Challenge>();
  erased = false;
  minimum: string = protocol;
  #tail: Promise<unknown> = Promise.resolve();

  constructor(scope: Scope, genesisKey: Base64url) {
    this.state = start(scope, genesisKey);
  }

  // Serializes every mutation, as the hosted relay's per-vault transaction does.
  transact<T>(operation: () => T | Promise<T>): Promise<T> {
    const next = this.#tail.then(operation);
    this.#tail = next.catch(() => undefined);
    return next;
  }

  gate(wire: unknown) {
    version(wire);
    check(field(wire, 'v') === this.minimum, 'UPDATE_REQUIRED');
    check(!this.erased, 'ERASED');
    scoped(this.state.scope, scopeOf(wire));
  }

  authorize(credential: Credential) {
    active(this.state.roster, credential?.install);
    check(credential?.epoch === established(this.state).pin.epoch, 'EPOCH');
  }

  #pending(proof: unknown) {
    const nonce = nonceOf(proof);
    return typeof nonce === 'string' ? this.challenges.get(nonce) : undefined;
  }

  #pin() {
    return established(this.state).pin;
  }

  head(wire: unknown, credential: Credential) {
    this.gate(wire);
    this.authorize(credential);
    return { v: protocol, suite, ...this.state.scope, pin: this.state.pin, minimum: this.minimum,
      snapshot: this.snapshots.at(-1)?.digest ?? null, frozen: this.state.frozen };
  }

  segments(wire: unknown, credential: Credential, after: number, limit: number) {
    this.gate(wire);
    this.authorize(credential);
    return this.page(after, limit);
  }

  page(after: number, limit: number) {
    shape('pageRequest', { after, limit }, 'PAGE_LIMIT');
    const page: Uint8Array[] = [];
    let size = 0;
    for (const { frame } of this.journal.slice(after, after + limit)) {
      if (!frame) {
        check(page.length, 'PRUNED', this.snapshots.at(-1)?.digest ?? null);
        break;
      }
      if (size + frame.length > limits.pageBytes) break;
      size += frame.length;
      page.push(frame.slice());
    }
    return page;
  }

  commitments(wire: unknown, credential: Credential, begin: unknown, end: unknown) {
    this.gate(wire);
    this.authorize(credential);
    shape('pin', begin);
    shape('pin', end);
    return this.proof(begin, end);
  }

  proof(begin: Pin, end: Pin): ContinuityProof {
    check(end.seq >= begin.seq && end.seq <= (this.state.pin?.seq ?? 0) &&
      begin.seq >= Math.max(0, this.journal.length - limits.proof), 'CONTINUITY');
    return { start: begin, end, headers: this.journal.slice(begin.seq, end.seq).map(item => item.header) };
  }

  append(wire: unknown, credential: Credential, frame: Uint8Array) {
    return this.transact(async () => {
      this.gate(wire);
      const { header, body } = unpack(frame);
      check(header.type === 'genesis' || header.type === 'commit', 'SHAPE');
      if (this.state.pin) this.authorize(credential);
      else check(header.type === 'genesis' && credential?.epoch === 1, 'GENESIS');
      check(header.author === credential?.install, 'MEMBER');
      check(header.epoch === (this.state.pin?.epoch ?? 1), 'UNAUTH_EPOCH');
      scoped(this.state.scope, header);
      const previous = this.state.accepted.find(item => item.install === header.author);
      const request = bytesHash('append-request', frame);
      // A genesis replay is an append replay, subject to the same epoch and membership fence.
      if ((previous?.op ?? 0) >= header.op) {
        check(previous?.op === header.op && previous.request === request, 'COUNTER_REUSED');
        return previous.result;
      }
      await verifyHeader(this.state, header);
      hybrid(body);
      check(bytesHash('payload-body', body) === header.bodyHash, 'DIGEST');
      check(header.op === (previous?.op ?? 0) + 1, 'COUNTER');
      compareAndSet(this.state.pin, header);
      const next = advanceHeader(this.state, header);
      const pin = established(next).pin;
      const accepted = this.state.accepted.filter(item => item.install !== header.author);
      accepted.push({ install: header.author, op: header.op, request, result: pin });
      this.state = { ...next, accepted };
      this.journal.push({ header, frame: frame.slice() });
      return pin;
    });
  }

  publishSnapshot(wire: unknown, credential: Credential, frame: Uint8Array) {
    return this.transact(async () => {
      this.gate(wire);
      this.authorize(credential);
      const outer = await snapshotOuter(this.state, frame);
      check(outer.header.author === credential?.install, 'MEMBER');
      const old = this.snapshots.find(item => item.digest === outer.digest);
      if (old) return old.digest;
      const sameEpoch = this.snapshots.filter(item => item.epoch === outer.header.epoch);
      const older = sameEpoch.slice(-1).filter(item => item.frame.length + frame.length <= limits.snapshot);
      this.snapshots = [...older, { frame: frame.slice(), digest: outer.digest, anchor: this.#pin(), epoch: outer.header.epoch,
        confirmed: false, downloads: new Set<string>() }];
      return outer.digest;
    });
  }

  downloadSnapshot(wire: unknown, credential: Credential, digest: Hex) {
    this.gate(wire);
    this.authorize(credential);
    const item = this.snapshots.find(snapshot => snapshot.digest === digest);
    check(item, 'PRUNED');
    item.downloads.add(credential!.install);
    return item.frame.slice();
  }

  confirmSnapshot(wire: unknown, credential: Credential, digest: Hex) {
    this.gate(wire);
    this.authorize(credential);
    const snapshot = this.snapshots.at(-1);
    check(snapshot?.digest === digest, 'STALE_HEAD', this.state.pin);
    check(snapshot.downloads.has(credential!.install), 'SNAPSHOT_UNCONFIRMED');
    snapshot.confirmed = true;
    return snapshot.anchor;
  }

  prune(wire: unknown, credential: Credential, digest: Hex, retireOlder = false) {
    this.gate(wire);
    this.authorize(credential);
    const snapshot = this.snapshots.at(-1);
    check(snapshot?.confirmed && snapshot.digest === digest, 'SNAPSHOT_UNCONFIRMED');
    for (const entry of this.journal.slice(0, snapshot.anchor.seq)) entry.frame = null;
    if (retireOlder) {
      this.snapshots = [snapshot];
      for (const [id, stage] of this.rotations) {
        if (stage.header.frozen.seq < snapshot.anchor.seq) this.rotations.delete(id);
      }
    }
    return snapshot.anchor;
  }

  revoke(wire: unknown, credential: Credential, frame: Uint8Array, stepUp: boolean) {
    return this.transact(async () => {
      this.gate(wire);
      this.authorize(credential);
      check(stepUp, 'OWNER_AUTH');
      const { header, body } = unpack(frame);
      check(header.type === 'roster' && header.change.action === 'revoke' && !body.length, 'SHAPE');
      check(header.author === credential?.install, 'MEMBER');
      await verifyHeader(this.state, header);
      compareAndSet(this.state.pin, header);
      const next = advanceHeader(this.state, header);
      this.journal.push({ header, frame: frame.slice() });
      this.state = next;
      this.links.clear();
      this.challenges.clear();
      this.rotations.clear();
      return next.pin;
    });
  }

  registerLink(wire: unknown, request: unknown, now: number) {
    this.gate(wire);
    check(!this.state.frozen, 'FROZEN');
    checkLinkRequest(this.state.scope, request, now);
    check(!this.links.has(request.locator), 'LINK_CONSUMED');
    this.links.set(request.locator, { request, verifier: request.consumeVerifier, consumed: false });
    return request.locator;
  }

  #pendingLink(locator: Hex) {
    const item = this.links.get(locator);
    check(item, 'LINK_UNKNOWN');
    check(!item.consumed, 'LINK_CONSUMED');
    return item;
  }

  pendingLink(wire: unknown, locator: unknown) {
    this.gate(wire);
    shape('hash', locator);
    return this.#pendingLink(locator).request;
  }

  consumeLink(wire: unknown, grant: Uint8Array, addition: Uint8Array, consume: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      shape('linkConsume', consume);
      const item = this.#pendingLink(consume.locator);
      const grantHeader = unpack(grant).header;
      const anchor = grantHeader.type === 'link-grant' ? grantHeader.transcript.anchor : undefined;
      check(anchor && anchor.seq <= this.#pin().seq && anchor.seq >= Math.max(0, this.journal.length - limits.proof), 'LINK_MISMATCH');
      const outer = await grantOuter(this.state, grant, now, this.proof(anchor, this.#pin()));
      const t = outer.header.transcript;
      check(same(t.request, item.request), 'LINK_MISMATCH');
      await verifyConsume(outer, consume, item.verifier);
      const { header, body } = unpack(addition);
      check(header.type === 'roster' && !body.length && header.change.action === 'add' &&
        header.author === t.author && same(header.change.target, t.request.receiver) &&
        header.change.grant === outer.digest, 'LINK_MISMATCH');
      await verifyHeader(this.state, header);
      compareAndSet(this.state.pin, header);
      const next = advanceHeader(this.state, header);
      this.state = next;
      this.journal.push({ header, frame: addition.slice() });
      item.consumed = true;
      return next.pin;
    });
  }

  issueRecovery(wire: unknown, nonce: Base64url, replacement: Install, now: number) {
    this.gate(wire);
    const challenge = createChallenge(this.state, nonce, now + 300000, replacement);
    check(!this.challenges.has(nonce), 'RECOVERY_CHALLENGE');
    this.challenges.set(nonce, challenge);
    return challenge;
  }

  recoveryRead(wire: unknown, proof: unknown, now: number, request: RecoveryRead) {
    return this.transact(async () => {
      this.gate(wire);
      await checkRecovery(this.state, proof, now, this.#pending(proof));
      if (request.type === 'head') return { pin: this.state.pin, snapshot: this.snapshots.at(-1)?.digest ?? null };
      if (request.type === 'proof') {
        shape('pin', request.begin);
        shape('pin', request.end);
        return this.proof(request.begin, request.end);
      }
      if (request.type === 'snapshot') {
        const item = this.snapshots.find(snapshot => snapshot.digest === request.digest);
        check(item, 'PRUNED');
        return item.frame.slice();
      }
      check(request.type === 'segments', 'SHAPE');
      return this.page(request.after, request.limit);
    });
  }

  // Authorizes a survivor by credential and a recovery by the pending challenge proof.
  async #authorizeTransition(header: TransitionHeader, credential: Credential, proof: unknown, now: number) {
    if (header.mode === 'survivor') {
      this.authorize(credential);
      check(header.author === credential?.install, 'MEMBER');
      return;
    }
    await checkRecovery(this.state, proof, now, this.#pending(proof));
    const { challenge } = proof as RecoveryProof;
    check(challengeHash(challenge) === header.challenge && same(challenge.replacement, header.replacement), 'RECOVERY_CHALLENGE');
  }

  prepareRotation(wire: unknown, credential: Credential, frame: Uint8Array, proof: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      const { header, body } = unpack(frame);
      check(header.type === 'transition' && !body.length, 'SHAPE');
      await this.#authorizeTransition(header, credential, proof, now);
      await verifyHeader(this.state, header);
      compareAndSet(this.state.pin, header);
      const next = advanceHeader(this.state, header);
      const staged = this.rotations.get(header.rotation);
      check(!staged || same(staged.header, header), 'ROTATION_REUSED');
      if (!staged) {
        // One resumable stage per vault. Replacing a failed stage leaves the head fenced.
        this.rotations.clear();
        this.rotations.set(header.rotation, { header, snapshot: null, wrappers: new Map(), confirmed: false, downloaded: false });
      }
      return next.pin;
    });
  }

  async authorizeStage(staged: Stage, credential: Credential, proof: unknown, now: number) {
    if (staged.header.mode === 'survivor') {
      this.authorize(credential);
      check(credential?.install === staged.header.author, 'MEMBER');
    } else {
      await checkRecovery(this.state, proof, now, this.#pending(proof));
      check(challengeHash((proof as RecoveryProof).challenge) === staged.header.challenge, 'RECOVERY_CHALLENGE');
    }
    check(same(staged.header.frozen, this.state.pin), 'STALE_HEAD', this.state.pin);
  }

  stageRotation(wire: unknown, rotation: string, snapshot: Uint8Array | null, wrappers: Uint8Array[], credential: Credential,
    proof: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      const staged = this.rotations.get(rotation);
      check(staged, 'ROTATION_STAGE');
      await this.authorizeStage(staged, credential, proof, now);
      const next = established(advanceHeader(this.state, staged.header));
      if (snapshot) {
        const outer = await snapshotOuter(this.state, snapshot, staged.header);
        check(outer.digest === staged.header.snapshot, 'DIGEST');
      }
      const checked = wrappers.map(wrapper => ({ wrapper, ...wrapperOuter(this.state.scope, staged.header.epoch,
        next.roster, staged.header.wrappers, wrapper) }));
      if (snapshot) staged.snapshot = snapshot.slice();
      for (const { wrapper, header } of checked) staged.wrappers.set(header.install, wrapper.slice());
      return { snapshot: Boolean(staged.snapshot), wrappers: staged.wrappers.size };
    });
  }

  downloadStage(wire: unknown, rotation: string, credential: Credential, proof: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      const item = this.rotations.get(rotation);
      check(item?.snapshot, 'ROTATION_STAGE');
      await this.authorizeStage(item, credential, proof, now);
      item.downloaded = item.wrappers.size === item.header.wrappers.length;
      return { snapshot: item.snapshot.slice(), wrappers: new Map([...item.wrappers].map(([id, bytes]) => [id, bytes.slice()])) };
    });
  }

  confirmRotation(wire: unknown, rotation: string, snapshot: Hex, credential: Credential, proof: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      const item = this.rotations.get(rotation);
      check(item?.snapshot && item.downloaded && item.header.snapshot === snapshot &&
        item.wrappers.size === item.header.wrappers.length, 'ROTATION_STAGE');
      await this.authorizeStage(item, credential, proof, now);
      item.confirmed = true;
      return true;
    });
  }

  publishRotation(wire: unknown, credential: Credential, rotation: string, frame: Uint8Array, proof: unknown, now: number) {
    return this.transact(async () => {
      this.gate(wire);
      const { header, body } = unpack(frame);
      check(header.type === 'transition' && !body.length && header.rotation === rotation, 'SHAPE');
      const old = this.published;
      const oldHeader = old && unpack(old.frame).header;
      if (old && old.result.epoch === this.#pin().epoch && oldHeader?.type === 'transition' && oldHeader.rotation === rotation) {
        check(bytesHash('transition-request', old.frame) === bytesHash('transition-request', frame), 'ROTATION_REUSED');
        // The signed exact request identifies a terminal receipt. Transport still authenticates the
        // new active install, or the exact verified, previously consumed recovery proof.
        if (header.mode === 'survivor') this.authorize(credential);
        else {
          const challenge = field(proof, 'challenge');
          check(challenge && challengeHash(challenge as Challenge) === header.challenge, 'RECOVERY_CHALLENGE');
          check(same(proof, old.result.recoveryProof), 'RECOVERY_CHALLENGE');
        }
        check(header.mode === 'recovery' || credential?.install === header.author, 'MEMBER');
        return old.result.pin;
      }
      await this.#authorizeTransition(header, credential, proof, now);
      await verifyHeader(this.state, header);
      const staged = this.rotations.get(rotation);
      check(staged?.confirmed && staged.snapshot && same(staged.header, header), 'ROTATION_STAGE');
      compareAndSet(this.state.pin, header);
      const next = advanceHeader(this.state, header);
      const pin = established(next).pin;
      this.state = next;
      for (const entry of this.journal) entry.frame = null;
      this.journal.push({ header, frame: frame.slice() });
      this.snapshots = [{ frame: staged.snapshot, digest: header.snapshot, anchor: header.frozen, epoch: header.epoch,
        confirmed: true, downloads: new Set<string>() }];
      this.published = { frame: frame.slice(), result: { epoch: pin.epoch, pin, recoveryProof: proof }, wrappers: staged.wrappers };
      this.links.clear();
      this.challenges.clear();
      this.rotations.clear();
      return pin;
    });
  }

  refresh(wire: unknown, install: string) {
    this.gate(wire);
    // The adapter verifies fresh proof of possession before calling.
    active(this.state.roster, install);
    return { install, epoch: this.#pin().epoch };
  }

  transitionWrapper(wire: unknown, credential: Credential) {
    this.gate(wire);
    this.authorize(credential);
    const wrapper = this.published?.wrappers.get(credential!.install);
    check(wrapper, 'WRAPPER_TARGET');
    return wrapper.slice();
  }

  erase(wire: unknown, credential: Credential, request: unknown, stepUp: boolean) {
    return this.transact(async () => {
      this.gate(wire);
      this.authorize(credential);
      check(stepUp, 'OWNER_AUTH');
      version(request);
      shape('eraseRequest', request);
      scoped(this.state.scope, request);
      check(request.author === credential?.install, 'MEMBER');
      await authenticate('erase-signature', member(this.state.roster, request.author)?.sign, request);
      check(same(request.anchor, this.state.pin), 'STALE_HEAD', this.state.pin);
      return this.#sweep();
    });
  }

  accountErase(scope: unknown) {
    return this.transact(() => {
      // Hosted has already authenticated the account and performed its account step-up.
      shape('scope', scope);
      scoped(this.state.scope, scope);
      return this.#sweep();
    });
  }

  #sweep() {
    this.erased = true;
    this.journal = [];
    this.snapshots = [];
    this.rotations.clear();
    this.links.clear();
    this.challenges.clear();
    this.published = null;
    this.state = start(this.state.scope, this.state.genesisKey);
    return true;
  }
}
