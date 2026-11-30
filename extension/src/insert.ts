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

export function prependDraft(editor: HTMLElement, expected: string, prefix: string, root: Document = document, authorized = () => true) {
  if (!editor.isConnected || draft(editor) !== expected || /\r/u.test(prefix) ||
      editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  editor.focus();
  if (!authorized() || root.activeElement !== editor || draft(editor) !== expected || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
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
      if (parts[index] && (!authorized() || !root.execCommand('insertText', false, parts[index]))) return false;
      if (index < parts.length - 1 && !root.execCommand('insertLineBreak', false)) return false;
    }
    range.selectNodeContents(editor);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  const result = draft(editor);
  // In an empty editor the closing line break is drawn as a second, empty line.
  return result === prefix + expected || !expected && prefix.endsWith('\n') && result === prefix + '\n';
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
    const range = expected ? draftRange(editor, prefix + expected, 0, prefix.length, root) : root.createRange();
    if (!range) return false;
    if (!expected) range.selectNodeContents(editor);
    const selection = root.getSelection?.();
    selection?.removeAllRanges();
    selection?.addRange(range);
    if (!root.execCommand('delete')) return false;
  }
  return draft(editor) === expected;
}

// The DOM range holding characters `start` to `end` of the draft `expected`. A "\n" the draft reads between two text
// nodes is a <br> or a block boundary, and a range ending there ends at the next node's start, so taking it out joins
// the lines. A "\n" inside a text node is an ordinary character: ChatGPT's composer is pre-wrap, so its line break is
// a literal "\n" in the one paragraph that holds bleib's line and the task (real-site finding 17).
function draftRange(editor: HTMLElement, expected: string, start: number, end: number, root: Document = document) {
  const tree = root.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let cursor = 0;
  let left: [Node, number] | undefined;
  for (let node = tree.nextNode(); node; node = tree.nextNode()) {
    const value = node.textContent!;
    if (!value) continue;
    const offset = expected.indexOf(value, cursor);
    if (offset < 0 || /[^\n]/u.test(expected.slice(cursor, offset))) return;
    cursor = offset + value.length;
    if (!left && start < cursor) left = [node, Math.max(0, start - offset)];
    if (left && end <= cursor) {
      const range = root.createRange();
      range.setStart(...left);
      range.setEnd(node, Math.max(0, end - offset));
      return range.toString().replaceAll('\n', '') === expected.slice(start, end).replaceAll('\n', '') ? range : undefined;
    }
  }
}

export function replaceDraftRange(editor: HTMLElement, expected: string, start: number, end: number, replacement: string) {
  if (!editor.isConnected || draft(editor) !== expected || start < 0 || end > expected.length || end <= start) return false;
  editor.focus({ preventScroll: true });
  if (document.activeElement !== editor || draft(editor) !== expected) return false;
  if (editor instanceof HTMLTextAreaElement) {
    if (editor.disabled || editor.readOnly) return false;
    editor.setRangeText(replacement, start, end, 'end');
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: replacement }));
  } else {
    if (!editor.isContentEditable || editor.querySelector('[contenteditable="false"], img, [data-mention]')) return false;
    const range = draftRange(editor, expected, start, end);
    if (!range) return false;
    const selection = document.getSelection();
    if (!selection || draft(editor) !== expected) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    if (!document.execCommand('insertText', false, replacement)) return false;
  }
  return draft(editor) === expected.slice(0, start) + replacement + expected.slice(end);
}
