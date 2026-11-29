import { readExportRecords } from './export-records';
import type { Site } from './providers';
import { decodeText, maxDocument, readArchive, readText } from './export-archive';

export type ExportDetail = { content: string; source: 'memory' | 'chat'; observedAt?: number };

type RecordValue = Record<string, unknown>;
const object = (value: unknown): RecordValue => value && typeof value === 'object' && !Array.isArray(value) ? value as RecordValue : {};
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const strings = (value: unknown) => array(value).filter((item): item is string => typeof item === 'string');
const text = (value: unknown) => typeof value === 'string' ? value : '';
const geminiProduct = /^Gemini[ -]Apps$/u;
const geminiPrompt = /^(?:Prompted|Eingabe:)[ \u00a0]+(.+)$/su;
const memoryFile = /^(?:memories|memory|saved[_ -](?:memories|info|information))\.(json|html)$/iu;

function supported(site: Site, path: string, archive: boolean) {
  const name = path.split('/').at(-1) ?? '';
  if (memoryFile.test(name)) return true;
  if (site === 'chatgpt') return /^(?:conversations(?:-\d+)?\.json|chat\.html)$/iu.test(name);
  if (site === 'claude') return /^conversations\.json$/iu.test(name);
  return /^myactivity\.(?:json|html)$/iu.test(name) && (!archive || /(?:^|\/)Gemini[ -]Apps\/MyActivity\./iu.test(path));
}

const preference = /^(?:(?:i (?:prefer|like|usually (?:book|choose|cook|travel)|always (?:book|choose))|my (?:preferred|favou?rite) [^\n]{1,35} is|ich (?:bevorzuge|mag|buche immer|wähle immer|koche normalerweise)|mein(?:e)? Lieblings\p{L}+ ist) [^.!?\n]{2,130}|i (?:am|['’]m) (?:a )?(?:vegetarian|vegan)|ich (?:bin|esse) (?:vegetarier(?:in)?|vegetarisch|vegan))[.!]?$/iu;
const unclear = /[:;<>\p{Cf}\p{Cc}]|\b(?:if|unless|would|pretend|imagine|quoted|hypothetical|roleplay|today|tonight|right now|heute|gerade|wenn|falls|stell dir|angenommen)\b/iu;
const lastingFact = /^(?:I (?:live in|moved to|have (?:asthma|diabetes|an allergy|an intolerance)|work as)|My (?:hotel budget|salary|partner|daughter|son) (?:is|has)|Ich (?:wohne in|habe (?:Asthma|Diabetes|eine Allergie|eine Unverträglichkeit)|arbeite als)|Mein(?:e)? (?:Hotelbudget|Gehalt|Partner(?:in)?|Tochter|Sohn) (?:ist|hat))\b[^.!?\n]{0,130}[.!]?$/iu;
const observedAt = (...values: unknown[]) => {
  for (const value of values) {
    const time = typeof value === 'number' ? (value < 1e11 ? value * 1000 : value)
      : typeof value === 'string' && /^\d{4}-\d\d-\d\dT/u.test(value) ? Date.parse(value) : NaN;
    if (Number.isSafeInteger(time) && time > 0 && time < 8.64e15) return time;
  }
};

function* chatLines(input: string, time?: number): Generator<ExportDetail> {
  const clean = input.trim();
  if (!unclear.test(clean) && (preference.test(clean) || lastingFact.test(clean))) {
    yield { content: clean, source: 'chat', ...(time === undefined ? {} : { observedAt: time }) };
  }
}

function* savedLines(input: string) {
  for (const line of input.split(/\r?\n/u)) {
    const clean = line.trim().replace(/^(?:[-*+•]|\d+[.)])\s+/u, '');
    if (clean.length >= 2 && !/^(?:#|\*\*.+\*\*$)|:\s*$/u.test(clean)) yield clean;
  }
}

function* savedJson(value: unknown): Generator<ExportDetail> {
  const root = object(value);
  const entries = Array.isArray(value) ? value : root.memories ?? root.saved_memories ?? root.saved_info ?? [value];
  for (const item of array(entries)) {
    const record = object(item);
    if (record.deleted === true || record.is_deleted === true || record.status === 'deleted') continue;
    const source = typeof item === 'string' ? item : text(record.conversations_memory ?? record.memory ?? record.content ?? record.text);
    const time = observedAt(record.updated_at, record.update_time, record.created_at, record.create_time);
    const bodies = [source, ...Object.values(object(record.project_memories)).map(text)];
    for (const body of bodies) for (const content of savedLines(body)) {
      yield { content, source: 'memory', ...(time === undefined ? {} : { observedAt: time }) };
    }
  }
}

function* chatJson(site: Site, record: RecordValue) {
  if (site === 'gemini') {
    if (!strings(record.products).some(product => geminiProduct.test(product))) return;
    const prompt = geminiPrompt.exec(text(record.title))?.[1];
    if (prompt) yield* chatLines(prompt, observedAt(record.time));
  } else if (site === 'claude') {
    for (const message of array(record.chat_messages).map(object)) {
      if (message.sender !== 'human') continue;
      const blocks = array(message.content).map(object);
      const body = blocks.length ? blocks.filter(block => block.type === 'text').map(block => text(block.text)) : [text(message.text)];
      yield* chatLines(body.join('\n'), observedAt(message.created_at, message.updated_at));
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
        yield* chatLines(strings(content.parts).join('\n'), observedAt(message.create_time, message.update_time));
      }
      cursor = text(node.parent);
    }
  }
}

function* htmlDetails(site: Site, source: string, memory: boolean) {
  // A parsed document has no browsing context, so the export's scripts never run and its images never load.
  // It never enters the live document.
  const root = new DOMParser().parseFromString(source, 'text/html');
  for (const node of root.querySelectorAll('script, style, template, iframe, object, embed')) node.remove();
  if (memory) {
    for (const node of root.querySelectorAll('[data-memory], .saved-memory, .saved-info')) {
      for (const content of savedLines(node.textContent ?? '')) yield { content, source: 'memory' as const };
    }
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
      yield* chatJson(site, object(record));
    }
    return;
  }
  const source = await readText(chunks);
  yield* /\.html$/iu.test(part.name) ? htmlDetails(site, source, memory) : savedJson(JSON.parse(source) as unknown);
}

export async function providerExport(site: Site, file: File) {
  const zipped = /\.zip$/iu.test(file.name);
  const documents = zipped ? await readArchive(file, path => supported(site, path, true))
    : supported(site, file.name, false) && file.size <= maxDocument
      ? [{ name: file.name, read: () => decodeText(file.stream()) }] : [];
  if (!documents.length) throw new Error('No supported export documents');
  const entries: ExportDetail[] = [];
  const encoder = new TextEncoder();
  let size = 0;
  for (const item of documents.sort((a, b) => Number(isMemory(b.name)) - Number(isMemory(a.name)))) {
    for await (const detail of details(site, item)) {
      if (detail.content.length > 8000 || /[\p{Cc}\p{Cf}]/u.test(detail.content)) continue;
      size += encoder.encode(JSON.stringify(detail)).length + 1;
      if (size > 320 * 1024 || entries.length >= 600) throw new Error('Too many details in this export');
      entries.push(detail);
    }
  }
  return entries;
}
