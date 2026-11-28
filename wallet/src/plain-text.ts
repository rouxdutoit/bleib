// Typographic apostrophes and quotes read as the plain ones, so "I’m vegetarian." matches as "I'm vegetarian." does
// (promise audit P22). Only matching uses it: what the person wrote is kept as written.
export const plainQuotes = (text: string) => text.normalize('NFKC')
  .replace(/[‘’‚‛′ʼ＇]/gu, "'").replace(/[“”„‟″«»]/gu, '"');
