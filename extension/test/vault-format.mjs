import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: { contents: "export * from './src/vault-crypto'; export { generateHybridIdentity, identityToRecipient } from '../wallet/src/age';",
    resolveDir: new URL('..', import.meta.url).pathname },
  bundle: true, platform: 'node', write: false, format: 'esm',
});
const { generateHybridIdentity, identityToRecipient, wrap, unwrap, withProofDerivation } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const freshProof = () => new Uint8Array(32).fill(17);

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
  const passkey = { id: 'offline_credential', rpId: 'bleib.dev', algorithm: -7, evaluation: Array(32).fill(7), publicKey: Array(91).fill(1) };
  const wrapped = await wrap(identity, recipient, id, freshProof(), passkey);
  assert.equal(wrapped.ciphertext.length, 93);
  assert.equal(await unwrap(recipient, id, wrapped, freshProof(), passkey), identity);
  for (const altered of [{ ...passkey, id: 'other_credential' }, { ...passkey, rpId: 'offline.example' },
    { ...passkey, evaluation: Array(32).fill(8) }, { ...passkey, algorithm: -257 }, { ...passkey, publicKey: Array(91).fill(2) }]) {
    await assert.rejects(unwrap(recipient, id, wrapped, freshProof(), altered), { message: 'proof_failed' });
  }
  await assert.rejects(unwrap(recipient, crypto.randomUUID(), wrapped, freshProof(), passkey), { message: 'proof_failed' });
});
