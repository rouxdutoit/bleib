const closedDiet = /^I (?:eat (?:vegetarian|vegan|pescatarian)|(?:don['’]t|do not|never) eat meat)[.!]?$/iu;

export function candidateFact(value: string): string | undefined {
  const text = value.trim();
  return text.length <= 240 && !text.endsWith('?') && !/[\p{Cc}\p{Cf}]/u.test(text) &&
    (/^(?:I(?:['’]m| am| prefer| like| love| avoid| live| moved| work| use| cook for| usually cook for| have| always (?:book|choose|use)| (?:only |usually |mostly )?drink| take my)|My [\p{L} ]{1,40} is|Ich (?:bin|mag|bevorzuge|meide|wohne|arbeite|koche (?:meistens |normalerweise )?für|habe|esse|trinke|sitze (?:gern|gerne|lieber|am liebsten)|buche immer|wähle immer)|Mein(?:e|er)? [\p{L} ]{1,40} ist)\s+\S/iu.test(text) || closedDiet.test(text))
    ? text : undefined;
}

// An explicit owner entry can be uncertain. Only split prose at sentence
// boundaries when the following sentence is recognizable as a separate fact.
export function memoryStatements(text: string, language: 'en' | 'de') {
  return text.trim().split(/\r?\n/u).flatMap(line => {
    const statements: string[] = [];
    for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(line)) {
      const value = segment.trim();
      if (!value) continue;
      if (!statements.length || candidateFact(value)) statements.push(value);
      else statements[statements.length - 1] += ' ' + value;
    }
    return statements;
  });
}
