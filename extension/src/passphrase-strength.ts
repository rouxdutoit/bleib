// How hard a passphrase the person chose is to guess, offline, in the spirit of zxcvbn (LOOPFIX 8): it estimates the
// guesses an attacker who knows the usual tricks needs, not the characters typed. "password1234" is twelve characters
// and two guesses' worth of work. bleib's bar is four random words: four words from bleib's own 4,096-word lists, 48
// bits; bleib asks for 40, so four words of any kind people really pick at random pass, and three do not. bleib's
// suggested passphrase (six such words, 72 bits) always passes.
import { passphraseWords } from './passphrase-suggest';

export const strongBits = 40;

// The passwords and words people pick first, in English and German, which an attacker tries before anything else.
const common = new Set(['password', 'passwort', 'passphrase', 'qwerty', 'qwertz', 'azerty', 'letmein', 'welcome', 'willkommen', 'iloveyou',
  'admin', 'login', 'master', 'secret', 'geheim', 'hello', 'hallo', 'monkey', 'dragon', 'sunshine', 'princess', 'football', 'fussball',
  'baseball', 'shadow', 'superman', 'batman', 'trustno', 'starwars', 'whatever', 'freedom', 'computer', 'internet', 'schatz', 'liebe',
  'bleib', 'chatgpt', 'claude', 'gemini', 'test', 'abc', 'asdf', 'changeme', 'default', 'user', 'guest', 'summer', 'winter', 'sommer']);
const leet: Record<string, string> = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };
const keyboardRows = ['1234567890', 'qwertyuiop', 'qwertzuiop', 'asdfghjkl', 'yxcvbnm', 'zxcvbnm', 'abcdefghijklmnopqrstuvwxyz'];
let dictionary: Set<string> | undefined;
const known = () => dictionary ??= new Set([...passphraseWords.en, ...passphraseWords.de].map(word => word.toLowerCase()));

// A run of characters that follow each other on a keyboard row or in the alphabet, either way: "1234", "qwerty", "cba".
function sequential(run: string) {
  if (run.length < 3) return false;
  return keyboardRows.some(row => row.includes(run) || row.includes([...run].reverse().join('')));
}

function chunkBits(chunk: string): number {
  if (!chunk) return 0;
  const plain = [...chunk].map(char => leet[char] ?? char).join('');
  if (common.has(plain) || common.has(chunk)) return 1;
  if (new Set(chunk).size === 1) return Math.log2(chunk.length * 10);
  if (sequential(chunk)) return Math.log2(chunk.length * 20);
  if (/^(?:19|20)\d\d$/u.test(chunk)) return 7;
  if (known().has(plain)) return 12;
  // A common word with a number or letter stuck on ("password1", "summer2026") is that word and a small guess more.
  for (const word of common) {
    if (plain.startsWith(word) || plain.endsWith(word)) return 2 + chunkBits(plain.startsWith(word) ? chunk.slice(word.length) : chunk.slice(0, -word.length));
  }
  const pool = (/[a-z]/u.test(chunk) ? 26 : 0) + (/[A-Z]/u.test(chunk) ? 26 : 0) + (/\d/u.test(chunk) ? 10 : 0) + (/[^A-Za-z\d]/u.test(chunk) ? 33 : 0);
  // Letters that read like a word guess far faster than random ones: a pronounceable run counts as a word of its length.
  const vowels = (chunk.match(/[aeiouyäöü]/gu) ?? []).length / chunk.length;
  const wordlike = chunk.length >= 4 && /^[a-zäöüß]+$/u.test(chunk) && vowels >= 0.2 && vowels <= 0.65;
  const perChar = wordlike ? 2.5 : Math.log2(pool || 26);
  return chunk.length * perChar;
}

// The estimated bits of guessing work: each word, number and symbol run on its own, separators free.
export function passphraseBits(value: string) {
  const text = value.normalize('NFKC').trim();
  if (!text) return 0;
  const lower = text.toLowerCase();
  const plain = [...lower].map(char => leet[char] ?? char).join('').replace(/[^a-zäöüß]/gu, '');
  if (common.has(plain) || new Set(lower.replace(/\s/gu, '')).size <= 2) return 1;
  const chunks = lower.match(/[a-zäöüß]+|\d+|[^a-zäöüß\d\s_-]+/gu) ?? [];
  // A chunk repeated adds almost nothing ("dog dog dog dog").
  const seen = new Set<string>();
  let bits = 0;
  for (const chunk of chunks) {
    bits += seen.has(chunk) ? 1 : chunkBits(chunk);
    seen.add(chunk);
  }
  return bits;
}

export const strongPassphrase = (value: string) => value.length >= 12 && passphraseBits(value) >= strongBits;
