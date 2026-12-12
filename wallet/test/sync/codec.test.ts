import { createHash, createHmac, hkdfSync } from 'node:crypto';
import { Encrypter } from 'age-encryption';
import { describe, expect, it } from 'vitest';
import { generateHybridIdentity, identityToRecipient } from '../../src/age.js';
import { canonical } from '../../src/domain.js';
import { as64, decode, decodeBytes, encode, from64, limits, pack, schemaDocument, shape, SyncError, unpack, version } from '../../src/sync/codec.js';
import {
  bytesHash, checkIdentity, deriveMac, gcmOpen, gcmSeal, generateSigningKey, hash, identitySeed, mac, openAt, publicKeyOf,
  sealAt, sign, structured, uuidBytes, verifySignature, without,
} from '../../src/sync/crypto.js';
import type { CommitHeader } from '../../src/sync/types.js';
import { fixedSeed } from './support/keys.js';

// SHA-256 of the canonical JSON Schema published in the reviewed bleib-sync/1 spec.
const publishedSchema = 'fc08909e2353c76ea37af4d6ec3f1d9bdbac4abb52aefe3d8c20f11f94b10980';
const vault = '00000000-0000-4000-8000-000000000001';

function code(work: () => unknown) {
  try {
    work();
  } catch (error) {
    if (error instanceof SyncError) return error.code;
    throw error;
  }
  return null;
}
async function codeOf(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    if (error instanceof SyncError) return error.code;
    throw error;
  }
  return null;
}
const header = (patch: Partial<Record<keyof CommitHeader, unknown>> = {}) => ({
  v: 'bleib-sync/1', suite: 'bleib-sync-suite/1', type: 'commit', account: fixedSeed(40), vault,
  epoch: 1, seq: 2, parent: 'a'.repeat(64), author: '00000000-0000-4000-8000-00000000000b', op: 1,
  bodyHash: 'b'.repeat(64), sig: as64(new Uint8Array(64)), ...patch,
}) as CommitHeader;

describe('canonical JSON', () => {
  it('sorts names by UTF-16 code units and writes -0 as 0', () => {
    expect(encode({ b: 1, a: [true, null, 'x'], 'é': -0, '😀': 2, Z: {} }))
      .toBe('{"Z":{},"a":[true,null,"x"],"b":1,"é":0,"😀":2}');
    expect(decode('{"a":[1,{"b":"c"}]}')).toEqual({ a: [1, { b: 'c' }] });
  });

  it('rejects every value outside the restricted domain', () => {
    const sparse: unknown[] = [];
    sparse[1] = 1;
    const extra = Object.assign([1], { name: 'x' });
    const deep = (depth: number): unknown => depth === 0 ? 1 : [deep(depth - 1)];
    const getter = Object.defineProperty({}, 'a', { get: () => 1, enumerable: true });
    const hidden = Object.defineProperty({}, 'a', { value: 1, enumerable: false });
    for (const value of [1.5, NaN, Infinity, 2 ** 53, -(2 ** 53), { a: undefined }, sparse, extra, '\uD800', { '\uDC00': 1 },
      new Date(0), new Map(), () => 1, 1n, { [Symbol('s')]: 1 }, getter, hidden, deep(33), undefined]) {
      expect(code(() => encode(value))).toBe('CANONICAL');
    }
    expect(encode(deep(32))).toBe('['.repeat(32) + '1' + ']'.repeat(32));
    expect(encode(Object.create(null) as object)).toBe('{}');
  });

  it('accepts a JSON text only when re-encoding gives its exact bytes', () => {
    for (const text of ['{"a":1,"a":1}', '{"b":1,"a":2}', '{ "a":1}', '{"a":1}\n', '-0', '1.0', '1e2', '"\\u0041"',
      '﻿{}', '"\\ud800"', 'nope', '[1,]']) {
      expect(code(() => decode(text))).toBe('CANONICAL');
    }
    expect(code(() => decodeBytes(Uint8Array.of(34, 255, 34)))).toBe('CANONICAL');
    expect(decodeBytes(Uint8Array.of(239, 187, 191, 123, 125))).toBe('﻿{}');
  });

  it('matches the wallet canonical form for valid values', () => {
    const value = { z: [1, 'two', { y: false }], a: null, m: 'Fictional Test Person' };
    expect(encode(value)).toBe(canonical(value));
  });
});

