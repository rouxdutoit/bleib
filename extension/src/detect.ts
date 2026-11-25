export function candidateFact(value: string): string | undefined {
  const text = value.trim();
  return text.length <= 240 && !text.endsWith('?') && !/[\p{Cc}\p{Cf}]/u.test(text) &&
    /^(?:I(?:['’]m| am| prefer| like| love| avoid| live| moved| work| use| cook for| usually cook for| have| always (?:book|choose|use))|My [\p{L} ]{1,40} is|Ich (?:bin|mag|bevorzuge|meide|wohne|arbeite|koche (?:meistens |normalerweise )?für|habe|esse|buche immer|wähle immer)|Mein(?:e|er)? [\p{L} ]{1,40} ist)\s+\S/iu.test(text)
    ? text : undefined;
}
