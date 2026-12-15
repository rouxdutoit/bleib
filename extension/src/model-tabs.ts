import { closeModels, modelsActive } from './model-client';
import { destination, providers } from './providers';

// A presenter may switch to a different tab briefly. Keep the bounded idle period
// while a chat exists, but release the worker when the last chat goes away.
export function watchModelTabs(patterns: string[]) {
  let revision = 0;
  async function check() {
    const current = ++revision;
    if (!modelsActive()) return;
    const tabs = await chrome.tabs.query({ url: patterns });
    if (revision !== current || !modelsActive()) return;
    if (!tabs.some(tab => {
      const route = tab.url && !tab.incognito && !tab.discarded && destination(tab.url);
      return route && providers[route.site].route.test(route.path);
    })) closeModels();
  }
  const changed = () => { void check().catch(() => {}); };
  chrome.tabs.onRemoved.addListener(changed);
  chrome.tabs.onUpdated.addListener((_, info) => {
    if (info.url || info.discarded !== undefined || info.status === 'complete') changed();
  });
}
