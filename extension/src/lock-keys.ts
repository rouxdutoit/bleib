// One shortcut story: Lock bleib is the browser command Alt+Shift+L (⌥⇧L on a Mac), so it works from any tab, and every
// place that shows the shortcut reads the key the person actually has, after any change at chrome://extensions/shortcuts.
export type KeyEquivalent = { label: string; keys: string };

const mac = /Mac/u.test(navigator.platform);
const symbols: Record<string, string> = { '⌃': 'Control+', '⌥': 'Alt+', '⇧': 'Shift+', '⌘': 'Meta+' };

// Chrome reports "Alt+Shift+L" (or "⌥⇧L" on a Mac); aria-keyshortcuts wants the key names joined by plus signs.
export function keyEquivalent(shortcut: string | undefined): KeyEquivalent | undefined {
  if (!shortcut) return;
  const keys = shortcut.replaceAll(' ', '').replace(/[⌃⌥⇧⌘]/gu, symbol => symbols[symbol]!)
    .replace(/\bMacCtrl\b/u, 'Control').replace(/\b(?:Command|Cmd)\b/u, 'Meta').replace(/\bCtrl\b/u, 'Control');
  return { label: shortcut, keys };
}

export async function commandKey(name: 'lock' | 'add-details') {
  const commands = await chrome.commands?.getAll?.().catch(() => undefined) ?? [];
  return keyEquivalent(commands.find(command => command.name === name)?.shortcut);
}

// The desktop owner runs in an ordinary tab with no browser commands, so the same key works inside its window.
export const pageLockKey: KeyEquivalent = mac ? { label: '⌥⇧L', keys: 'Alt+Shift+L' } : { label: 'Alt+Shift+L', keys: 'Alt+Shift+L' };

export function isPageLockKey(event: KeyboardEvent) {
  // Option changes event.key on a Mac, so the physical key decides.
  return event.code === 'KeyL' && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;
}

export function lockTooltip(language: 'en' | 'de', key?: KeyEquivalent) {
  const name = language === 'de' ? 'bleib sperren' : 'Lock bleib';
  return key ? `${name}  ${key.label}` : name;
}
