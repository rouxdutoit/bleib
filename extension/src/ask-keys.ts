import { askPreferencesKey } from './ask-preferences';

// L4 keys for the add ask, as in Bitwarden's inline menu: Alt+Shift+U (or Tab) adds what the ask offers, pressing
// Alt+Shift+U again cycles to the next choice, and Escape dismisses.

export type KeyLike = Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'isComposing' | 'defaultPrevented'>;
export type TabContext = {
  enabled: boolean;
  // The add ask is on screen, settled (not refreshing for a new draft) and not busy.
  askReady: boolean;
  // Focus and the caret are in the provider's composer, with nothing selected.
  caretInComposer: boolean;
  selectionCollapsed: boolean;
  // The provider shows its own completion or command menu for the composer.
  providerMenuOpen: boolean;
};

// Tab adds only when it cannot mean anything else: the ask is showing, the caret sits in the composer, no modifier
// is held, no IME composition is running, and the provider neither handled Tab itself nor has its own menu open.
// Shift+Tab always moves focus back, and once the ask is gone Tab moves focus as usual.
export function tabAdds(event: KeyLike, context: TabContext) {
  return event.key === 'Tab' && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing &&
    !event.defaultPrevented && context.enabled && context.askReady && context.caretInComposer && context.selectionCollapsed &&
    !context.providerMenuOpen;
}

// The first choice is exactly what the ask's Add button adds, so a key never adds something a click would not.
// With several details, the next presses offer each one on its own, then all of them again.
export function cycleChoices(keys: readonly string[]): string[][] {
  const unique = [...new Set(keys)];
  if (!unique.length) return [];
  return unique.length === 1 ? [unique] : [unique, ...unique.map(key => [key])];
}

export const nextCycleStep = (step: number, count: number) => count > 1 ? (step + 1) % count : step;

export type ShortcutState = { askShowing: boolean; addedByKey: boolean; draftUnchanged: boolean; emptyDraft: boolean };
export type ShortcutAction = 'add' | 'cycle' | 'manual-fill' | 'check-draft';

// What Alt+Shift+U does now: add the showing ask, cycle the last keyboard add while its draft is untouched,
// open manual fill in an empty composer, or check the typed draft for an ask and add it.
export function shortcutAction({ askShowing, addedByKey, draftUnchanged, emptyDraft }: ShortcutState): ShortcutAction {
  if (askShowing) return 'add';
  if (addedByKey && draftUnchanged) return 'cycle';
  return emptyDraft ? 'manual-fill' : 'check-draft';
}

// A detail's identity across asks for the same draft; the wallet's indices can change between tickets.
export const detailKey = (pill: { kind?: string; detail?: string; slot?: string; privateDetail?: true }) =>
  pill.privateDetail ? '' : JSON.stringify([pill.kind ?? '', pill.slot ?? '', pill.detail ?? '']);

// Content scripts read the Tab preference straight from local storage and follow its changes.
export function watchTabAdds(signal: AbortSignal, changed: (enabled: boolean) => void) {
  const read = (value: unknown) => (value as { tabAdds?: unknown } | undefined)?.tabAdds !== false;
  void chrome.storage.local.get(askPreferencesKey).then(stored => { if (!signal.aborted) changed(read(stored[askPreferencesKey])); }, () => {});
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'local' && changes[askPreferencesKey]) changed(read(changes[askPreferencesKey].newValue));
  };
  chrome.storage.onChanged.addListener(listener);
  signal.addEventListener('abort', () => chrome.storage.onChanged.removeListener(listener), { once: true });
}
