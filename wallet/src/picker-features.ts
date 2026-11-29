export const pickerDimensions = 8192;

function bucket(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return (hash >>> 0) % pickerDimensions;
}

export function pickerFeatures(text: string) {
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const counts = new Map<number, number>();
  function add(word: string, weight: number) {
    const index = bucket(word);
    counts.set(index, (counts.get(index) ?? 0) + weight);
  }
  for (const [index, word] of words.entries()) {
    add(word, 3);
    if (index) add(words[index - 1] + ' ' + word, 2);
    const bounded = `^${word}$`;
    for (const width of [3, 4, 5]) {
      for (let offset = 0; offset <= bounded.length - width; offset++) add('~' + bounded.slice(offset, offset + width), 1);
    }
  }
  const norm = Math.sqrt([...counts.values()].reduce((sum, count) => sum + count ** 2, 0));
  return [...counts].map(([index, value]) => [index, Math.fround(value / norm)] as const);
}
