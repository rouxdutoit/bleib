const siteOrigin = 'https://bleib.dev';

export function installationReply(message: unknown, sender: chrome.runtime.MessageSender, version: string) {
  if (sender.id !== undefined || sender.frameId !== 0 || sender.tab?.incognito || !sender.url) return;
  try {
    if (new URL(sender.url).origin !== siteOrigin || sender.origin !== undefined && sender.origin !== siteOrigin) return;
  } catch {
    return;
  }
  if (typeof message !== 'object' || !message || Array.isArray(message) ||
      Object.keys(message).length !== 1 || !Object.hasOwn(message, 'type') ||
      (message as { type: unknown }).type !== 'bleib-installed') return;
  return { installed: true, version };
}
