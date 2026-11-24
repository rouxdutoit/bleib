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

export function replaceDraft(editor: HTMLElement, expected: string, replacement: string, root: Document = document) {
  if (!editor.isConnected || draft(editor) !== expected || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  editor.focus();
  if (root.activeElement !== editor || draft(editor) !== expected) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, replacement);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: replacement }));
  } else {
    const selection = root.getSelection();
    const range = root.createRange();
    range.selectNodeContents(editor);
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!root.execCommand('insertText', false, replacement)) return false;
  }
  return draft(editor) === replacement;
}
