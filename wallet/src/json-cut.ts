// Text-exact edits of JSON an app owns: bleib takes out its own member and leaves every other byte as it was.

export type JsonNode =
  | { kind: 'object'; start: number; end: number; members: JsonMember[]; duplicate: boolean }
  | { kind: 'array'; start: number; end: number; elements: JsonNode[] }
  | { kind: 'value'; start: number; end: number };
export type JsonMember = { key: string; keyStart: number; value: JsonNode };

// Offsets of every object member and array element. Only for text JSON.parse has already accepted.
export function jsonTree(text: string): JsonNode {
  let index = 0;
  const space = () => { while (/[ \t\r\n]/u.test(text[index] ?? '')) index++; };
  const string = () => {
    const start = index;
    for (index++; text[index] !== '"'; index++) if (text[index] === '\\') index++;
    index++;
    return JSON.parse(text.slice(start, index)) as string;
  };
  const value = (): JsonNode => {
    space();
    const start = index;
    const char = text[index];
    if (char === '{') {
      index++;
      const members: JsonMember[] = [];
      const keys = new Set<string>();
      let duplicate = false;
      space();
      if (text[index] === '}') { index++; return { kind: 'object', start, end: index, members, duplicate }; }
      for (;;) {
        space();
        const keyStart = index;
        const key = string();
        if (keys.has(key)) duplicate = true;
        keys.add(key);
        space();
        index++; // :
        members.push({ key, keyStart, value: value() });
        space();
        if (text[index++] === '}') return { kind: 'object', start, end: index, members, duplicate };
      }
    }
    if (char === '[') {
      index++;
      const elements: JsonNode[] = [];
      space();
      if (text[index] === ']') { index++; return { kind: 'array', start, end: index, elements }; }
      for (;;) {
        elements.push(value());
        space();
        if (text[index++] === ']') return { kind: 'array', start, end: index, elements };
      }
    }
    if (char === '"') { string(); return { kind: 'value', start, end: index }; }
    while (index < text.length && !/[ \t\r\n,\]}]/u.test(text[index]!)) index++;
    return { kind: 'value', start, end: index };
  };
  return value();
}

// The node at path, or undefined when a step is missing or names a key the object has twice.
export function jsonNode(tree: JsonNode, path: (string | number)[]) {
  let node: JsonNode | undefined = tree;
  for (const step of path) {
    if (!node) return undefined;
    if (typeof step === 'number') node = node.kind === 'array' ? node.elements[step] : undefined;
    else node = node.kind === 'object' && !node.duplicate ? node.members.find(member => member.key === step)?.value : undefined;
  }
  return node;
}

// Removes one object member or array element, with one neighbouring comma and the space up to its neighbour.
// The only child leaves {} or []. Anything not found, or a key the object has twice, leaves the text as it is.
export function cutJson(text: string, path: (string | number)[]) {
  if (!path.length) return text;
  const parent = jsonNode(jsonTree(text), path.slice(0, -1));
  const step = path[path.length - 1]!;
  let spans: { start: number; end: number }[];
  let at: number;
  if (typeof step === 'number') {
    if (parent?.kind !== 'array') return text;
    spans = parent.elements;
    at = step < spans.length ? step : -1;
  } else {
    if (parent?.kind !== 'object' || parent.duplicate) return text;
    spans = parent.members.map(member => ({ start: member.keyStart, end: member.value.end }));
    at = parent.members.findIndex(member => member.key === step);
  }
  if (at < 0 || !parent) return text;
  if (spans.length === 1) return text.slice(0, parent.start + 1) + text.slice(parent.end - 1);
  if (at < spans.length - 1) return text.slice(0, spans[at]!.start) + text.slice(spans[at + 1]!.start);
  return text.slice(0, spans[at - 1]!.end) + text.slice(spans[at]!.end);
}
