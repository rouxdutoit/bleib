import type { Site } from './providers';

export function draft(editor: HTMLElement) {
  if (editor instanceof HTMLTextAreaElement) return editor.value;
  if (modelEditor(editor)) return modelDraft(editor) ?? editor.innerText;
  if (editor.textContent === '') return '';
  return editor.innerText;
}

// Lexical's paragraphs add visual spacing in innerText. Serialize their actual boundaries, preserving empty paragraphs,
// explicit breaks and literal text; do not collapse whitespace or guess about an unfamiliar rich structure.
function modelDraft(editor: HTMLElement) {
  const inline = (node: Node): string | undefined => {
    if (node.nodeType === 3) return node.textContent ?? '';
    if (!(node instanceof Element)) return undefined;
    if (node.tagName === 'BR') return '\n';
    if (node.tagName !== 'SPAN') return undefined;
    const parts = [...node.childNodes].map(inline);
    return parts.every(part => part !== undefined) ? parts.join('') : undefined;
  };
  const paragraphs = [...editor.childNodes];
  if (!paragraphs.length || !paragraphs.every(node => node instanceof Element && node.tagName === 'P')) return;
  const lines = paragraphs.map(node => {
    if (node.childNodes.length === 1 && node.firstChild instanceof Element && node.firstChild.tagName === 'BR') return '';
    const parts = [...node.childNodes].map(inline);
    return parts.every(part => part !== undefined) ? parts.join('') : undefined;
  });
  return lines.every(line => line !== undefined) ? lines.join('\n') : undefined;
}

export function emptyDraft(editor: HTMLElement) {
  const plainPlaceholder = editor instanceof HTMLTextAreaElement ? editor.value === ''
    : modelEditor(editor) ? draft(editor) === '' : editor.textContent === '';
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

export function prependDraft(editor: HTMLElement, expected: string, prefix: string, root: Document = document, authorized = () => true, site?: Site) {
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
      if (index < parts.length - 1 && (!authorized() || !root.execCommand('insertLineBreak', false))) return false;
    }
    range.selectNodeContents(editor);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  }
  return authorized() ? confirmedPrefix(editor, expected, prefix, site) : false;
}

export function confirmedPrefix(editor: HTMLElement, expected: string, prefix: string, site?: Site) {
  if (!editor.isConnected || editor.querySelector('img, [contenteditable="false"], [data-mention]')) return false;
  const result = modelEditor(editor) ? modelDraft(editor) : draft(editor);
  if (result === undefined) return false;
  if (result === prefix + expected) return prefix;
  if (site === 'claude' && !expected && prefix.endsWith('\n') && claudePlaceholder(editor, result, prefix + '\n')) {
    return prefix + '\n';
  }
  // In an empty editor the closing line break is drawn as a second, empty line.
  if (!expected && prefix.endsWith('\n') && result === prefix + '\n') return result;
  return site === 'claude' ? paragraphPrefix(editor, expected, prefix, result) : false;
}

function paragraphPrefix(editor: HTMLElement, expected: string, prefix: string, result: string) {
  const paragraphs = [...editor.childNodes];
  if (paragraphs.length < 2 || !paragraphs.every(node => node instanceof HTMLParagraphElement)) return false;
  // Claude's ProseMirror puts the inserted line in its own paragraph. Keep the actual rendered boundary for Undo.
  if (!expected) {
    const lines = prefix.split('\n');
    const rendered = paragraphs.map(node => node.innerText);
    return result === rendered.join('\n\n') && paragraphs.length === lines.length &&
      paragraphs.every((node, index) => {
        const placeholder = node.childNodes.length === 1 && node.firstChild instanceof HTMLBRElement;
        return (placeholder ? '' : rendered[index]) === lines[index];
      }) ? result : false;
  }
  const joined = prefix + '\n';
  return prefix.endsWith('\n') && result === joined + expected &&
    paragraphs[0]!.innerText === prefix.slice(0, -1) ? joined : false;
}

// ProseMirror draws a trailing <br> until the person types. The two paragraph separators stay in the draft.
function claudePlaceholder(editor: HTMLElement, current: string, prefix: string) {
  const [line, placeholder] = editor.childNodes;
  return current === prefix + '\n' && editor.childNodes.length === 2 && line instanceof HTMLParagraphElement &&
    prefix === line.innerText + '\n\n' && placeholder instanceof HTMLParagraphElement &&
    placeholder.childNodes.length === 1 && placeholder.firstChild instanceof HTMLBRElement;
}

export function draftAfterPrefix(editor: HTMLElement, current: string, prefix: string, site?: Site) {
  if (!current.startsWith(prefix)) return;
  return site === 'claude' && claudePlaceholder(editor, current, prefix) ? '' : current.slice(prefix.length);
}

