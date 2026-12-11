const keyWindow = 100;

export type ComposerKey = { editor: EventTarget; letter: string; at: number; press?: KeyboardEvent };

export function composerKey(event: KeyboardEvent, editor: EventTarget, now: number): ComposerKey | undefined {
  if (!event.isTrusted || event.target !== editor || event.isComposing || [...event.key].length !== 1 ||
      (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph')) return;
  return { editor, letter: event.key, at: now };
}

export function matchesKey(key: ComposerKey | undefined, event: InputEvent, editor: EventTarget, now: number): key is ComposerKey {
  return key !== undefined && key.editor === editor && event.target === editor &&
    key.press?.isTrusted === true && key.press.defaultPrevented &&
    !event.isTrusted && !event.isComposing && event.inputType === 'insertText' && event.data === key.letter &&
    now >= key.at && now - key.at <= keyWindow;
}
