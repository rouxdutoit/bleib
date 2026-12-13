import { ceremonyOrigin, passkeyOrigin, passkeyOriginPermission } from './passkey-rp';
import { webPasskey, type PasskeyResponse } from './passkey-window';

type Options = PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions;
const bytes = (value: ArrayBuffer) => [...new Uint8Array(value)];

// The extension origin remains available when the site cannot load.
async function localPasskey(options: Options, signal?: AbortSignal): Promise<PasskeyResponse> {
  const credential = 'rp' in options ? await navigator.credentials.create({ signal, publicKey: options })
    : await navigator.credentials.get({ signal, publicKey: options });
  if (!(credential instanceof PublicKeyCredential)) throw new Error('Passkey missing');
  const prf = credential.getClientExtensionResults().prf;
  const first = prf?.results?.first;
  const secret = first instanceof ArrayBuffer ? new Uint8Array(first) :
    first && new Uint8Array(first.buffer, first.byteOffset, first.byteLength);
  try {
    const response = credential.response;
    const common = { id: credential.id, clientData: bytes(response.clientDataJSON) };
    const output = () => secret?.length === 32 ? [...secret] : undefined;
    if ('rp' in options && response instanceof AuthenticatorAttestationResponse) {
      const publicKey = response.getPublicKey();
      return { ...common, authenticatorData: bytes(response.getAuthenticatorData()), algorithm: response.getPublicKeyAlgorithm(),
        publicKey: publicKey ? bytes(publicKey) : undefined, enabled: prf?.enabled, prf: output() };
    }
    if (!('rp' in options) && response instanceof AuthenticatorAssertionResponse) {
      return { ...common, authenticatorData: bytes(response.authenticatorData), signature: bytes(response.signature), prf: output() };
    }
    throw new Error('Passkey missing');
  } finally { secret?.fill(0); }
}

export async function ceremony(options: Options, signal?: AbortSignal) {
  const hosted = !(location.pathname === '/popup.html' && location.hash === '#local-passkey') &&
    await chrome.permissions.contains({ origins: [passkeyOriginPermission] }).catch(() => false);
  const response = hosted && await webPasskey(options, signal);
  if (response) return { response, origin: ceremonyOrigin };
  signal?.throwIfAborted();
  return { response: await localPasskey(options, signal), origin: passkeyOrigin() };
}
