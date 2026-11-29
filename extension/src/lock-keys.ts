// One shortcut story: Lock bleib is the browser command Alt+Shift+L (⌥⇧L on a Mac), so it works from any tab, and every
// place that shows the shortcut reads the key the person actually has, after any change at chrome://extensions/shortcuts.
export type KeyEquivalent = { label: string; keys: string };

const mac = /Mac/u.test(navigator.platform);
const symbols: Record<string, string> = { '⌃': 'Control+', '⌥': 'Alt+', '⇧': 'Shift+', '⌘': 'Meta+' };

// One spelling for a key everywhere bleib shows it (loop 3 P2-6): a Mac shows the menu symbols (⌥⇧U), as macOS 27 menus
// do; elsewhere the modifiers are named as the language names them, with Apple's German word for Shift
// ("Alt+Umschalttaste+U", "Strg+N"), whatever spelling the browser reported.
export function keyLabel(shortcut: string, language: 'en' | 'de') {
  if (/[⌃⌥⇧⌘]/u.test(shortcut)) return shortcut.replaceAll(' ', '');
  const names = language === 'de' ? { shift: 'Umschalttaste', ctrl: 'Strg', alt: 'Alt' } : { shift: 'Shift', ctrl: 'Ctrl', alt: 'Alt' };
  return shortcut.split('+').map(part => part.trim()).filter(Boolean).map(part =>
    /^(?:shift|umschalt(?:taste)?)$/iu.test(part) ? names.shift : /^(?:ctrl|strg|control|steuerung)$/iu.test(part) ? names.ctrl
      : /^(?:alt|option|wahl(?:taste)?)$/iu.test(part) ? names.alt : part).join('+');
}

// Chrome reports "Alt+Shift+L" (or "⌥⇧L" on a Mac, "Alt+Umschalttaste+L" in German); aria-keyshortcuts wants the key
// names joined by plus signs, and the label is spelled by keyLabel.
export function keyEquivalent(shortcut: string | undefined, language: 'en' | 'de' = 'en'): KeyEquivalent | undefined {
  if (!shortcut) return;
  const keys = shortcut.replaceAll(' ', '').replace(/[⌃⌥⇧⌘]/gu, symbol => symbols[symbol]!)
    .replace(/\bMacCtrl\b/u, 'Control').replace(/\b(?:Command|Cmd)\b/u, 'Meta').replace(/\b(?:Ctrl|Strg)\b/u, 'Control')
    .replace(/\bUmschalt(?:taste)?\b/u, 'Shift');
  return { label: keyLabel(shortcut, language), keys };
}

export async function commandKey(name: 'lock' | 'add-details', language: 'en' | 'de' = 'en') {
  const commands = await chrome.commands?.getAll?.().catch(() => undefined) ?? [];
  return keyEquivalent(commands.find(command => command.name === name)?.shortcut, language);
}

// The desktop owner runs in an ordinary tab with no browser commands, so the same key works inside its window.
export const pageLockKey: KeyEquivalent = mac ? { label: '⌥⇧L', keys: 'Alt+Shift+L' } : { label: 'Alt+Shift+L', keys: 'Alt+Shift+L' };
// The add command's default key, spelled for this platform and language, where the browser's own isn't to hand.
export const addKeyLabel = (language: 'en' | 'de') => keyLabel(mac ? '⌥⇧U' : 'Alt+Shift+U', language);

export function isPageLockKey(event: KeyboardEvent) {
  // Option changes event.key on a Mac, so the physical key decides.
  return event.code === 'KeyL' && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;
}

export function lockTooltip(language: 'en' | 'de', key?: KeyEquivalent) {
  const name = language === 'de' ? 'bleib sperren' : 'Lock bleib';
  return key ? `${name}  ${key.label}` : name;
}
