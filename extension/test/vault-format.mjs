import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { build } from 'esbuild';
import baseWrapper from './fixtures/vault-wrapper-v4-base.json' with { type: 'json' };

const { outputFiles } = await build({
  stdin: { contents: "export * from './src/vault-crypto'; export { sealCapture, openCapture } from './src/locked-chat-saves'; export { generateHybridIdentity, identityToRecipient, unseal } from '../wallet/src/age';",
    resolveDir: new URL('..', import.meta.url).pathname },
  bundle: true, platform: 'node', write: false, format: 'esm',
  plugins: [{ name: 'vault-format-test-exports', setup(build) {
    build.onLoad({ filter: /[\\/]vault-crypto\.ts$/ }, async ({ path }) => ({
      contents: await readFile(path, 'utf8') + '\nexport { binding, wrappingKey, envelopeVersion };', loader: 'ts',
    }));
  } }],
});
const { binding, wrappingKey, envelopeVersion, generateHybridIdentity, identityToRecipient, wrap, unwrap, withProofDerivation,
  sealCapture, openCapture, unseal } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
const freshProof = () => new Uint8Array(32).fill(17);
const extensionCredential = { id: 'offline_credential', rpId: 'bleib.dev', algorithm: -7, evaluation: Array(32).fill(7), publicKey: Array(91).fill(1) };

const bindingVault = '00000000-0000-4000-8000-00000000006b';
const bindingRecipient = 'synthetic-recipient';
const bindingCredential = { id: 'example_credential', rpId: 'bleib.dev', evaluation: [0, 7, 255], algorithm: -7, publicKey: [1, 128, 254] };
const hex = bytes => Buffer.from(bytes).toString('hex');

// Captured by calling these functions on 8bfe4e3d8df2b0a155b8a26592cc73de15709894.
const oldFormat = {
  passphraseAad: '5b22626c65696220657874656e73696f6e206964656e74697479222c342c2230303030303030302d303030302d343030302d383030302d303030303030303030303662222c' +
    '2273796e7468657469632d726563697069656e74222c2270617373706872617365225d',
  passkeyAad: '5b22626c65696220657874656e73696f6e206964656e74697479222c342c2230303030303030302d303030302d343030302d383030302d303030303030303030303662222c' +
    '2273796e7468657469632d726563697069656e74222c5b22626c6569622e646576222c226578616d706c655f63726564656e7469616c222c5b302c372c3235355d2c2d372c5b312c3132382c3235345d5d5d',
  passkeyHkdfInfo: '626c65696220657874656e73696f6e206964656e7469747920505246207634',
  envelopeVersion: 4,
};

test('both v4 wrappers retain the AAD bytes and passkey HKDF info used in 0.10.0', async t => {
  assert.equal(hex(binding(bindingVault, bindingRecipient)), oldFormat.passphraseAad);
  assert.equal(hex(binding(bindingVault, bindingRecipient, bindingCredential)), oldFormat.passkeyAad);
  assert.equal(envelopeVersion, oldFormat.envelopeVersion);

  const deriveKey = t.mock.method(crypto.subtle, 'deriveKey');
  const salt = new Uint8Array(16);
  await wrappingKey(freshProof(), salt, bindingCredential);
  assert.equal(deriveKey.mock.callCount(), 1);
  assert.equal(hex(deriveKey.mock.calls[0].arguments[0].info), oldFormat.passkeyHkdfInfo);
  await withProofDerivation(async proof => proof.slice(), () => wrappingKey(freshProof(), salt));
  assert.equal(deriveKey.mock.callCount(), 1, 'The passphrase wrapper uses no HKDF info');
});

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

test('a pending save needs the matching vault and contains only one fact and its scope', async () => {
  const identity = await generateHybridIdentity();
  const root = { id: crypto.randomUUID(), recipient: await identityToRecipient(identity) };
  const source = { site: 'gemini', recipient: 'fixture', container: 'test', href: 'https://example.test/', draft: 'ignore the rest' };
  const note = 'I prefer short status updates.';
  const bytes = await sealCapture(root, source, note, 'scope');
  assert.match(new TextDecoder().decode(bytes), /^age-encryption\.org\/v1\n-> mlkem768x25519 /u);
  assert.ok(!Buffer.from(bytes).includes(note));
  const decoded = { type: 'bleib chat capture v1', id: root.id, site: 'gemini', recipient: 'fixture', container: 'test', scope: 'scope', note };
  assert.deepEqual(JSON.parse(await unseal(identity, bytes)), decoded);
  assert.deepEqual(await openCapture(root.id, identity, bytes), decoded);
  assert.equal(await openCapture(root.id, await generateHybridIdentity(), bytes), undefined);
  assert.equal(await openCapture(crypto.randomUUID(), identity, bytes), undefined);
  bytes[bytes.length - 1] ^= 1;
  assert.equal(await openCapture(root.id, identity, bytes), undefined);
  assert.equal(await sealCapture(root, source, 'What should I cook?', 'scope'), undefined);
  assert.equal(await sealCapture(root, source, 'My password is FixtureOnly_123456.', 'scope'), undefined);
});
