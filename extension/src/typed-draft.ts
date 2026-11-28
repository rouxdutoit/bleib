// Quiet capture follows an uninterrupted sequence of typed characters, never a later page read.
export class TypedDraft {
  private value = '';
  private expected?: string;
  private keyAt = 0;
  private valid = true;

  key(key: string, current: string, now: number, modified: boolean) {
    current = current.replaceAll('\u00a0', ' ');
    if (current === '') { this.value = ''; this.valid = true; }
    if (current !== this.value || modified) this.valid = false;
    this.keyAt = now;
    this.expected = !this.valid ? undefined : key.length === 1 ? this.value + key
      : key === 'Backspace' ? this.value.slice(0, -1) : undefined;
  }

  input(current: string, data: string | null, kind: string, now: number) {
    current = current.replaceAll('\u00a0', ' ');
    // A typographic apostrophe or quote arrives as text with no key of its own (a keyboard's smart punctuation, the
    // character viewer), so "I’m vegetarian" typed still counts as typed (promise audit P22). Nothing else does.
    if (this.valid && this.expected === undefined && kind === 'insertText' && data && /^[‘’‚‛“”„«»]$/u.test(data) &&
        now - this.keyAt <= 2000 && current === this.value + data) {
      this.value = current;
      return true;
    }
    if (now - this.keyAt > 500 || !['insertText', 'deleteContentBackward'].includes(kind) ||
        this.expected === undefined || current !== this.expected || kind === 'insertText' && data !== current.slice(this.value.length)) {
      this.valid = false;
      return false;
    }
    this.value = current;
    this.expected = undefined;
    return true;
  }

  read(current: string, now: number) {
    return this.valid && current.replaceAll('\u00a0', ' ') === this.value && now - this.keyAt <= 2000 ? current : undefined;
  }
}
