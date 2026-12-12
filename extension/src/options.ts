import { send } from './messages';

// Store options open the existing bleib window, reusing the same place route as its other entry points.
async function openSettings() {
  const opened = await send({ action: 'open-place', place: 'settings' });
  if (opened.state === 'opened') {
    try {
      const tab = await chrome.tabs.getCurrent();
      if (tab?.id !== undefined) {
        await chrome.tabs.remove(tab.id);
        return;
      }
      window.close();
    } catch { /* A browser may refuse to close this tab; navigate it to Settings instead. */ }
  }
  location.replace(chrome.runtime.getURL('owner.html#settings'));
}

void openSettings();
