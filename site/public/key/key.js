(() => {
  'use strict';
  const nonce = location.hash.slice(1);
  if (window !== top || location.href !== 'https://bleib.dev/key/#' + nonce || !/^[a-f0-9-]{36}$/.test(nonce)) return;

  // Only the isolated bridge in this document gets the return port. Never
  // broadcast a credential or the PRF output as a window message.
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = async ({ data }) => {
    if (data?.nonce !== nonce) return;
    port1.onmessage = null;
    const { operation, publicKey } = data;
    let secret;
    try {
      const credential = operation === 'create'
        ? await navigator.credentials.create({ publicKey })
        : await navigator.credentials.get({ publicKey });
      const prf = credential.getClientExtensionResults?.()?.prf;
      const first = prf?.results?.first;
      if (first) secret = ArrayBuffer.isView(first)
        ? new Uint8Array(first.buffer, first.byteOffset, first.byteLength) : new Uint8Array(first);
      const response = credential.response;
      const result = {
        id: credential.id, clientData: response.clientDataJSON,
        enabled: prf?.enabled === true, prf: secret?.byteLength === 32 ? secret : undefined,
        ...operation === 'create' ? {
          authenticatorData: response.getAuthenticatorData(),
          algorithm: response.getPublicKeyAlgorithm(), publicKey: response.getPublicKey(),
        } : { authenticatorData: response.authenticatorData, signature: response.signature },
      };
      port1.postMessage({ nonce, result });
    } catch (error) {
      port1.postMessage({ nonce, cancelled: ['NotAllowedError', 'AbortError'].includes(error?.name) });
    } finally {
      secret?.fill(0);
      port1.close();
    }
  };
  window.postMessage({ type: 'bleib-key', nonce }, 'https://bleib.dev', [port2]);
})();
