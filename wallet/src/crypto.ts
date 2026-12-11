import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { HybridFormatError, hybridIdentityLength, hybridIdentityRequired, hybridWalletRequired, identityToRecipient,
  isHybridRecipient, oldTestWallet, OldTestFormatError } from './age.js';
import { z } from 'zod';
import { UserError } from './domain.js';

const envelopeSchema = z.strictObject({
  version: z.literal(2),
  recipient: z.string().refine(isHybridRecipient),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  nonce: z.string().regex(/^[0-9a-f]{24}$/),
  tag: z.string().regex(/^[0-9a-f]{32}$/),
  identity: z.string().length(hybridIdentityLength * 2).regex(/^[0-9a-f]+$/u),
  storage: z.string().regex(/^data-[0-9a-f-]{36}$/u).optional(),
});

type Envelope = z.infer<typeof envelopeSchema>;
const derive = promisify<Buffer, Buffer, number, Parameters<typeof scrypt>[3], Buffer>(scrypt);
const parameters = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 ** 2 };
const binding = (recipient: string, storage?: Envelope['storage']) =>
  Buffer.from(`bleib wallet identity hybrid v2\0${recipient}\0${storage ?? ''}`);

function checkPassphrase(passphrase: string) {
  if (passphrase.length < 12 || Buffer.byteLength(passphrase) > 1024) {
    throw new UserError('Use a passphrase of at least 12 characters and at most 1,024 bytes.');
  }
}

async function deriveKey(passphrase: string, salt: Buffer) {
  const bytes = Buffer.from(passphrase);
  try {
    return await derive(bytes, salt, 32, parameters);
  } finally {
    bytes.fill(0);
  }
}

export async function wrapIdentity(identity: string, passphrase: string, storage?: Envelope['storage']): Promise<Envelope> {
  checkPassphrase(passphrase);
  const recipient = await identityToRecipient(identity);
  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const key = await deriveKey(passphrase, salt);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    cipher.setAAD(binding(recipient, storage));
    const encrypted = Buffer.concat([cipher.update(identity, 'utf8'), cipher.final()]);
    return {
      version: 2, recipient, salt: salt.toString('hex'), nonce: nonce.toString('hex'),
      tag: cipher.getAuthTag().toString('hex'), identity: encrypted.toString('hex'), storage,
    };
  } finally {
    key.fill(0);
  }
}

function validateEnvelope(value: unknown) {
  if (value && typeof value === 'object' && 'version' in value && value.version === 1 && 'recipient' in value &&
      typeof value.recipient === 'string' && /^age1[0-9a-z]{58}$/u.test(value.recipient)) {
    throw new OldTestFormatError(oldTestWallet);
  }
  const envelope = envelopeSchema.safeParse(value);
  if (!envelope.success) throw new HybridFormatError(hybridWalletRequired);
  return envelope.data;
}

export function parseEnvelope(json: string) {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new HybridFormatError(hybridWalletRequired);
  }
  return validateEnvelope(value);
}

export async function unwrapIdentity(envelope: Envelope, passphrase: string) {
  validateEnvelope(envelope);
  checkPassphrase(passphrase);
  const identity = await decryptIdentity(envelope, passphrase);
  if (await identityToRecipient(identity) !== envelope.recipient) throw new HybridFormatError(hybridIdentityRequired.en);
  return identity;
}

async function decryptIdentity(envelope: Envelope, passphrase: string) {
  const key = await deriveKey(passphrase, Buffer.from(envelope.salt, 'hex'));
  try {
    const cipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.nonce, 'hex'));
    cipher.setAAD(binding(envelope.recipient, envelope.storage));
    cipher.setAuthTag(Buffer.from(envelope.tag, 'hex'));
    const plaintext = Buffer.concat([cipher.update(Buffer.from(envelope.identity, 'hex')), cipher.final()]);
    try {
      return plaintext.toString('utf8');
    } finally {
      plaintext.fill(0);
    }
  } catch {
    throw new UserError('The passphrase could not unlock this wallet.');
  } finally {
    key.fill(0);
  }
}

export { generateIdentity, identityToRecipient, seal, unseal } from './age.js';
export { journalKey } from './primitives.js';