export function undoPrefix(editor: HTMLElement, expected: string, prefix: string, root: Document = document, site?: Site) {
  const intact = () => draftAfterPrefix(editor, draft(editor), prefix, site) === expected &&
    !editor.querySelector('img, [contenteditable="false"], [data-mention]');
  if (!editor.isConnected || !intact()) return false;
  editor.focus();
  if (!intact() || root.activeElement !== editor) return false;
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
// a literal "\n" in the one paragraph that holds bleib's line and the task.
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

// Use the draft's coordinates, including line breaks that DOM Range.toString() can omit.
export function draftSelection(editor: HTMLElement, text: string) {
  if (editor instanceof HTMLTextAreaElement) return { start: editor.selectionStart, end: editor.selectionEnd };
  const selection = document.getSelection();
  if (!selection?.rangeCount) return;
  const selected = selection.getRangeAt(0);
  if (!editor.contains(selected.startContainer) || !editor.contains(selected.endContainer)) return;
  const tree = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const runs: { node: Node; start: number; end: number }[] = [];
  let cursor = 0;
  for (let node = tree.nextNode(); node; node = tree.nextNode()) {
    const value = node.textContent!;
    if (!value) continue;
    const start = text.indexOf(value, cursor);
    if (start < 0 || /[^\n]/u.test(text.slice(cursor, start))) return;
    cursor = start + value.length;
    runs.push({ node, start, end: cursor });
  }
  if (/[^\n]/u.test(text.slice(cursor))) return;
  const point = document.createRange();
  const offset = (container: Node, index: number) => {
    point.setStart(container, index);
    point.collapse(true);
    let prior = 0;
    for (const { node, start, end } of runs) {
      if (node === container) return start + index;
      if (point.comparePoint(node, 0) >= 0) return prior === start ? start : undefined;
      prior = end;
    }
    return cursor === text.length ? cursor : undefined;
  };
  const start = offset(selected.startContainer, selected.startOffset);
  const end = offset(selected.endContainer, selected.endOffset);
  if (start !== undefined && end !== undefined && end >= start) return { start, end };
}

export type DeleteGesture = 'backward' | 'forward' | 'cut';
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

// A page can apply an edit itself. Only the exact deletion explained by the original selection counts.
export function selectedDeletion(before: string, after: string, { start, end }: { start: number; end: number }, gesture: DeleteGesture) {
  const size = before.length - after.length;
  if (size <= 0) return;
  if (start === end) {
    if (gesture === 'cut') return;
    const adjacent = graphemes.segment(before).containing(gesture === 'backward' ? start - 1 : start);
    if (!adjacent || (gesture === 'backward' ? adjacent.index + adjacent.segment.length : adjacent.index) !== start) return;
    start = adjacent.index;
    end = start + adjacent.segment.length;
  }
  if (size === end - start && before.slice(0, start) + before.slice(end) === after) return { start, size };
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

const modelEditor = (editor: HTMLElement) => !(editor instanceof HTMLTextAreaElement) && editor.getAttribute?.('data-lexical-editor') === 'true';

async function settleEditor(root: Document) {
  await new Promise<void>(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; clearTimeout(timeout); resolve(); } };
    const timeout = setTimeout(finish, 50);
    root.defaultView?.requestAnimationFrame(() => setTimeout(finish, 0));
  });
}

// A model-backed editor owns its document: native execCommand can change its DOM and then be reverted by its model.
// Use its plain-text edit handler only after its selection has settled, and verify the exact requested result.
async function modelEdit(editor: HTMLElement, expected: string, start: number, end: number, replacement: string,
  clipboardText: string, root: Document, authorized: () => boolean) {
  const intact = () => editor.isConnected && editor.isContentEditable && root.visibilityState === 'visible' &&
    modelDraft(editor) !== undefined && draft(editor) === expected &&
    !editor.querySelector('img, [contenteditable="false"], [data-mention]') && authorized();
  if (!intact() || start < 0 || end < start || end > expected.length) return false;
  editor.focus({ preventScroll: true });
  if (!intact() || root.activeElement !== editor) return false;
  const range = start === end && start === 0 ? root.createRange() : draftRange(editor, expected, start, end, root);
  if (!range) return false;
  if (start === end) {
    range.selectNodeContents(editor);
    const first = root.createTreeWalker(editor, NodeFilter.SHOW_TEXT).nextNode();
    if (first) range.setStart(first, 0);
    range.collapse(true);
  }
  const selection = root.getSelection();
  if (!selection) return false;
  const boundary = { start: range.startContainer, startOffset: range.startOffset, end: range.endContainer, endOffset: range.endOffset };
  selection.removeAllRanges();
  selection.addRange(range);
  await settleEditor(root);
  if (!intact() || root.activeElement !== editor || selection.rangeCount !== 1) return false;
  const chosen = selection.getRangeAt(0);
  if (chosen.startContainer !== boundary.start || chosen.startOffset !== boundary.startOffset ||
      chosen.endContainer !== boundary.end || chosen.endOffset !== boundary.endOffset) return false;
  if (replacement) {
    const data = new DataTransfer();
    data.setData('text/plain', clipboardText);
    editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
  } else editor.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }));
  const target = expected.slice(0, start) + replacement + expected.slice(end);
  for (let attempt = 0; attempt < 12; attempt++) {
    await settleEditor(root);
    if (!editor.isConnected || modelDraft(editor) === undefined || !authorized()) return false;
    const current = draft(editor);
    if (current === target) return true;
    if (current !== expected) return false;
  }
  return false;
}

export async function prependDraftSettled(editor: HTMLElement, expected: string, prefix: string, root: Document = document,
  authorized = () => true, site?: Site) {
  if (!modelEditor(editor)) return prependDraft(editor, expected, prefix, root, authorized, site);
  if (/\r/u.test(prefix)) return false;
  return await modelEdit(editor, expected, 0, 0, prefix, prefix, root, authorized) ? prefix : false;
}

export async function undoPrefixSettled(editor: HTMLElement, expected: string, prefix: string, root: Document = document,
  authorized = () => true, site?: Site) {
  if (!modelEditor(editor)) return undoPrefix(editor, expected, prefix, root, site);
  return modelEdit(editor, prefix + expected, 0, prefix.length, '', '', root, authorized);
}

export async function replaceDraftRangeSettled(editor: HTMLElement, expected: string, start: number, end: number, replacement: string,
  root: Document = document, authorized = () => true) {
  if (!modelEditor(editor)) return replaceDraftRange(editor, expected, start, end, replacement);
  if (/[\r\n]/u.test(replacement)) return false;
  return modelEdit(editor, expected, start, end, replacement, replacement, root, authorized);
}
