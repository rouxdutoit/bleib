import { readExportRecords } from './export-records';
import type { Site } from './providers';
import { decodeText, maxDocument, readArchive, readText } from './export-archive';

export type ExportDetail = { content: string; source: 'memory' | 'chat' };

type RecordValue = Record<string, unknown>;
const object = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const strings = (value: unknown) => array(value).filter((item): item is string => typeof item === 'string');
const text = (value: unknown) => typeof value === 'string' ? value : '';
const geminiProduct = /^Gemini[ -]Apps$/u;
const geminiPrompt = /^Prompted[ \u00a0]+(.+)$/su;
const memoryFile = /^(?:memories|memory|saved[_ -](?:memories|info|information))\.(json|html)$/iu;

function supported(site: Site, path: string, archive: boolean) {
  const name = path.split('/').at(-1) ?? '';
  if (memoryFile.test(name)) return true;
  if (site === 'chatgpt') return /^(?:conversations(?:-\d+)?\.json|chat\.html)$/iu.test(name);
  if (site === 'claude') return /^conversations\.json$/iu.test(name);
  return /^myactivity\.(?:json|html)$/iu.test(name) && (!archive || /(?:^|\/)Gemini[ -]Apps\/MyActivity\./iu.test(path));
}

const preference = /^(?:(?:i (?:prefer|like|usually (?:book|choose|cook|travel)|always (?:book|choose))|my (?:preferred|favou?rite) [^\n]{1,35} is|ich (?:bevorzuge|mag|buche immer|wähle immer|koche normalerweise)|mein(?:e)? Lieblings\p{L}+ ist) [^.!?\n]{2,130}|i (?:am|['’]m) (?:a )?(?:vegetarian|vegan)|ich (?:bin|esse) (?:vegetarier(?:in)?|vegetarisch|vegan))[.!]?$/iu;
const unclear = /[:;<>\p{Cf}\p{Cc}]|\b(?:if|unless|would|pretend|imagine|quoted|hypothetical|roleplay|wenn|falls|stell dir|angenommen)\b/iu;

function* chatLines(input: string) {
  const clean = input.trim();
  if (!unclear.test(clean) && preference.test(clean)) yield clean;
}

function* savedLines(input: string) {
  for (const line of input.split(/\r?\n/u)) {
    const clean = line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/u, '');
    if (clean.length >= 2 && !/^(?:#|\*\*.+\*\*$)|:\s*$/u.test(clean)) yield clean;
  }
}

function* savedJson(value: unknown): Generator<string> {
  const root = object(value);
  const entries = Array.isArray(value) ? value : root.memories ?? root.saved_memories ?? root.saved_info ?? [value];
  for (const item of array(entries)) {
    const record = object(item);
    if (record.deleted === true || record.is_deleted === true || record.status === 'deleted') continue;
    const source = typeof item === 'string' ? item : text(record.conversations_memory ?? record.memory ?? record.content ?? record.text);
    yield* savedLines(source);
    for (const project of Object.values(object(record.project_memories))) yield* savedLines(text(project));
  }
}

function* chatJson(site: Site, record: RecordValue) {
  if (site === 'gemini') {
    if (!strings(record.products).some(product => geminiProduct.test(product))) return;
    const prompt = geminiPrompt.exec(text(record.title))?.[1];
    if (prompt) yield* chatLines(prompt);
  } else if (site === 'claude') {
    for (const message of array(record.chat_messages).map(object)) {
      if (message.sender !== 'human') continue;
      const blocks = array(message.content).map(object);
      const body = blocks.length ? blocks.filter(block => block.type === 'text').map(block => text(block.text)) : [text(message.text)];
      yield* chatLines(body.join('\n'));
    }
  } else {
    const mapping = object(record.mapping);
    const seen = new Set<string>();
    let cursor = text(record.current_node);
    while (cursor && !seen.has(cursor) && Object.hasOwn(mapping, cursor)) {
      seen.add(cursor);
      const node = object(mapping[cursor]);
      const message = object(node.message);
      const content = object(message.content);
      if (object(message.author).role === 'user' && content.content_type === 'text') {
        yield* chatLines(strings(content.parts).join('\n'));
      }
      cursor = text(node.parent);
    }
  }
}

function* htmlDetails(site: Site, source: string, memory: boolean) {
  // Template contents are inert. The export never enters the live document.
  const template = document.createElement('template');
  template.innerHTML = source;
  const root = template.content;
  for (const node of root.querySelectorAll('script, style, template, iframe, object, embed')) node.remove();
  if (memory) {
    for (const node of root.querySelectorAll('[data-memory], .saved-memory, .saved-info')) yield* savedLines(node.textContent ?? '');
  } else if (site === 'chatgpt') {
    for (const node of root.querySelectorAll('.message')) {
      if (!node.parentElement?.closest('.message') && node.querySelector(':scope > .author')?.textContent?.trim() === 'user') {
        const body = node.querySelector(':scope > :nth-child(2)');
        if (body) yield* chatLines(body.textContent ?? '');
      }
    }
  } else if (site === 'gemini') {
    for (const card of root.querySelectorAll('.outer-cell')) {
      const header = card.querySelector('.header-cell');
      if (!geminiProduct.test((header?.querySelector('p') ?? header)?.textContent?.trim() ?? '')) continue;
      const cell = card.querySelector('.content-cell');
      const prompt = geminiPrompt.exec(cell?.firstChild?.textContent?.trim() ?? '')?.[1];
      if (prompt) yield* chatLines(prompt);
    }
  }
}

type DocumentPart = { name: string; read: () => AsyncIterable<string> };
const isMemory = (name: string) => memoryFile.test(name.split('/').at(-1) ?? '');

async function* details(site: Site, part: DocumentPart) {
  const memory = isMemory(part.name);
  const chunks = part.read();
  if (!memory && !/\.html$/iu.test(part.name)) {
    for await (const record of readExportRecords(chunks)) {
      for (const content of chatJson(site, object(record))) yield { content, source: 'chat' as const };
    }
    return;
  }
  const source = await readText(chunks);
  const values = /\.html$/iu.test(part.name) ? htmlDetails(site, source, memory) : savedJson(JSON.parse(source) as unknown);
  for (const content of values) yield { content, source: memory ? 'memory' as const : 'chat' as const };
}

export async function providerExport(site: Site, file: File) {
  const zipped = /\.zip$/iu.test(file.name);
  const documents = zipped ? await readArchive(file, path => supported(site, path, true))
    : supported(site, file.name, false) && file.size <= maxDocument
      ? [{ name: file.name, read: () => decodeText(file.stream()) }] : [];
  if (!documents.length) throw new Error('No supported export documents');
  const entries = new Map<string, ExportDetail>();
  const encoder = new TextEncoder();
  let size = 0;
  for (const item of documents.sort((a, b) => Number(isMemory(b.name)) - Number(isMemory(a.name)))) {
    for await (const detail of details(site, item)) {
      if (detail.content.length > 8000 || /[\p{Cc}\p{Cf}]/u.test(detail.content)) continue;
      const key = detail.content.normalize('NFKC').trim().toLowerCase().replace(/[.!]$/u, '');
      if (entries.has(key)) continue;
      size += encoder.encode(JSON.stringify(detail)).length + 1;
      if (size > 120 * 1024 || entries.size >= 100) throw new Error('Too many details in this export');
      entries.set(key, detail);
    }
  }
  return [...entries.values()];
}
