// Installed only in temporary test add-ons. Report ceremony metadata without
// handing the test runner credentials or PRF inputs.
(async () => {
  const evidence = {};
  const report = async stage => {
    const status = (await browser.runtime.sendMessage({ action: 'vault-status' })).value;
    evidence.wallet = { ready: status?.phase === 'ready', unlocked: status?.unlocked, passkey: Boolean(status?.passkey) };
    history.replaceState({}, '', '?passkey=' + encodeURIComponent(JSON.stringify({ ...evidence, stage })));
  };
  const create = navigator.credentials.create.bind(navigator.credentials);
  const get = navigator.credentials.get.bind(navigator.credentials);
  navigator.credentials.create = async options => {
    const credential = await create(options);
    evidence.origin = JSON.parse(new TextDecoder().decode(credential.response.clientDataJSON)).origin;
    evidence.rp = options.publicKey.rp.id;
    evidence.rpHash = [...new Uint8Array(credential.response.getAuthenticatorData()).slice(0, 32)]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    evidence.registrationPRF = credential.getClientExtensionResults().prf?.enabled === true;
    return credential;
  };
  navigator.credentials.get = async options => {
    const { extensions, ...publicKey } = options.publicKey;
    // The Gecko softtoken adds PRF extensions to authenticator data after
    // signing it. Keep Gecko's real signature, and supply a test-only PRF
    // result separately in the positive case. The native response is also
    // tested unchanged to ensure that the app rejects the invalid signature.
    const credential = await get(globalThis.bleibFixturePrf ? { ...options, publicKey } : options);
    if (globalThis.bleibFixturePrf) {
      const first = await crypto.subtle.digest('SHA-256', extensions.prf.eval.first);
      Object.defineProperty(credential, 'getClientExtensionResults', { value: () => ({ prf: { results: { first } } }) });
    }
    evidence.assertions = (evidence.assertions ?? 0) + 1;
    evidence.assertionPRFBytes = credential.getClientExtensionResults().prf?.results?.first?.byteLength ?? 0;
    return credential;
  };

  const waitFor = async select => {
    for (let attempt = 0; attempt < 160; attempt++) {
      const match = select();
      if (match) return match;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Passkey setup did not advance. ' + document.querySelector('h1')?.textContent);
  };
  try {
    await waitFor(() => document.querySelector('.setup-actions .primary'));
    await report('create');
    // A created bleib ends on Bring Your Memories. Its Skip needs a trusted click, so the runner presses it.
    const skip = () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Skip');
    const result = await waitFor(() => document.querySelector('.setup-form input[type="password"]') ?? skip());
    if (result instanceof HTMLInputElement) {
      await report('fallback');
      return;
    }
    await report('skip');
    await waitFor(() => document.querySelector('.owner-nav'));
    await report('lock');
    await waitFor(() => document.querySelector('.lock-card button.primary'));
    await report('unlock');
    await waitFor(() => document.querySelector('.owner-nav'));
    await report('done');
  } catch (error) {
    evidence.error = error.message;
    await report('error');
  }
})();
