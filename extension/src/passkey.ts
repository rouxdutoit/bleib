import { base64url, randomBytes, utf8 } from '../../wallet/src/primitives';
import { ownerMessage } from './owner-transport';

export type RegisteredPasskey = { id: string; evaluation: number[] };
export const canUsePasskey = !FIREFOX && typeof PublicKeyCredential !== 'undefined' && typeof navigator.credentials?.get === 'function';

function decode(id: string) {
  return Uint8Array.from(atob(id.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}

function checkClientData(credential: PublicKeyCredential, challenge: Uint8Array, type: 'get' | 'create') {
  const data = JSON.parse(new TextDecoder().decode(credential.response.clientDataJSON));
  if (data.type !== `webauthn.${type}` || data.crossOrigin === true ||
      data.challenge !== base64url(challenge) || data.origin !== location.origin) throw new Error('Passkey origin changed');
}

async function assertion({ id, evaluation }: RegisteredPasskey) {
  const challenge = randomBytes(32);
  const credential = await navigator.credentials.get({ publicKey: { challenge, timeout: 45_000, userVerification: 'required',
    allowCredentials: [{ id: decode(id), type: 'public-key' }],
    extensions: { prf: { eval: { first: new Uint8Array(evaluation) } } },
  } });
  if (!(credential instanceof PublicKeyCredential) || !(credential.response instanceof AuthenticatorAssertionResponse) ||
      credential.id !== id) throw new Error('Passkey missing');
  checkClientData(credential, challenge, 'get');
  const response = new Uint8Array(credential.response.authenticatorData);
  const rp = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8(location.origin)));
  if (response.length < 37 || !rp.every((byte, index) => byte === response[index]) || (response[32]! & 5) !== 5) {
    throw new Error('Passkey verification failed');
  }
  const output = credential.getClientExtensionResults().prf?.results?.first;
  if (output?.byteLength !== 32) throw new Error('Passkey cannot unlock local data');
  return output instanceof ArrayBuffer ? new Uint8Array(output) : new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
}

async function register() {
  const challenge = randomBytes(32);
  const evaluation = randomBytes(32);
  const credential = await navigator.credentials.create({ publicKey: {
    challenge, rp: { name: 'bleib' }, user: { id: randomBytes(32), name: 'bleib', displayName: 'bleib' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' }, timeout: 45_000,
    attestation: 'none', extensions: { prf: { eval: { first: evaluation } } },
  } });
  if (!(credential instanceof PublicKeyCredential) || !credential.getClientExtensionResults().prf?.enabled) {
    throw new Error('Passkey cannot unlock local data');
  }
  checkClientData(credential, challenge, 'create');
  return { id: credential.id, evaluation: [...evaluation] };
}

export async function usePasskey(passkey?: RegisteredPasskey, passphrase?: string) {
  try {
    const key = passkey ?? await register();
    const bytes = await assertion(key);
    const prf = Array.from(bytes);
    try {
      return await ownerMessage({ action: passkey ? 'vault-passkey-unlock' : 'vault-passkey-enroll', ...key, passphrase, prf });
    } finally {
      bytes.fill(0);
      prf.fill(0);
    }
  } catch {
    return { state: 'passkey_failed' };
  }
}
