// Paste access is asked once for an import checklist and handed back when it ends (store notes: clipboardRead).
export const clipboard: chrome.permissions.Permissions = { permissions: ['clipboardRead'] };

export function releaseClipboard() {
  if (!FIREFOX) void chrome.permissions.remove(clipboard).catch(() => false);
}

// A checklist can also end with its window: once no bleib window is left open (or at the next browser start), the
// worker hands paste access back, and a checklist picked up later asks again (loop 4 security P2-5).
export async function releaseClipboardWithoutWindow(closedTab?: number) {
  if (FIREFOX || !chrome.runtime.getContexts || !await chrome.permissions.contains(clipboard)) return;
  const owner = chrome.runtime.getURL('owner.html');
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] });
  if (contexts.some(context => context.tabId !== closedTab && context.documentUrl?.split('#')[0] === owner)) return;
  await chrome.permissions.remove(clipboard);
}
