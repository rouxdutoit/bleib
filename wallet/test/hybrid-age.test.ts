import { bech32 } from '@scure/base';
import { Decrypter, Encrypter, generateX25519Identity, identityToRecipient as ageRecipient } from 'age-encryption';
import { expect, it } from 'vitest';
import { generateHybridIdentity, hybridFileRequired, hybridIdentityRequired, hybridRecipientRequired, hybridWalletRequired, oldTestBackup, oldTestWallet,
  identityToRecipient, requireHybridAgeHeader, seal, unseal } from '../src/age.js';
import { createBackup, openBackup } from '../src/backup.js';
import { parseEnvelope, unwrapIdentity, wrapIdentity } from '../src/crypto.js';

const text = 'A private synthetic sentence.';
const passphrase = 'synthetic hybrid envelope passphrase';
const changeChecksum = (value: string) => value.slice(0, -1) + (value.endsWith('q') ? 'p' : 'q');

function noncanonicalPadding(key: string) {
  const { prefix, words } = bech32.decode(key, false);
  words[words.length - 1]! |= 1;
  return bech32.encode(prefix, words, false);
}

it('validates canonical age keys before every seal, open, or identity conversion', async () => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const ciphertext = await seal(recipient, text);
  expect(identity).toMatch(/^AGE-SECRET-KEY-PQ-1/u);
  expect(recipient).toMatch(/^age1pq1/u);
  expect(recipient).toHaveLength(1959);
  expect(await unseal(identity, ciphertext)).toBe(text);
  const classicalIdentity = await generateX25519Identity();
  for (const invalid of [classicalIdentity, identity.toLowerCase(), changeChecksum(identity.toLowerCase()).toUpperCase(),
    noncanonicalPadding(identity).toUpperCase(), identity + '\n', identity.replace('KEY', 'KEY')]) {
    await expect(identityToRecipient(invalid)).rejects.toThrow(hybridIdentityRequired.en);
    await expect(unseal(invalid, ciphertext)).rejects.toThrow(hybridIdentityRequired.en);
  }
  for (const invalid of [await ageRecipient(classicalIdentity), recipient.toUpperCase(), changeChecksum(recipient),
    noncanonicalPadding(recipient), recipient + '\n']) {
    await expect(seal(invalid, text)).rejects.toThrow(hybridRecipientRequired);
  }
  await expect(wrapIdentity(classicalIdentity, passphrase)).rejects.toThrow(hybridIdentityRequired.en);
});

it('authenticates the version 2 hybrid envelope and rejects unsupported versions and mismatched recipients', async () => {
  const identity = await generateHybridIdentity();
  const envelope = await wrapIdentity(identity, passphrase);
  expect(envelope.version).toBe(2);
  expect(envelope.identity).toHaveLength(154);
  expect(await unwrapIdentity(parseEnvelope(JSON.stringify(envelope)), passphrase)).toBe(identity);
  const classicalRecipient = await ageRecipient(await generateX25519Identity());
  expect(() => parseEnvelope(JSON.stringify({ ...envelope, version: 1, recipient: classicalRecipient }))).toThrow(oldTestWallet);
  expect(() => parseEnvelope(JSON.stringify({ ...envelope, recipient: changeChecksum(envelope.recipient) }))).toThrow(hybridWalletRequired);
  await expect(unwrapIdentity({ ...envelope, recipient: classicalRecipient }, passphrase)).rejects.toThrow(hybridWalletRequired);
  const otherRecipient = await identityToRecipient(await generateHybridIdentity());
  await expect(unwrapIdentity({ ...envelope, recipient: otherRecipient }, passphrase)).rejects.toThrow('could not unlock');
  await expect(unwrapIdentity({ ...envelope, storage: `data-${crypto.randomUUID()}` }, passphrase)).rejects.toThrow('could not unlock');
});

async function ageFile(recipients: string[], plaintext: string) {
  const encrypt = new Encrypter();
  for (const recipient of recipients) encrypt.addRecipient(recipient);
  return encrypt.encrypt(plaintext);
}

it('rejects classical-only, mixed in either order, and multiple hybrid stanzas before opening a file or backup', async () => {
  const hybridIdentity = await generateHybridIdentity();
  const hybrid = await identityToRecipient(hybridIdentity);
  const classicalIdentity = await generateX25519Identity();
  const classical = await ageRecipient(classicalIdentity);
  const backup = await createBackup(hybridIdentity, hybrid, text);
  const wrapper = await unseal(hybridIdentity, backup);
  expect(await openBackup(hybridIdentity, backup)).toBe(text);
  const classicalOnlyFile = await ageFile([classical], wrapper);
  const mixedHybridFirstFile = await ageFile([hybrid, classical], wrapper);
  const mixedClassicalFirstFile = await ageFile([classical, hybrid], wrapper);
  const twoHybridStanzasFile = await ageFile([hybrid, hybrid], wrapper);
  // The competing stanza really opens the same file key with a classical identity.
  const classicalDecrypt = new Decrypter();
  classicalDecrypt.addIdentity(classicalIdentity);
  expect(await classicalDecrypt.decrypt(mixedHybridFirstFile, 'text')).toBe(wrapper);
  const hybridDecrypt = new Decrypter();
  hybridDecrypt.addIdentity(hybridIdentity);
  expect(await hybridDecrypt.decrypt(mixedHybridFirstFile, 'text')).toBe(wrapper);
  for (const invalid of [classicalOnlyFile, mixedHybridFirstFile, mixedClassicalFirstFile, twoHybridStanzasFile]) {
    expect(() => requireHybridAgeHeader(invalid)).toThrow(hybridFileRequired);
    await expect(unseal(hybridIdentity, invalid)).rejects.toThrow(hybridFileRequired);
    await expect(openBackup(hybridIdentity, invalid)).rejects.toThrow(invalid === classicalOnlyFile ? oldTestBackup.en : hybridFileRequired);
  }
  await expect(createBackup(classicalIdentity, hybrid, text)).rejects.toThrow(hybridIdentityRequired.en);
  await expect(createBackup(hybridIdentity, classical, text)).rejects.toThrow(hybridRecipientRequired);
});

it('bounds the header scan and requires the complete binary age header', async () => {
  const identity = await generateHybridIdentity();
  const bytes = await seal(await identityToRecipient(identity), text);
  for (const invalid of [bytes.subarray(0, 1626), Buffer.concat([Buffer.from('\uFEFF'), bytes]),
    Buffer.concat([Buffer.alloc(4096, 65), bytes])]) {
    await expect(unseal(identity, invalid)).rejects.toThrow(hybridFileRequired);
  }
  const largerPayload = 'x'.repeat(4096);
  expect(await unseal(identity, await seal(await identityToRecipient(identity), largerPayload))).toBe(largerPayload);
});
