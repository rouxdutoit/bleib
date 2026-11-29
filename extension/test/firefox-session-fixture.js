void (async () => {
  let result = 'blocked';
  for (const storage of [browser.storage, chrome.storage]) {
    try {
      if (!storage.session) continue;
      const values = await storage.session.get();
      result = 'vaultUnlock' in values ? 'identity-readable' : 'session-readable';
      break;
    } catch { /* The extension API can also reject from the isolated world. */ }
  }
  document.documentElement.dataset.sessionProbe = result;
})();
