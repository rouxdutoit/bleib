import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import baseWrapper from './fixtures/vault-wrapper-v4-base.json' with { type: 'json' };

const { outputFiles } = await build({
  stdin: { contents: "export * from './src/vault-crypto'; export { generateHybridIdentity, identityToRecipient } from '../wallet/src/age';",
    resolveDir: new URL('..', import.meta.url).pathname },
  bundle: true, platform: 'node', write: false, format: 'esm',
});
const { generateHybridIdentity, identityToRecipient, wrap, unwrap, withProofDerivation } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const freshProof = () => new Uint8Array(32).fill(17);
const extensionCredential = { id: 'offline_credential', rpId: 'bleib.dev', algorithm: -7, evaluation: Array(32).fill(7), publicKey: Array(91).fill(1) };

test('the passphrase wrapper binds the format, vault ID and recipient before returning a hybrid key', async () => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const otherRecipient = await identityToRecipient(await generateHybridIdentity());
  const id = crypto.randomUUID();
  let derived = 0;
  // Deterministic derivation here isolates the AES-GCM binding. Browser acceptance uses the real Argon2id proof.
  await withProofDerivation(async proof => { derived++; return proof.slice(); }, async () => {
    const wrapped = await wrap(identity, recipient, id, freshProof());
    assert.equal(wrapped.version, 4);
    assert.equal(wrapped.ciphertext.length, 93);
    assert.equal(await unwrap(recipient, id, wrapped, freshProof()), identity);
    await assert.rejects(unwrap(recipient, crypto.randomUUID(), wrapped, freshProof()), { message: 'proof_failed' });
    await assert.rejects(unwrap(otherRecipient, id, wrapped, freshProof()), { message: 'proof_failed' });
    assert.equal(derived, 4);
    for (const invalid of [{ ...wrapped, version: 2 }, { ...wrapped, ciphertext: new Uint8Array(90) }]) {
      const proof = freshProof();
      await assert.rejects(unwrap(recipient, id, invalid, proof), { message: 'wallet_format' });
      assert.deepEqual(proof, new Uint8Array(32));
    }
    assert.equal(derived, 4, 'Unsupported wrappers must fail before derivation');
  });
});

test('the passkey wrapper binds the credential, RP and vault ID to the same hybrid format', async () => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const id = crypto.randomUUID();
  const passkey = extensionCredential;
  const wrapped = await wrap(identity, recipient, id, freshProof(), passkey);
  assert.equal(wrapped.ciphertext.length, 93);
  assert.equal(await unwrap(recipient, id, wrapped, freshProof(), passkey), identity);
  for (const altered of [{ ...passkey, id: 'other_credential' }, { ...passkey, rpId: 'offline.example' },
    { ...passkey, evaluation: Array(32).fill(8) }, { ...passkey, algorithm: -257 }, { ...passkey, publicKey: Array(91).fill(2) }]) {
    await assert.rejects(unwrap(recipient, id, wrapped, freshProof(), altered), { message: 'proof_failed' });
  }
  await assert.rejects(unwrap(recipient, crypto.randomUUID(), wrapped, freshProof(), passkey), { message: 'proof_failed' });
});

test('hosted and extension wrappers require their own RP and vault ID', async () => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const vaultId = crypto.randomUUID();
  const hostedCredential = { ...extensionCredential, rpId: 'my.bleib.dev' };
  for (const [credential, otherCredential] of [[hostedCredential, extensionCredential], [extensionCredential, hostedCredential]]) {
    const wrapped = await wrap(identity, recipient, vaultId, freshProof(), credential);
    assert.equal(await unwrap(recipient, vaultId, wrapped, freshProof(), credential), identity);
    await assert.rejects(unwrap(recipient, vaultId, wrapped, freshProof(), otherCredential), { message: 'proof_failed' });
    await assert.rejects(unwrap(recipient, crypto.randomUUID(), wrapped, freshProof(), credential), { message: 'proof_failed' });
  }
});

test('the v4 passkey envelope made at 8bfe4e3 still opens and matches a new wrap byte for byte', async t => {
  const { identity, recipient, vaultId, version, salt, iv, ciphertext } = baseWrapper;
  const bytes = value => Uint8Array.from(Buffer.from(value, 'base64url'));
  const envelope = { version, salt: bytes(salt), iv: bytes(iv), ciphertext: bytes(ciphertext) };
  assert.equal(await unwrap(recipient, vaultId, envelope, freshProof(), extensionCredential), identity);

  // Replay only the fixture's public salt and IV to compare the authenticated format.
  const randomValues = [envelope.salt, envelope.iv];
  t.mock.method(crypto, 'getRandomValues', buffer => {
    const value = randomValues.shift();
    assert.equal(buffer.length, value.length);
    buffer.set(value);
    return buffer;
  }, { times: 2 });
  assert.deepEqual(await wrap(identity, recipient, vaultId, freshProof(), extensionCredential), envelope);
  assert.equal(randomValues.length, 0);
});

test('both wrappers require a lowercase hostname with DNS label and total length limits', async () => {
  const identity = await generateHybridIdentity();
  const recipient = await identityToRecipient(identity);
  const vaultId = crypto.randomUUID();
  const label = 'a'.repeat(63);
  const longestHostname = [label, label, label, 'b'.repeat(61)].join('.');
  assert.equal(longestHostname.length, 253);
  const credential = { ...extensionCredential, rpId: longestHostname };
  const wrapped = await wrap(identity, recipient, vaultId, freshProof(), credential);
  assert.equal(await unwrap(recipient, vaultId, wrapped, freshProof(), credential), identity);

  for (const rpId of [undefined, '', 'My.bleib.dev', 'https://bleib.dev', 'bleib.dev:443', 'bleib.dev/path',
    'bleib..dev', '-bleib.dev', 'bleib-.dev', 'bleib_dev', 'bleib.dev.', 'bleib.dev\n', `${label}a.dev`, longestHostname + 'b']) {
    const malformed = { ...credential, rpId };
    await assert.rejects(wrap(identity, recipient, vaultId, freshProof(), malformed), { message: 'wallet_format' }, JSON.stringify(rpId));
    await assert.rejects(unwrap(recipient, vaultId, wrapped, freshProof(), malformed), { message: 'wallet_format' }, JSON.stringify(rpId));
  }
});
