import { inspectionLimit } from './draft-secrets';

export type Span = { start: number; end: number };

// A trusted edit only contributes text that agrees with the browser's edit payload.
// In particular, a page mutation cannot promote its text to a user-authored span.
export class DraftProvenance {
  private known = '';
  private owned: Span[] = [];

  observe(before: string, after: string, payload: string | null, deletion: boolean, selection?: Span) {
    if (before !== this.known) this.owned = [];
    if (before.length > inspectionLimit || after.length > inspectionLimit) { this.clear(); return; }
    const typed = payload?.replace(/\r\n/g, '\n').replaceAll('\u00a0', ' ');
    if (selection && typed !== undefined) {
      const { start, end } = selection;
      const insert = after.slice(start, start + typed.length);
      if (insert.replaceAll('\u00a0', ' ') === typed && before.slice(0, start) === after.slice(0, start) &&
          before.slice(end) === after.slice(start + typed.length)) {
        this.replaceRange(before, after, start, end, insert, true);
        return;
      }
    }
    let start = 0;
    while (start < before.length && start < after.length && before[start] === after[start]) start++;
    let oldEnd = before.length;
    let newEnd = after.length;
    while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd--; }
    const inserted = after.slice(start, newEnd);
    const verified = deletion && !inserted || typed !== undefined && typed === inserted.replaceAll('\u00a0', ' ');
    if (!verified) { this.clear(); return; }
    this.replaceRange(before, after, start, oldEnd, inserted, true);
  }

  replaceRange(before: string, after: string, start: number, oldEnd: number, inserted: string, owned: boolean) {
    if (before !== this.known) this.owned = [];
    if (after.length > inspectionLimit) { this.clear(); return; }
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
      const previous = this.owned.at(-1);
      if (previous && span.start <= previous.end) previous.end = Math.max(span.end, previous.end);
      else this.owned.push(span);
    }
  }

  owns(value: string, span: Span) {
    return value === this.known && this.owned.some(range => range.start <= span.start && range.end >= span.end);
  }

  shiftPrefix(before: string, prefix: string) {
    if (before !== this.known || before.length + prefix.length > inspectionLimit) { this.clear(); return; }
    this.known = prefix + before;
    this.owned = this.owned.map(span => ({ start: span.start + prefix.length, end: span.end + prefix.length }));
  }

  clear() { this.known = ''; this.owned = []; }
}
