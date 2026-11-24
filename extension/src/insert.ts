export function draft(editor: HTMLElement) {
  return editor instanceof HTMLTextAreaElement ? editor.value : editor.innerText;
}

export function emptyDraft(editor: HTMLElement) {
  const plainPlaceholder = editor instanceof HTMLTextAreaElement ? editor.value === '' : editor.textContent === '';
  return editor.isConnected && plainPlaceholder && !editor.querySelector('img, [contenteditable="false"], [data-mention]');
}

export function insertDraft(editor: HTMLElement, content: string, root: Document = document) {
  if (!emptyDraft(editor) || !content || /[\r\n]/.test(content)) return false;
  editor.focus();
  if (!emptyDraft(editor) || root.activeElement !== editor) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (!setter) return false;
    setter.call(editor, content);
    editor.setSelectionRange(content.length, content.length);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: content }));
  } else {
    if (!editor.isContentEditable || !root.execCommand('insertText', false, content)) return false;
  }
  return draft(editor) === content;
}

export function prependDraft(editor: HTMLElement, expected: string, prefix: string, root: Document = document) {
  if (!editor.isConnected || draft(editor) !== expected || /[\r\n]/u.test(prefix) ||
      editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  editor.focus();
  if (root.activeElement !== editor || draft(editor) !== expected) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, prefix + expected);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prefix }));
  } else {
    const selection = root.getSelection();
    const range = root.createRange();
    range.selectNodeContents(editor);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!root.execCommand('insertText', false, prefix)) return false;
  }
  return draft(editor) === prefix + expected;
}

export function undoPrefix(editor: HTMLElement, expected: string, prefix: string, root: Document = document) {
  if (!editor.isConnected || draft(editor) !== prefix + expected) return false;
  editor.focus();
  if (draft(editor) !== prefix + expected || root.activeElement !== editor) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, expected);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  } else {
    const walker = root.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    const first = walker.nextNode();
    if (!first) return false;
    let end: Node | null = first;
    let remaining = prefix.length;
    while (end && remaining > (end.textContent?.length ?? 0)) {
      remaining -= end.textContent?.length ?? 0;
      end = walker.nextNode();
    }
    if (!end) return false;
    const range = root.createRange();
    range.setStart(first, 0);
    range.setEnd(end, remaining);
    const selection = root.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!root.execCommand('delete')) return false;
  }
  return draft(editor) === expected;
}
