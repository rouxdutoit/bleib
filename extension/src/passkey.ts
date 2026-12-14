import { randomBytes } from '../../wallet/src/primitives';
import { assertionOptions, assertionProof, MissingPrf } from './passkey-assertion';
import { ceremony } from './passkey-ceremony';
import { actionDigest, passkeyBytes, credentialId, checkAuthenticatorData, checkClientData, passkeyAlgorithm, type Creation } from './passkey-proof';
import { ownerMessage } from './owner-transport';
import type { RegisteredPasskey } from './vault-crypto';
import { passkeyDomain, requestPasskeyPermission } from './passkey-rp';

const browserVersion = Number(/(?:Firefox|Chrome)\/(\d+)/u.exec(navigator.userAgent)?.[1]);
export const canUsePasskey = (!FIREFOX || browserVersion >= 150) && typeof PublicKeyCredential !== 'undefined' &&
  typeof navigator.credentials?.get === 'function' && typeof navigator.credentials?.create === 'function';
export const canRegisterPasskey = canUsePasskey && browserVersion >= (FIREFOX ? 150 : 122);

async function assertion(key: RegisteredPasskey, challenge: Uint8Array<ArrayBuffer>, signal?: AbortSignal) {
  const { response, origin } = await ceremony(assertionOptions(key, challenge), signal);
  return assertionProof(key, challenge, response, origin);
}

// Creates the credential with PRF evaluated for the wallet's salt. Authenticators that evaluate PRF during create
// (CTAP 2.2 hmac-secret-mc, Google Password Manager, iCloud Keychain, Windows Hello) return the same output a later
// assertion with the same salt and user verification returns, so that output wraps the key and setup needs one
// prompt. Others report PRF enabled without a result, and the caller asks for one assertion as before.
async function register(signal?: AbortSignal): Promise<{ key: RegisteredPasskey; challenge: Uint8Array<ArrayBuffer>; creation?: Creation }> {
  const challenge = randomBytes(32);
  const evaluation = randomBytes(32);
  const options: PublicKeyCredentialCreationOptions = {
    challenge, rp: { id: passkeyDomain, name: 'bleib' },
    user: { id: randomBytes(32), name: 'bleib', displayName: document.documentElement.lang === 'de' ? 'Dein bleib' : 'Your bleib' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 45_000,
    attestation: 'none', extensions: { prf: { eval: { first: evaluation } } },
  };
  const { response, origin } = await ceremony(options, signal);
  try {
    const { id, clientData, authenticatorData, algorithm, publicKey, prf } = response;
    checkClientData(passkeyBytes(clientData, 1, 4096), challenge, 'create', origin);
    if (!credentialId(id) || !publicKey || !passkeyAlgorithm(algorithm)) throw new Error('Passkey missing');
    const key: RegisteredPasskey = { id, rpId: passkeyDomain, evaluation: [...evaluation], algorithm, publicKey };
    await checkAuthenticatorData(passkeyBytes(authenticatorData, 55, 4096), key);
    if (prf?.length === 32) return { key, challenge, creation: { id, clientData, authenticatorData, prf: [...prf] } };
    if (!response.enabled) throw new MissingPrf();
    return { key, challenge };
  } finally { response.prf?.fill(0); }
}

export async function registerAndUse(message: Record<string, unknown>, send = ownerMessage, signal?: AbortSignal) {
  let secret: number[] | undefined;
  try {
    await requestPasskeyPermission();
    signal?.throwIfAborted();
    const { key, challenge: created, creation } = await register(signal);
    if (creation) {
      secret = creation.prf;
      if (signal?.aborted) return { state: 'cancelled' };
      return await send({ ...message, key, creation, registrationChallenge: [...created] });
    }
    const challenge = randomBytes(32);
    const registration = await assertion(key, challenge, signal);
    secret = registration.prf;
    if (signal?.aborted) return { state: 'cancelled' };
    return await send({ ...message, key, registration, registrationChallenge: [...challenge] });
  } catch (error) {
    if (signal?.aborted || error instanceof DOMException && error.name === 'NotAllowedError') return { state: 'cancelled' };
    return { state: error instanceof MissingPrf ? 'passkey_no_prf' : 'passkey_failed' };
  } finally { secret?.fill(0); }
}

export async function passkeyAction(passkey: RegisteredPasskey, message: Record<string, unknown>, signal?: AbortSignal) {
  try {
    const granted = await requestPasskeyPermission();
    signal?.throwIfAborted();
    if (granted && message.action === 'vault-passkey-unlock' && location.pathname === '/popup.html' && !await chrome.tabs.getCurrent()) {
      return await ownerMessage({ action: 'toolbar-passkey' });
    }
    const start = await ownerMessage({ action: 'vault-passkey-challenge', digest: actionDigest(message), unlock: message.action === 'vault-passkey-unlock' });
    if (start.state !== 'owner_ok') return start;
    const proof = await assertion(passkey, Uint8Array.from(start.value as number[]), signal);
    try {
      if (signal?.aborted) return { state: 'cancelled' };
      return await ownerMessage({ ...message, proof });
    } finally { proof.prf.fill(0); }
  // A request the page withdrew (Other Ways to Unlock, Escape) is the person's choice, not a failure.
  } catch (error) { return { state: signal?.aborted ? 'cancelled' : error instanceof MissingPrf ? 'passkey_no_prf' : 'passkey_failed' }; }
}
