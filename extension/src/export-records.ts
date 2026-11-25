// Conversation exports are arrays of objects. Keep one conversation in memory at a time.
export async function* readExportRecords(chunks: AsyncIterable<string>) {
  let state: 'open' | 'first' | 'object' | 'separator' | 'end' = 'open';
  let depth = 0;
  let quoted = false;
  let escaped = false;
  let pieces: string[] = [];

  for await (const chunk of chunks) {
    let start = 0;
    for (let index = 0; index < chunk.length; index++) {
      const char = chunk[index];
      if (depth) {
        if (quoted) {
          if (escaped) escaped = false;
          else if (char === '\\') escaped = true;
          else if (char === '"') quoted = false;
        } else if (char === '"') quoted = true;
        else if (char === '{' || char === '[') depth++;
        else if (char === '}' || char === ']') depth--;
        if (!depth) {
          pieces.push(chunk.slice(start, index + 1));
          yield JSON.parse(pieces.join('')) as unknown;
          pieces = [];
          state = 'separator';
        }
        continue;
      }
      if (char === ' ' || char === '\t' || char === '\r' || char === '\n') continue;
      if (state === 'open' && char === '[') state = 'first';
      else if ((state === 'first' || state === 'separator') && char === ']') state = 'end';
      else if (state === 'separator' && char === ',') state = 'object';
      else if ((state === 'first' || state === 'object') && char === '{') {
        start = index;
        depth = 1;
      } else throw new Error('Invalid conversation records');
    }
    if (depth) pieces.push(chunk.slice(start));
  }
  if (state !== 'end' || depth) throw new Error('Incomplete conversation export');
}
