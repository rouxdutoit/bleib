import { randomBytes } from '../../wallet/src/primitives';
import { actionDigest, checkAuthenticatorData, checkClientData, passkeyAlgorithm, passkeyChallengeLifetime, type Assertion, type Creation } from './passkey-proof';
import { ownerMessage } from './owner-transport';
import type { RegisteredPasskey } from './vault-crypto';
import { passkeyDomain, requestPasskeyPermission } from './passkey-rp';

const browserVersion = Number(/(?:Firefox|Chrome)\/(\d+)/u.exec(navigator.userAgent)?.[1]);
export const canUsePasskey = (!FIREFOX || browserVersion >= 150) && typeof PublicKeyCredential !== 'undefined' &&
  typeof navigator.credentials?.get === 'function' && typeof navigator.credentials?.create === 'function';
export const canRegisterPasskey = canUsePasskey && browserVersion >= (FIREFOX ? 150 : 122);

export async function offerPasskey() {
  if (!canRegisterPasskey) return false;
  const api = PublicKeyCredential as typeof PublicKeyCredential & {
    getClientCapabilities?: () => Promise<Record<string, boolean>>;
  };
  try {
    const capabilities = await api.getClientCapabilities?.();
    if (capabilities?.['extension:prf'] === false) return false;
    if (capabilities?.userVerifyingPlatformAuthenticator || capabilities?.hybridTransport ||
        capabilities?.passkeyPlatformAuthenticator) return true;
    if (await api.isUserVerifyingPlatformAuthenticatorAvailable?.()) return true;
    // Older clients cannot report hybrid support. A USB key can also work without a platform authenticator.
    return capabilities?.['extension:prf'] === true || capabilities?.hybridTransport !== false;
  } catch {
    return false;
  }
}

function decode(id: string) {
  return Uint8Array.from(atob(id.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}

const prfBytes = (output: BufferSource | undefined) => output instanceof ArrayBuffer ? new Uint8Array(output) :
  output && new Uint8Array(output.buffer, output.byteOffset, output.byteLength);

async function assertion(key: RegisteredPasskey, challenge: Uint8Array<ArrayBuffer>, signal?: AbortSignal): Promise<Assertion> {
  const { id, evaluation, rpId } = key;
  const publicKey: PublicKeyCredentialRequestOptions & { hints: string[] } = { challenge, hints: ['client-device'], timeout: passkeyChallengeLifetime, userVerification: 'required',
    rpId,
    allowCredentials: [{ id: decode(id), type: 'public-key' }],
    extensions: { prf: { eval: { first: new Uint8Array(evaluation) } } },
  };
  const credential = await navigator.credentials.get({ signal, publicKey });
  if (!(credential instanceof PublicKeyCredential) || !(credential.response instanceof AuthenticatorAssertionResponse) ||
      credential.id !== id) throw new Error('Passkey missing');
  const { clientDataJSON, authenticatorData, signature } = credential.response;
  const output = credential.getClientExtensionResults().prf?.results?.first;
  const bytes = prfBytes(output);
  try {
    checkClientData(clientDataJSON, challenge, 'get');
    await checkAuthenticatorData(new Uint8Array(authenticatorData), key);
    if (bytes?.byteLength !== 32) throw new Error('Passkey cannot unlock local data');
    return { id, clientData: [...new Uint8Array(clientDataJSON)], authenticatorData: [...new Uint8Array(authenticatorData)],
      signature: [...new Uint8Array(signature)], prf: [...bytes] };
  } finally { bytes?.fill(0); }
}

// Creates the credential with PRF evaluated for the wallet's salt. Authenticators that evaluate PRF during create
// (CTAP 2.2 hmac-secret-mc, Google Password Manager, iCloud Keychain, Windows Hello) return the same output a later
// assertion with the same salt and user verification returns, so that output wraps the key and setup needs one
// prompt. Others report PRF enabled without a result, and the caller asks for one assertion as before.
async function register(signal?: AbortSignal): Promise<{ key: RegisteredPasskey; challenge: Uint8Array<ArrayBuffer>; creation?: Creation }> {
  const challenge = randomBytes(32);
  const evaluation = randomBytes(32);
  const options: PublicKeyCredentialCreationOptions & { hints: string[] } = {
    challenge, hints: ['client-device'], rp: { id: passkeyDomain, name: 'bleib' },
    user: { id: randomBytes(32), name: 'bleib', displayName: document.documentElement.lang === 'de' ? 'Dein bleib' : 'Your bleib' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 45_000,
    attestation: 'none', extensions: { prf: { eval: { first: evaluation } } },
  };
  const credential = await navigator.credentials.create({ signal, publicKey: options });
  if (!(credential instanceof PublicKeyCredential) || !(credential.response instanceof AuthenticatorAttestationResponse)) {
    throw new Error('Passkey missing');
  }
  const prf = credential.getClientExtensionResults().prf;
  const bytes = prfBytes(prf?.results?.first);
  try {
    const { clientDataJSON } = credential.response;
    checkClientData(clientDataJSON, challenge, 'create');
    const publicKey = credential.response.getPublicKey();
    const algorithm = credential.response.getPublicKeyAlgorithm();
    // A result proves PRF works even where a client leaves out "enabled".
    if (!(prf?.enabled || bytes?.byteLength === 32) || !publicKey || !passkeyAlgorithm(algorithm)) {
      throw new Error('Passkey cannot unlock local data');
    }
    const key: RegisteredPasskey = { id: credential.id, rpId: passkeyDomain, evaluation: [...evaluation], algorithm, publicKey: [...new Uint8Array(publicKey)] };
    const authenticatorData = new Uint8Array(credential.response.getAuthenticatorData());
    await checkAuthenticatorData(authenticatorData, key);
    if (bytes?.byteLength !== 32) return { key, challenge };
    return { key, challenge, creation: { id: key.id, clientData: [...new Uint8Array(clientDataJSON)],
      authenticatorData: [...authenticatorData], prf: [...bytes] } };
  } finally { bytes?.fill(0); }
}

export async function registerAndUse(message: Record<string, unknown>, send = ownerMessage, signal?: AbortSignal) {
  let secret: number[] | undefined;
  try {
    if (!await requestPasskeyPermission() || signal?.aborted) return { state: 'cancelled' };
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
    return { state: 'passkey_failed' };
  } finally { secret?.fill(0); }
}

export async function passkeyAction(passkey: RegisteredPasskey, message: Record<string, unknown>, signal?: AbortSignal) {
  try {
    if (passkey.rpId && !await requestPasskeyPermission()) return { state: 'cancelled' };
    let challenge = randomBytes(32);
    const legacy = !passkey.publicKey && message.action === 'vault-passkey-unlock';
    if (!legacy) {
      const start = await ownerMessage({ action: 'vault-passkey-challenge', digest: actionDigest(message), unlock: message.action === 'vault-passkey-unlock' });
      if (start.state !== 'owner_ok') return start;
      challenge = Uint8Array.from(start.value as number[]);
    }
    const proof = await assertion(passkey, challenge, signal);
    try {
      if (signal?.aborted) return { state: 'cancelled' };
      return await ownerMessage({ ...message, proof });
    } finally { proof.prf.fill(0); }
  // A request the page withdrew (Other Ways to Unlock, Escape) is the person's choice, not a failure.
  } catch { return { state: signal?.aborted ? 'cancelled' : 'passkey_failed' }; }
}
