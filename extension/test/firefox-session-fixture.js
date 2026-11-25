void (async () => {
  let result = 'blocked';
  try {
    if (chrome.storage.session) {
      const values = await browser.storage.session.get();
      result = 'vaultUnlock' in values ? 'identity-readable' : 'session-readable';
    }
  } catch { /* The extension API can also reject from the isolated world. */ }
  document.documentElement.dataset.sessionProbe = result;
})();
