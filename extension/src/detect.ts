export function candidateFact(value: string): string | undefined {
  const text = value.trim();
  return text.length <= 240 && !/[\p{Cc}\p{Cf}]/u.test(text) &&
    /^(?:I(?:['’]m| am| prefer| like| love| avoid| live| moved| work| use| have)|My [\p{L} ]{1,40} is|Ich (?:bin|mag|bevorzuge|wohne|arbeite|habe|esse))/iu.test(text)
    ? text : undefined;
}
