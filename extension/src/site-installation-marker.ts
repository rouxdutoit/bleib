const site = 'https://bleib.dev';
if (location.origin === site && window === top) {
  if (FIREFOX) {
    // Firefox does not provide website-to-extension runtime messaging.
    const markInstalled = () => { document.documentElement.dataset.bleibInstalled = 'true'; };
    if (document.documentElement) markInstalled();
    else document.addEventListener('DOMContentLoaded', markInstalled, { once: true });
  }
  const nonce = location.hash.slice(1);
  if (/^[a-f0-9-]{36}$/u.test(nonce) && location.href === site + '/key/#' + nonce) bridge(nonce);
}

function bridge(nonce: string) {
  const receive = (event: MessageEvent) => {
    if (!event.isTrusted || event.source !== window || event.origin !== site ||
        event.data?.type !== 'bleib-key' || event.data.nonce !== nonce || event.ports.length !== 1) return;
    window.removeEventListener('message', receive);
    const port = event.ports[0]!;
    chrome.runtime.onMessage.addListener(function request(message, sender, respond) {
      if (sender.id !== chrome.runtime.id || message?.nonce !== nonce || location.href !== site + '/key/#' + nonce) return;
      if (message.operation === 'ready') { respond(true); return; }
      if (message.operation !== 'create' && message.operation !== 'get') return;
      chrome.runtime.onMessage.removeListener(request);
      port.onmessage = ({ data }) => {
        const result = data?.result;
        try {
          if (data?.nonce !== nonce) return;
          port.close();
          if (!result) { respond({ cancelled: data.cancelled === true }); return; }
          // Chrome runtime messaging uses JSON. Reply only to the requesting
          // extension context, never runtime.sendMessage (a broadcast).
          const prf = result.prf?.length === 32 ? Array.from<number>(result.prf) : undefined;
          if (FIREFOX && prf) clearAfterDelivery(prf, nonce);
          try {
            respond({ id: result.id, algorithm: result.algorithm, enabled: result.enabled, prf,
              clientData: bytes(result.clientData), authenticatorData: bytes(result.authenticatorData),
              signature: bytes(result.signature), publicKey: bytes(result.publicKey) });
          } finally { if (!FIREFOX) prf?.fill(0); }
        } finally { result?.prf?.fill(0); }
      };
      const key = message.publicKey;
      key.challenge = Uint8Array.from(key.challenge);
      key.extensions.prf.eval.first = Uint8Array.from(key.extensions.prf.eval.first);
      const descriptor = key.user ?? key.allowCredentials[0];
      descriptor.id = Uint8Array.from(descriptor.id);
      port.postMessage(message);
      return true;
    });
  };
  window.addEventListener('message', receive);
}

function bytes(value: ArrayBuffer | undefined) {
  return value && value.byteLength <= 4096 ? [...new Uint8Array(value)] : undefined;
}

// Firefox clones sendResponse's value asynchronously. Clearing in the same
// turn replaces the delivered PRF with zeros. Wait for the requester's ack.
function clearAfterDelivery(prf: number[], nonce: string) {
  function clear() {
    prf.fill(0);
    chrome.runtime.onMessage.removeListener(ack);
    window.removeEventListener('pagehide', clear);
    clearTimeout(timeout);
  }
  function ack(message: { operation?: string; nonce?: string }, sender: chrome.runtime.MessageSender, respond: (ok: boolean) => void) {
    if (sender.id !== chrome.runtime.id || message?.operation !== 'received' || message.nonce !== nonce) return;
    clear();
    respond(true);
  }
  const timeout = setTimeout(clear, 2000);
  window.addEventListener('pagehide', clear);
  chrome.runtime.onMessage.addListener(ack);
}
