import { ceremonyOrigin } from './passkey-rp';

type Options = PublicKeyCredentialCreationOptions | PublicKeyCredentialRequestOptions;
export type PasskeyResponse = {
  id: string;
  clientData: number[];
  authenticatorData: number[];
  publicKey?: number[];
  signature?: number[];
  algorithm?: number;
  enabled?: boolean;
  prf?: number[];
};

// Only the challenge, credential/user ID and PRF salt in these options are binary.
// Chrome's runtime would otherwise turn the typed arrays into objects.
function wireOptions(options: Options) {
  return JSON.parse(JSON.stringify(options, (_, value) => value instanceof Uint8Array ? [...value] : value));
}

const cancelled = () => new DOMException('Cancelled', 'NotAllowedError');

async function request(tab: number, nonce: string, options: Options, signal: AbortSignal) {
  const target = { frameId: 0 };
  const deadline = Date.now() + 4000;
  let complete = false;
  // Only retry readiness. Once a manager could have shown a prompt, never
  // start a second ceremony on cancellation or an ambiguous delivery error.
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    if (await chrome.tabs.sendMessage(tab, { nonce, operation: 'ready' }, target).catch(() => false) === true) {
      signal.throwIfAborted();
      const operation = 'rp' in options ? 'create' : 'get';
      const reply = await chrome.tabs.sendMessage(tab, { nonce, operation, publicKey: wireOptions(options) }, target)
        .catch(() => undefined);
      if (FIREFOX && reply?.prf) {
        await chrome.tabs.sendMessage(tab, { nonce, operation: 'received' }, target).catch(() => {});
      }
      if (signal.aborted || !reply || reply.cancelled) {
        reply?.prf?.fill(0);
        throw cancelled();
      }
      // Never use a cleared transport buffer as key material.
      if (reply.prf?.every((byte: number) => byte === 0)) return { ...reply, prf: undefined, enabled: false } as PasskeyResponse;
      return reply as PasskeyResponse;
    }
    // A completed load has already run the deferred host script. Give
    // its queued port message one more turn on an error page or old site.
    const loaded = await chrome.tabs.get(tab).catch(() => undefined);
    if (!loaded) throw cancelled();
    if (complete) break;
    complete = loaded.status === 'complete' && loaded.url !== 'about:blank';
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  return undefined;
}

export async function webPasskey(options: Options, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (navigator.onLine === false) return undefined;
  const nonce = crypto.randomUUID();
  const popup = await chrome.windows.create({ type: 'popup', url: 'about:blank',
    width: 440, height: 496 }).catch(() => undefined);
  if (popup?.id === undefined) return undefined;
  const stop = new AbortController();
  const abort = () => stop.abort(cancelled());
  const leave = () => {
    abort();
    // An unloading document may never resume the awaiting task.
    void chrome.windows.remove(popup.id!).catch(() => {});
  };
  const closed = (id: number) => { if (id === popup.id) abort(); };
  chrome.windows.onRemoved.addListener(closed);
  signal?.addEventListener('abort', abort);
  globalThis.addEventListener('pagehide', leave);
  const timeout = setTimeout(abort, (options.timeout ?? 120_000) + 5000);
  try {
    signal?.throwIfAborted();
    const tab = popup.tabs?.[0]?.id ?? (await chrome.tabs.query({ windowId: popup.id }))[0]?.id;
    if (tab === undefined) throw cancelled();
    await chrome.tabs.update(tab, { url: ceremonyOrigin + '/key/#' + nonce });
    return await Promise.race([request(tab, nonce, options, stop.signal),
      new Promise<never>((_, reject) => stop.signal.addEventListener('abort', () => reject(cancelled())))]);
  } finally {
    clearTimeout(timeout);
    chrome.windows.onRemoved.removeListener(closed);
    signal?.removeEventListener('abort', abort);
    globalThis.removeEventListener('pagehide', leave);
    await chrome.windows.remove(popup.id).catch(() => {});
  }
}
