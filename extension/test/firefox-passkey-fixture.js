// Installed only in temporary test add-ons. Report ceremony metadata without
// handing the test runner credentials or PRF inputs.
(async () => {
  const evidence = { outputs: 0, replies: 0 };
  // Guard against erasing the sender's copy before Firefox clones a reply.
  const send = chrome.tabs.sendMessage.bind(chrome.tabs);
  chrome.tabs.sendMessage = async (tab, message, target) => {
    const reply = await send(tab, message, target);
    if (message.operation === 'get') evidence.replies++;
    if (message.operation === 'get' && reply?.prf?.some(byte => byte !== 0)) evidence.outputs++;
    return reply;
  };
  const report = async stage => {
    const status = (await browser.runtime.sendMessage({ action: 'vault-status' })).value;
    evidence.wallet = { ready: status?.phase === 'ready', unlocked: status?.unlocked, passkey: Boolean(status?.passkey) };
    history.replaceState({}, '', '?passkey=' + encodeURIComponent(JSON.stringify({ ...evidence, stage })));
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
    // A created bleib ends on Bring Your Memories. Its Not Now needs a trusted click, so the runner presses it.
    const skip = () => [...document.querySelectorAll('button')].find(button => button.textContent === 'Not Now');
    // The passphrase step now opens on bleib's suggested passphrase (founder, loop 5).
    // Since 0.10.2 import is inline, so a created bleib can land straight in the library.
    const result = await waitFor(() => document.querySelector('.setup-form input[type="password"], .setup-form .suggested-passphrase') ?? skip() ?? document.querySelector('.owner-nav'));
    if (result instanceof HTMLInputElement || result instanceof HTMLTextAreaElement) {
      await report('fallback');
      return;
    }
    if (result instanceof HTMLButtonElement) {
      await report('skip');
      await waitFor(() => document.querySelector('.owner-nav'));
    }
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