describe('base64url', () => {
  it('round trips every length without padding', () => {
    for (let length = 0; length < 70; length++) {
      const bytes = crypto.getRandomValues(new Uint8Array(length));
      const text = as64(bytes);
      expect(text).toBe(Buffer.from(bytes).toString('base64url'));
      expect([...from64(text)]).toEqual([...bytes]);
    }
    const large = Uint8Array.from({ length: 100_000 }, (_, index) => (index * 7919) & 255);
    expect(from64(as64(large))).toEqual(large);
  });

  it('rejects padding, other alphabets, nonzero trailing bits and impossible lengths', () => {
    for (const text of ['AA==', 'AB', 'AAB', 'A', 'AAAAA', '+/8', 'A A', 'AA\n', 'ÄA']) {
      expect(code(() => from64(text))).toBe('BASE64');
    }
    expect([...from64('AA')]).toEqual([0]);
    expect([...from64('_w')]).toEqual([255]);
  });
});

describe('frames', () => {
  it('packs a four-byte big-endian header length, the canonical header and the body', () => {
    const body = Uint8Array.of(1, 2, 3);
    const frame = pack(header(), body);
    const text = encode(header());
    expect(new DataView(frame.buffer).getUint32(0)).toBe(text.length);
    expect(new TextDecoder().decode(frame.subarray(4, 4 + text.length))).toBe(text);
    const { header: parsed, body: rest } = unpack(frame);
    expect(parsed).toEqual(header());
    expect([...rest]).toEqual([1, 2, 3]);
  });

  it('rejects impossible layouts and limits before parsing', () => {
    const frame = pack(header());
    expect(code(() => unpack(frame.subarray(0, 3)))).toBe('FRAME');
    expect(code(() => unpack(Uint8Array.of(0, 0, 0, 0)))).toBe('FRAME');
    expect(code(() => unpack(frame.subarray(0, frame.length - 1)))).toBe('FRAME');
    expect(code(() => unpack(Uint8Array.of(0, 0, 32, 1)))).toBe('HEADER_LIMIT');
    expect(code(() => pack(header({ author: 'x'.repeat(limits.header) })))).toBe('HEADER_LIMIT');
    const roster = { ...header(), type: 'roster', change: { action: 'revoke', target: vault } };
    delete (roster as Partial<CommitHeader>).op;
    delete (roster as Partial<CommitHeader>).bodyHash;
    expect(unpack(pack(roster as unknown as CommitHeader)).header.type).toBe('roster');
    expect(code(() => unpack(pack(roster as unknown as CommitHeader, Uint8Array.of(0))))).toBe('PAYLOAD_LIMIT');
    expect(code(() => unpack(pack(header(), new Uint8Array(limits.commit + 1))))).toBe('PAYLOAD_LIMIT');
  });

  it('checks version, suite, message class and exact shape', () => {
    expect(code(() => unpack(pack(header({ v: 'bleib-sync/2' }))))).toBe('UPDATE_REQUIRED');
    expect(code(() => unpack(pack(header({ suite: 'other' }))))).toBe('UNKNOWN_SUITE');
    expect(code(() => version({ suite: 'bleib-sync-suite/1' }))).toBe('UPDATE_REQUIRED');
    expect(code(() => unpack(pack(header({ type: 'erase' }))))).toBe('SHAPE');
    expect(code(() => unpack(pack(header({ extra: 1 } as Partial<CommitHeader>))))).toBe('SHAPE');
    expect(code(() => unpack(pack(header({ seq: 0 }))))).toBe('SHAPE');
    expect(code(() => unpack(pack(header({ account: fixedSeed(40).slice(0, -1) + 'B' }))))).toBe('BASE64');
    expect(code(() => unpack(pack(header({ account: as64(new Uint8Array(31)) }))))).toBe('SHAPE');
  });
});

