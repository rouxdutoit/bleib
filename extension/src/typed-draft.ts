import { replacedRange } from './draft-provenance';

// Text the person enters without a key of its own: a composed character (dead keys, ⌥U, press-and-hold, any IME),
// dictation, the character viewer, a spelling replacement. The browser announces each with a trusted beforeinput; a
// page's own execCommand insert fires input with no beforeinput, so it never counts.
const personal = ['insertText', 'insertCompositionText', 'insertReplacementText', 'insertFromDictation'];

// Quiet capture follows an uninterrupted sequence of the person's own edits, never a later page read.
export class TypedDraft {
  private value = '';
  private expected?: string;
  private keyAt = 0;
  private valid = true;
  private announced?: { kind: string; payload: string; text: string };

  key(key: string, current: string, now: number, modified: boolean) {
    current = current.replaceAll('\u00a0', ' ');
    if (current === '') { this.value = ''; this.valid = true; }
    if (current !== this.value || modified) this.valid = false;
    this.keyAt = now;
    this.expected = !this.valid ? undefined : key.length === 1 ? this.value + key
      : key === 'Backspace' ? this.value.slice(0, -1) : undefined;
  }

  // The browser's own announcement of an edit, read before the page can change the draft.
  beforeInput(kind: string, payload: string | null, current: string) {
    current = current.replaceAll('\u00a0', ' ');
    // An empty draft holds nothing of the page's, so dictation into it starts afresh, as a key does.
    if (current === '') { this.value = ''; this.valid = true; }
    this.announced = personal.includes(kind) && payload !== null ? { kind, payload, text: current } : undefined;
  }

  cancelBeforeInput() { this.announced = undefined; }

  // Some editors apply a trusted beforeinput themselves without emitting input. Only its exact announced edit counts.
  settleBeforeInput(current: string, now: number) {
    current = current.replaceAll('\u00a0', ' ');
    const announced = this.announced;
    this.announced = undefined;
    if (!this.valid || !announced || announced.text !== this.value || !replacedRange(this.value, current, announced.payload)) {
      this.valid = false;
      return false;
    }
    this.value = current;
    this.expected = undefined;
    this.keyAt = now;
    return true;
  }

  input(current: string, data: string | null, kind: string, now: number) {
    current = current.replaceAll('\u00a0', ' ');
    const announced = this.announced;
    this.announced = undefined;
    // A typographic apostrophe or quote arrives as text with no key of its own (a keyboard's smart punctuation, the
    // character viewer), so "I’m vegetarian" typed still counts as typed.
    if (this.valid && this.expected === undefined && kind === 'insertText' && data && /^[‘’‚‛“”„«»]$/u.test(data) &&
        now - this.keyAt <= 2000 && current === this.value + data) {
      this.value = current;
      return true;
    }
    if (now - this.keyAt <= 500 && ['insertText', 'deleteContentBackward'].includes(kind) && this.expected !== undefined &&
        current === this.expected && (kind !== 'insertText' || data === current.slice(this.value.length))) {
      this.value = current;
      this.expected = undefined;
      return true;
    }
    // Otherwise the edit must be exactly what the browser announced, wherever the caret is.
    if (this.valid && announced?.kind === kind && announced.text === this.value && replacedRange(this.value, current, announced.payload)) {
      this.value = current;
      this.expected = undefined;
      this.keyAt = now;
      return true;
    }
    this.valid = false;
    return false;
  }

  // The draft as the person's own edits left it, however long they paused before Send: only an edit that wasn't
  // theirs (a page rewrite, a paste, a keyless insert) ends it, never the time.
  read(current: string) {
    return this.valid && current.replaceAll('\u00a0', ' ') === this.value ? current : undefined;
  }
}
