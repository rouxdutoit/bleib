// The line bleib writes at the top of a draft: a label, then each memory as its own stored sentence, as AutoFill
// inserts exactly the stored value. Never a case-inflected fragment such as "einen Gangplatz".
const labels = { en: 'About me', de: 'Über mich' } as const;
const labelled = /^(?:About me|Über mich): /u;

// The most details one ask can offer: its pills are chosen by index.
export const askPillLimit = 6;

export function aboutSentence(text: string) {
  const sentence = text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  return /[.!?]$/u.test(sentence) ? sentence : sentence + '.';
}

export function aboutLine(language: 'en' | 'de' | undefined, facts: readonly string[]) {
  return facts.length ? labels[language ?? 'en'] + ': ' + facts.join(' ') : '';
}

// A pill names a detail, so its source reads without the sentence's full stop.
export function aboutDetail(fact: string) {
  return fact.replace(/[.!]$/u, '');
}

// The sentences of a line that holds `count` memories, or undefined when a memory of several sentences makes the
// split ambiguous. Lines written before loop 1 joined fragments with " · ".
export function aboutFacts(content: string, count: number): string[] | undefined {
  const label = labelled.exec(content);
  if (!label || count < 1) return;
  const body = content.slice(label[0].length);
  if (count === 1) return [body];
  const facts = body.includes(' · ') ? body.split(' · ') : body.split(/(?<=[.!?]) (?=\S)/u);
  return facts.length === count ? facts : undefined;
}
