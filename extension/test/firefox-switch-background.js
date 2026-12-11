// Only the temporary Firefox addon loads this script. The product consumes the same one-use tab flag
// when the person chooses Switch It Off in bleib.
chrome.runtime.onConnect.addListener(port => {
  const { url, tab } = port.sender ?? {};
  if (port.name !== 'bleib-fixture-switch' || !url || tab?.id === undefined) return;
  const frame = new URL(url);
  const site = frame.searchParams.get('site');
  const target = new URL(tab.url);
  if (url.split('?')[0] !== chrome.runtime.getURL('fixture-switch.html') || target.hostname !== '127.0.0.1' ||
      !['chatgpt', 'claude', 'gemini'].includes(site) || !target.pathname.startsWith('/' + site + '/')) return;
  void chrome.storage.session.set({ autoSwitchOffV1: { site, tab: tab.id, expires: Date.now() + 60_000 } })
    .then(() => port.postMessage('authorized'), () => port.postMessage('storage_failed'));
});
