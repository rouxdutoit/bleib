import { sha256 } from '../../wallet/src/primitives';

export const passkeyDomain = 'bleib.dev';
export const ceremonyOrigin = `https://${passkeyDomain}`;
export const passkeyOriginPermission = `https://${passkeyDomain}/*`;

export function passkeyOrigin() {
  if (!FIREFOX) return location.origin;
  // Firefox serializes the SHA-256 nibbles of the manifest ID as a–p.
  const hash = sha256(chrome.runtime.id).replace(/[0-9a-f]/gu, digit =>
    String.fromCharCode(97 + Number.parseInt(digit, 16)));
  return `moz-extension://${hash}`;
}

// bleib.dev is a required host, granted at install. Both browsers let a person
// withdraw it later, so a withdrawn grant is asked for again from the click.
export async function requestPasskeyPermission() {
  const permission = { origins: [passkeyOriginPermission] };
  try {
    if (await chrome.permissions.contains(permission)) return true;
    if (navigator.userActivation?.isActive === false) return false;
    return await chrome.permissions.request(permission);
  }
  catch { return false; }
}
