import { sha256 } from '../../wallet/src/primitives';
import type { RegisteredPasskey } from './vault-crypto';

export const passkeyDomain = 'bleib.dev';
export const passkeyOriginPermission = `https://${passkeyDomain}/*`;

export function passkeyOrigin() {
  if (!FIREFOX) return location.origin;
  // Firefox serializes the SHA-256 nibbles of the manifest ID as a–p.
  const hash = sha256(chrome.runtime.id).replace(/[0-9a-f]/gu, digit =>
    String.fromCharCode(97 + Number.parseInt(digit, 16)));
  return `moz-extension://${hash}`;
}

export const passkeyRp = (key: RegisteredPasskey) => key.rpId ?? location.origin;

export async function requestPasskeyPermission() {
  const permission = { origins: [passkeyOriginPermission] };
  try {
    // A continuation can reuse an existing grant after a hardware prompt consumes activation.
    if (navigator.userActivation?.isActive === false) return await chrome.permissions.contains(permission);
    return await chrome.permissions.request(permission);
  }
  catch { return false; }
}
