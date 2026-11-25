export function draft(editor: HTMLElement) {
  return editor instanceof HTMLTextAreaElement ? editor.value : editor.textContent === '' ? '' : editor.innerText;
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
    const selection = root.getSelection?.();
    if (selection?.focusNode && editor.contains(selection.focusNode)) selection.collapseToEnd();
  }
  return draft(editor) === content;
}

export function prependDraft(editor: HTMLElement, expected: string, prefix: string, root: Document = document) {
  if (!editor.isConnected || draft(editor) !== expected || /\r/u.test(prefix) ||
      editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  editor.focus();
  if (root.activeElement !== editor || draft(editor) !== expected || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, prefix + expected);
    editor.setSelectionRange(editor.value.length, editor.value.length);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: prefix }));
  } else {
    if (!editor.isContentEditable) return false;
    const selection = root.getSelection?.();
    const range = root.createRange();
    range.selectNodeContents(editor);
    if (expected) {
      // A root boundary before a paragraph lets Firefox insert a second block.
      const first = root.createTreeWalker(editor, NodeFilter.SHOW_TEXT).nextNode();
      if (!first) return false;
      range.setStart(first, 0);
      range.collapse(true);
    }
    selection?.removeAllRanges();
    selection?.addRange(range);
    const parts = prefix.split('\n');
    for (let index = 0; index < parts.length; index++) {
      if (parts[index] && !root.execCommand('insertText', false, parts[index])) return false;
      if (index < parts.length - 1 && !root.execCommand('insertLineBreak', false)) return false;
    }
    range.selectNodeContents(editor);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  return draft(editor) === prefix + expected;
}

export function undoPrefix(editor: HTMLElement, expected: string, prefix: string, root: Document = document) {
  if (!editor.isConnected || draft(editor) !== prefix + expected || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  editor.focus();
  if (draft(editor) !== prefix + expected || root.activeElement !== editor || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.readOnly || editor.disabled) return false;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(editor, expected);
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  } else {
    if (!editor.isContentEditable) return false;
    if (!expected) {
      const range = root.createRange();
      range.selectNodeContents(editor);
      const selection = root.getSelection?.();
      selection?.removeAllRanges(); selection?.addRange(range);
      return root.execCommand('delete') && draft(editor) === '';
    }
    if (prefix.endsWith('\n')) {
      const walker = root.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let node: Node | null;
      let length = 0;
      while ((node = walker.nextNode())) {
        if (node.nodeType === Node.TEXT_NODE) length += node.textContent?.length ?? 0;
        if (node.nodeName === 'BR') length++;
        if (length > prefix.length) return false;
        if (node.nodeName === 'BR' && length === prefix.length) {
          const range = root.createRange();
          range.selectNodeContents(editor);
          range.setEndAfter(node);
          const selection = root.getSelection?.();
          selection?.removeAllRanges(); selection?.addRange(range);
          return root.execCommand('delete') && draft(editor) === expected;
        }
      }
      return false;
    }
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
    const selection = root.getSelection?.();
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!root.execCommand('delete')) return false;
  }
  return draft(editor) === expected;
}
