const keyWindow = 100;

export type ComposerKey = { editor: EventTarget; letter: string; at: number; press?: KeyboardEvent };

export function composerKey(event: KeyboardEvent, editor: EventTarget, now: number): ComposerKey | undefined {
  if (!event.isTrusted || event.target !== editor || event.isComposing || [...event.key].length !== 1 ||
      (event.ctrlKey || event.metaKey) && !event.getModifierState('AltGraph')) return;
  return { editor, letter: event.key, at: now };
}

function sameStroke(key: ComposerKey | undefined, event: InputEvent, editor: EventTarget, now: number): key is ComposerKey {
  return key !== undefined && key.editor === editor && event.target === editor &&
    !event.isTrusted && !event.isComposing && now >= key.at && now - key.at <= keyWindow;
}

export function matchesKeyedBeforeInput(key: ComposerKey | undefined, event: InputEvent, editor: EventTarget, now: number): key is ComposerKey {
  return sameStroke(key, event, editor, now) && key.press?.isTrusted === true && key.press.defaultPrevented &&
    event.type === 'beforeinput' && event.inputType === 'insertText' && event.data === key.letter;
}

// Claude signals completion with a bare InputEvent. The matching beforeinput supplies the edit payload.
export function matchesKeyedInput(pending: ComposerKey | undefined, event: InputEvent, editor: EventTarget, now: number): boolean {
  return sameStroke(pending, event, editor, now) && pending.press?.isTrusted === true && pending.press.defaultPrevented &&
    event.type === 'input' &&
    (event.inputType === '' || event.inputType === 'insertText') && (event.data === null || event.data === pending.letter);
}
