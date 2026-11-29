import { reply, type Reply } from './messages';
import { deriveInWorker, proofChannel, type DeriveKey, type ToOwner, type ToVault } from './vault-proof';

// Chrome's service worker has no Worker constructor. The requesting owner
// document provides a short-lived worker through its private extension port.
export function sendWithProof(request: Record<string, unknown>): Promise<Reply> {
  return new Promise(resolve => {
    const port = chrome.runtime.connect({ name: proofChannel });
    const stop = new AbortController();
    port.onDisconnect.addListener(() => {
      stop.abort();
      resolve(reply('unavailable'));
    });
    port.onMessage.addListener(async (message: ToOwner) => {
      if ('reply' in message) {
        resolve(message.reply);
        stop.abort();
        port.disconnect();
        return;
      }
      const proof = Uint8Array.from(message.proof);
      message.proof.fill(0);
      const result = await deriveInWorker(proof, Uint8Array.from(message.salt), stop.signal).catch(() => undefined);
      proof.fill(0);
      const key = result ? Array.from(result) : null;
      result?.fill(0);
      try {
        if (!stop.signal.aborted) port.postMessage({ key } satisfies ToVault);
      } catch { port.disconnect(); resolve(reply('unavailable')); }
      finally { key?.fill(0); }
    });
    port.postMessage({ request } satisfies ToVault);
  });
}

export function serveProof(port: chrome.runtime.Port,
  dispatch: (message: Record<string, unknown>, derive: DeriveKey) => Promise<Reply>) {
  let started = false;
  let disconnected = false;
  let pending: ((key?: number[] | null) => void) | undefined;
  port.onDisconnect.addListener(() => { disconnected = true; pending?.(); });
  const derive: DeriveKey = (proof, salt) => new Promise((resolve, reject) => {
    const finish = (key?: number[] | null) => {
      clearTimeout(timer);
      pending = undefined;
      if (Array.isArray(key) && key.length === 32 && key.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
        resolve(Uint8Array.from(key));
        key.fill(0);
      } else reject(new Error('Passphrase derivation failed'));
    };
    const timer = setTimeout(finish, 12_000);
    pending = finish;
    if (disconnected) { finish(); return; }
    const bytes = Array.from(proof);
    try { port.postMessage({ proof: bytes, salt: Array.from(salt) } satisfies ToOwner); }
    catch { finish(); }
    finally { bytes.fill(0); }
  });
  port.onMessage.addListener((message: ToVault) => {
    if (!message || typeof message !== 'object') return;
    if ('key' in message) { pending?.(message.key); return; }
    if (started) return;
    started = true;
    void dispatch(message.request, derive).then(response => {
      if (!disconnected) port.postMessage({ reply: response } satisfies ToOwner);
    }).catch(() => port.disconnect());
  });
}
