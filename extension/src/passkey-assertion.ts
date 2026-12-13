import { checkAuthenticatorData, checkClientData, passkeyBytes, passkeyChallengeLifetime, type Assertion } from './passkey-proof';
import type { RegisteredPasskey } from './vault-crypto';
import type { PasskeyResponse } from './passkey-window';

function decode(id: string) {
  return Uint8Array.from(atob(id.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}

export class MissingPrf extends Error {}

export function assertionOptions(key: RegisteredPasskey, challenge: Uint8Array<ArrayBuffer>) {
  const { id, evaluation, rpId } = key;
  const publicKey: PublicKeyCredentialRequestOptions = { challenge, timeout: passkeyChallengeLifetime, userVerification: 'required',
    rpId,
    allowCredentials: [{ id: decode(id), type: 'public-key' }],
    extensions: { prf: { eval: { first: new Uint8Array(evaluation) } } },
  };
  return publicKey;
}

export async function assertionProof(key: RegisteredPasskey, challenge: Uint8Array<ArrayBuffer>,
  response: PasskeyResponse, origin: string): Promise<Assertion> {
  const { id } = key;
  try {
    if (response.id !== id || !response.signature) throw new Error('Passkey missing');
    checkClientData(passkeyBytes(response.clientData, 1, 4096), challenge, 'get', origin);
    await checkAuthenticatorData(passkeyBytes(response.authenticatorData, 37, 4096), key);
    if (response.prf?.length !== 32) throw new MissingPrf();
    return { id, clientData: response.clientData, authenticatorData: response.authenticatorData,
      signature: response.signature, prf: [...response.prf] };
  } finally { response.prf?.fill(0); }
}