describe('schemas', () => {
  it('publishes exactly the reviewed JSON Schema', () => {
    expect(createHash('sha256').update(canonical(schemaDocument)).digest('hex')).toBe(publishedSchema);
  });

  it('enforces sorted sets, byte limits and exactly one alternative', () => {
    const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
    const restrict = { type: 'withdraw', id: id(1), memory: id(2), heads: [id(3), id(4)] };
    shape('operation', restrict);
    expect(code(() => shape('operation', { ...restrict, heads: [id(4), id(3)] }))).toBe('SHAPE');
    expect(code(() => shape('operation', { ...restrict, heads: [id(3), id(3)] }))).toBe('SHAPE');
    expect(code(() => shape('operation', restrict, 'DECODED_SHAPE'))).toBeNull();
    expect(code(() => shape('operation', { ...restrict, type: 'other' }, 'DECODED_SHAPE'))).toBe('DECODED_SHAPE');
    expect(code(() => shape('deviceName', 'é'.repeat(64)))).toBeNull();
    expect(code(() => shape('deviceName', 'é'.repeat(65)))).toBe('SHAPE');
    expect(code(() => shape('pin', { epoch: 1, seq: 1, head: 'A'.repeat(64) }))).toBe('SHAPE');
    expect(code(() => shape('pin', { epoch: 1.5, seq: 1, head: 'a'.repeat(64) }))).toBe('SHAPE');
  });
});

