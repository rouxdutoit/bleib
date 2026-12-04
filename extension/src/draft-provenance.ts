import { inspectionLimit } from './draft-secrets';

export type Span = { start: number; end: number };

const spaces = (text: string) => text.replaceAll('\u00a0', ' ');

// What the browser says an edit puts in the draft. A spelling or press-and-hold replacement in an editable element
// carries its text in dataTransfer, not data (Input Events Level 2).
export function inputPayload(event: InputEvent) {
  if (['insertLineBreak', 'insertParagraph'].includes(event.inputType)) return '\n';
  return event.data ?? (event.inputType === 'insertReplacementText' ? event.dataTransfer?.getData('text/plain') ?? null : null);
}

// Where `after` is `before` with one range replaced by exactly `payload`, as a composition update, a dictated phrase or a
// spelling replacement does wherever the caret is. A change the payload doesn't explain has no range.
export function replacedRange(original: string, changed: string, payload: string): Span | undefined {
  const before = spaces(original);
  const after = spaces(changed);
  const typed = spaces(payload);
  const removed = before.length - after.length + typed.length;
  if (removed < 0 || removed > before.length) return;
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix++;
  for (let start = Math.min(prefix, before.length - removed); start >= 0; start--) {
    // The text before `start` is shared (start ≤ prefix); the rest must be `before`'s tail after the removed range.
    if (after.startsWith(typed, start) && before.endsWith(after.slice(start + typed.length))) return { start, end: start + removed };
  }
}

// Where two drafts differ, treating a no-break space and a space as the same character (lengths are unchanged).
function difference(original: string, changed: string) {
  const before = spaces(original);
  const after = spaces(changed);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
  return { start, oldEnd, inserted: after.slice(start, newEnd) };
}

// A trusted edit only contributes text that agrees with the browser's edit payload.
// In particular, a page mutation cannot promote its text to a user-authored span.
export class DraftProvenance {
  private known = '';
  private owned: Span[] = [];

  observe(before: string, after: string, payload: string | null, deletion: boolean, selection?: Span) {
    if (before.length > inspectionLimit || after.length > inspectionLimit) {
      this.observePrefix(before.slice(0, inspectionLimit), after.slice(0, inspectionLimit), payload, selection);
      return;
    }
    // Editors swap a trailing space for a no-break space and back as typing goes on; that is not a page change.
    if (spaces(before) !== spaces(this.known)) this.rebase(before);
    else this.known = before;
    const typed = payload === null ? undefined : spaces(payload.replace(/\r\n/g, '\n'));
    if (selection && typed !== undefined) {
      const { start, end } = selection;
      const insert = after.slice(start, start + typed.length);
      if (spaces(insert) === typed && spaces(before.slice(0, start)) === spaces(after.slice(0, start)) &&
          spaces(before.slice(end)) === spaces(after.slice(start + typed.length))) {
        this.replaceRange(before, after, start, end, insert, true);
        return;
      }
    }
    const { start, oldEnd, inserted } = difference(before, after);
    const verified = deletion && !inserted || typed !== undefined && typed === spaces(inserted);
    // A composition update replaces the text it composed so far ("ka" → "kai"), so only part of it differs.
    const composed = !verified && typed !== undefined ? replacedRange(before, after, typed) : undefined;
    if (composed) {
      this.replaceRange(before, after, composed.start, composed.end, after.slice(composed.start, composed.start + typed!.length), true);
      return;
    }
    // Text that doesn't match what the browser said was typed is the page's, so only that range is left unowned.
    this.replaceRange(before, after, start, oldEnd, inserted, verified);
  }

  private observePrefix(before: string, after: string, payload: string | null, selection?: Span) {
    if (spaces(before) !== spaces(this.known)) this.rebase(before);
    if (!before) selection = { start: 0, end: 0 };
    if (!selection || payload === null || selection.start >= inspectionLimit || selection.end > before.length) {
      this.rebase(after);
      return;
    }
    const { start, end } = selection;
    const insert = payload.replace(/\r\n/gu, '\n').slice(0, inspectionLimit - start);
    const expected = (before.slice(0, start) + insert + before.slice(end)).slice(0, inspectionLimit);
    if (spaces(after.slice(0, expected.length)) === spaces(expected)) this.replaceRange(before, after, start, end, insert, true);
    else this.rebase(after);
  }

  // A change made between trusted edits (the page's own) is excluded; the person's earlier text stays theirs.
  private rebase(current: string) {
    const { start, oldEnd, inserted } = difference(this.known, current);
    this.replaceRange(this.known, current, start, oldEnd, inserted, false);
  }

  replaceRange(before: string, after: string, start: number, oldEnd: number, inserted: string, owned: boolean) {
    before = before.slice(0, inspectionLimit);
    after = after.slice(0, inspectionLimit);
    if (spaces(before) !== spaces(this.known)) this.owned = [];
    this.known = after;
    const newEnd = start + inserted.length;
    const delta = newEnd - oldEnd;
    const next: Span[] = [];
    for (const span of this.owned) {
      if (span.start < start) next.push({ start: span.start, end: Math.min(span.end, start) });
      if (span.end > oldEnd) next.push({ start: Math.max(span.start, oldEnd) + delta, end: span.end + delta });
    }
    if (inserted && owned) next.push({ start, end: newEnd });
    this.owned = [];
    for (const span of next.sort((a, b) => a.start - b.start)) {
      span.end = Math.min(span.end, after.length);
      if (span.start >= span.end) continue;
      const previous = this.owned.at(-1);
      if (previous && span.start <= previous.end) previous.end = Math.max(span.end, previous.end);
      else this.owned.push(span);
    }
  }

  owns(value: string, span: Span) {
    return span.end <= inspectionLimit && spaces(value.slice(0, inspectionLimit)) === spaces(this.known) && this.owned.some(range => range.start <= span.start && range.end >= span.end);
  }

  shiftPrefix(before: string, prefix: string) {
    this.replaceRange(before, prefix + before.slice(0, inspectionLimit), 0, 0, prefix, false);
  }

  clear() { this.known = ''; this.owned = []; }
}
