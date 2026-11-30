// The passphrase bleib suggests when you create your bleib, as Safari suggests a strong password: password managers
// can't fill an extension's own page (founder, loop 5). Six common words with hyphens, picked with the browser's
// cryptographic random numbers, never fewer than 20 characters. The word lists are bleib's own (common, short, plain
// ASCII words, so any keyboard can type them): 4,096 English and 4,096 German words, so six words give 72 bits in
// either language (LOOPFIX 6 asked for at least 70; the five words from 617 and 499 words before gave 46 and 45).
import { germanWords } from './passphrase-words-de';
import { englishWords } from './passphrase-words-en';

export const passphraseWords = { en: englishWords, de: germanWords } as const;

// A uniform index below `size`, without the bias a plain modulo would add. Both lists hold 2^12 words, so no draw is
// ever thrown away today; the check keeps the pick uniform if a list changes size.
export function pick(size: number, random: (values: Uint32Array) => Uint32Array) {
  const limit = Math.floor(0x1_0000_0000 / size) * size;
  const value = new Uint32Array(1);
  do random(value); while (value[0]! >= limit);
  return value[0]! % size;
}

export function suggestPassphrase(language: 'en' | 'de' = 'en', words = 6,
  random: (values: Uint32Array) => Uint32Array = values => crypto.getRandomValues(values)) {
  const list = passphraseWords[language];
  for (;;) {
    const phrase = Array.from({ length: words }, () => list[pick(list.length, random)]!).join('-');
    if (phrase.length >= 20) return phrase;
  }
}

// Copies the suggested passphrase and, where the browser lets bleib read the clipboard, clears it after 90 seconds if it
// still holds that passphrase (never something the person copied since).
export async function copyForAWhile(text: string, clipboard: Pick<Clipboard, 'writeText' | 'readText'> = navigator.clipboard,
  wait = 90_000, later: (run: () => void, ms: number) => unknown = (run, ms) => setTimeout(run, ms)) {
  await clipboard.writeText(text);
  later(() => {
    void clipboard.readText().then(current => current === text ? clipboard.writeText('') : undefined).catch(() => {});
  }, wait);
}
