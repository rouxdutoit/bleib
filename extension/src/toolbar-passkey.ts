import { reply, type Reply } from './messages';
import { assertionOptions, assertionProof } from './passkey-assertion';
import { actionDigest, passkeyBytes } from './passkey-proof';
import { ceremonyOrigin } from './passkey-rp';
import { webPasskey } from './passkey-window';
import type { RegisteredPasskey } from './vault-crypto';

// A native action popup disappears as soon as the prompt window takes focus.
// Its worker finishes just this unlock, with the original popup's caller slot.
export async function toolbarPasskey(send: (message: Record<string, unknown>) => Promise<Reply>) {
  const status = await send({ action: 'vault-status' });
  const key = (status.value as { passkey?: RegisteredPasskey } | undefined)?.passkey;
  if (!key) return reply('passkey_failed');
  const message = { action: 'vault-passkey-unlock' };
  const start = await send({ action: 'vault-passkey-challenge', digest: actionDigest(message), unlock: true });
  if (start.state !== 'owner_ok') return start;
  const challenge = passkeyBytes(start.value, 32);
  // Keep the Chrome worker alive through a slow device or phone prompt.
  const alive = setInterval(() => void chrome.runtime.getPlatformInfo(), 20_000);
  try {
    const response = await webPasskey(assertionOptions(key, challenge));
    if (!response) {
      // A worker has no navigator.credentials. Reuse the locked popup as a
      // persistent extension window for the offline request.
      await chrome.windows.create({ type: 'popup', url: chrome.runtime.getURL('popup.html#local-passkey'), width: 400, height: 340 });
      return reply('opened');
    }
    const proof = await assertionProof(key, challenge, response, ceremonyOrigin);
    try {
      const result = await send({ ...message, proof });
      // Return to the toolbar search when the browser supports reopening it.
      if (result.state === 'owner_ok') await chrome.action.openPopup?.().catch(() => {});
      return result;
    } finally { proof.prf.fill(0); }
  } finally {
    clearInterval(alive);
  }
}
