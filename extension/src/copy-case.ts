// Apple's two capitalisation styles (HIG Writing). A command's label is title-style ("Save Recovery Kit…"); the sheet,
// step or heading it opens is sentence-style ("Save recovery kit"). Deriving the title keeps the two from drifting.
// Names keep their capital: providers, apps, languages and keys, and any word with an inner capital (ChatGPT, AIs).
// "Memory" is a name only beside the AI whose feature it is ("Switch off Memory in ChatGPT").
const names = new Set(['Claude', 'Gemini', 'Cursor', 'Codex', 'Chrome', 'Firefox', 'Google', 'Edge', 'Safari', 'Mac', 'Windows',
  'Linux', 'English', 'Deutsch', 'German', 'Markdown', 'Git', 'Alt', 'Shift', 'Tab', 'Return', 'Enter', 'Escape',
  'Personal', 'Intelligence', 'Desktop', 'Code', 'CLI', 'Pilot', 'Skills', 'Settings', 'Personalization', 'I']);
const providerFeature = /\b(?:ChatGPT|Claude|Gemini|AIs)\b/u;

export function sentenceCase(language: 'en' | 'de', text: string) {
  // German nouns keep their capital; German titles are already written in sentence style.
  if (language !== 'en') return text;
  let start = true;
  return text.replace(/…$/u, '').replace(/[“"][^”"]*[”"]\S*|\S+/gu, word => {
    const first = start;
    start = /[.!?:]$/u.test(word);
    const letters = word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    if (first || /^[“"]/u.test(word) || !letters || /\p{Lu}/u.test(letters.slice(1)) || /[^\p{L}'’-]/u.test(letters) ||
      names.has(letters) || names.has(letters.replace(/[’']s?$/u, '')) || letters === 'bleib' || letters === 'Memory' && providerFeature.test(text)) return word;
    return word.replace(letters, letters[0]!.toLowerCase() + letters.slice(1));
  });
}