describe('domain-separated crypto', () => {
  it('prefixes every input with the protocol, purpose and LF', () => {
    const value = { b: 2, a: 1 };
    expect(structured('journal-head', value)).toBe('bleib-sync/1 journal-head\n{"a":1,"b":2}');
    expect(hash('journal-head', value)).toBe(createHash('sha256').update(structured('journal-head', value)).digest('hex'));
    expect(hash('journal-head', value)).not.toBe(hash('payload-context', value));
    const bytes = Uint8Array.of(0, 1, 2);
    expect(bytesHash('payload-body', bytes)).toBe(createHash('sha256')
      .update(Buffer.concat([Buffer.from('bleib-sync/1 payload-body\n'), bytes])).digest('hex'));
    const key = new Uint8Array(32).fill(7);
    expect(mac('payload-mac', key, value)).toBe(createHmac('sha256', key).update(structured('payload-mac', value)).digest('hex'));
    expect(without({ a: 1, sig: 'x' }, 'sig')).toEqual({ a: 1 });
  });

  it('derives the epoch MAC key with HKDF over the identity seed, vault bytes and labelled epoch', async () => {
    const identity = await generateHybridIdentity();
    expect([...uuidBytes(vault)]).toEqual([...Buffer.from(vault.replaceAll('-', ''), 'hex')]);
    const expected = hkdfSync('sha256', identitySeed(identity), uuidBytes(vault), structured('epoch-mac-key', { epoch: 3 }), 32);
    expect(as64(await deriveMac(identity, vault, 3))).toBe(as64(new Uint8Array(expected)));
    expect(code(() => identitySeed('AGE-SECRET-KEY-1' + 'Q'.repeat(58)))).toBe('IDENTITY');
  });

  it('signs with a non-extractable generated key and verifies under the raw public key', async () => {
    const { privateKey, publicKey } = await generateSigningKey();
    expect(privateKey.extractable).toBe(false);
    const raw = await publicKeyOf(publicKey);
    expect(from64(raw)).toHaveLength(32);
    const sig = await sign('erase-signature', privateKey, { a: 1 });
    expect(from64(sig)).toHaveLength(64);
    await verifySignature('erase-signature', raw, sig, { a: 1 });
    expect(await codeOf(() => verifySignature('erase-signature', raw, sig, { a: 2 }))).toBe('SIGNATURE');
    expect(await codeOf(() => verifySignature('journal-commit', raw, sig, { a: 1 }))).toBe('SIGNATURE');
    expect(await codeOf(() => verifySignature('erase-signature', raw, sig + 'A', { a: 1 }))).toBe('SIGNATURE');
    expect(await codeOf(() => verifySignature('erase-signature', undefined, sig, { a: 1 }))).toBe('MEMBER');
  });

  it('seals only to one hybrid recipient and opens only hybrid files as strict UTF-8', async () => {
    const [identity, other] = await Promise.all([generateHybridIdentity(), generateHybridIdentity()]);
    const recipient = await identityToRecipient(identity);
    const body = await sealAt('payload', recipient, { a: 'Fictional' });
    expect(decode(await openAt('payload', identity, body))).toEqual({ a: 'Fictional' });
    expect(await codeOf(() => openAt('payload', other, body))).toBe('DECRYPT');
    expect(await codeOf(() => openAt('wrapper', identity, new Uint8Array(limits.wrapper + 1)))).toBe('PAYLOAD_LIMIT');
    expect(await codeOf(() => openAt('payload', identity, new TextEncoder().encode('age-encryption.org/v1\n')))).toBe('HYBRID');
    expect(await codeOf(() => sealAt('payload', 'age1' + 'q'.repeat(58), {}))).toBe('RECIPIENT');
    expect(await codeOf(() => sealAt('wrapper', recipient, { a: 'x'.repeat(limits.wrapper) }))).toBe('PAYLOAD_LIMIT');
    const encrypter = new Encrypter();
    encrypter.addRecipient(recipient);
    const invalid = await encrypter.encrypt(Uint8Array.of(34, 255, 34));
    expect(await codeOf(() => openAt('payload', identity, invalid))).toBe('CANONICAL');
    expect(await codeOf(() => checkIdentity(other, recipient))).toBe('RECIPIENT_MISMATCH');
    await checkIdentity(identity, recipient);
  });

  it('authenticates AES-256-GCM data and its associated context', async () => {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const aad = new TextEncoder().encode('context');
    const { nonce, box } = await gcmSeal(key, aad, new TextEncoder().encode('Fictional Device'));
    expect(nonce).toHaveLength(12);
    expect(box).toHaveLength(16 + 16);
    expect(new TextDecoder().decode(await gcmOpen(key, nonce, aad, box))).toBe('Fictional Device');
    await expect(gcmOpen(key, nonce, new TextEncoder().encode('other'), box)).rejects.toThrow();
    await expect(gcmOpen(key, new Uint8Array(12), aad, box)).rejects.toThrow();
  });

  it('draws a fresh nonce for every AES-256-GCM seal', async () => {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const aad = new TextEncoder().encode('context');
    const plaintext = new TextEncoder().encode('Fictional Device');
    const seals = await Promise.all(Array.from({ length: 8 }, () => gcmSeal(key, aad, plaintext)));
    expect(new Set(seals.map(seal => Buffer.from(seal.nonce).toString('hex'))).size).toBe(8);
    expect(new Set(seals.map(seal => Buffer.from(seal.box).toString('hex'))).size).toBe(8);
    expect(gcmSeal.length).toBe(3);
  });

  it('keeps the error code as the message and carries optional detail', () => {
    const error = new SyncError('STALE_HEAD', { seq: 1 });
    expect([error.code, error.message, error.detail]).toEqual(['STALE_HEAD', 'STALE_HEAD', { seq: 1 }]);
    expect(error).toBeInstanceOf(Error);
  });
});
