import type { Site } from './providers';

export const importLimit = 96 * 1024;
const itemsLimit = 200;
const groups = ['about', 'preferences', 'memories'] as const;
type Group = typeof groups[number];
type Language = 'en' | 'de';
export const unsafeImportText = /[<>\p{Cf}\p{Cc}]|(?:https?:\/\/|javascript:|data:text\/html|www\.)/iu;

// The tour hands off through the provider's Copy control and a user paste.
// See docs/provider-import-boundaries.md for the provider terms and settings boundaries.
const personalization = {
  chatgpt: ['custom instructions, personality, and characteristics', 'benutzerdefinierte Anweisungen, Persönlichkeit und Eigenschaften'],
  claude: ['profile instructions, preferences, and writing styles', 'Profilanweisungen, Vorlieben und Schreibstile'],
  gemini: ['saved info and instructions', 'gespeicherte Infos und Anweisungen'],
};

export function importPrompt(site: Site, language: Language) {
  const example = JSON.stringify({ format: 'bleib-import', version: 1, source: site, language,
    about: [], preferences: [], memories: [] });
  return language === 'de'
    ? `Liste auf, was du über mich weißt. Nutze auch die Personalisierung, die du sehen kannst (${personalization[site][1]}). Unter about kommen Name und Rolle, unter preferences Antwortlänge, Ton, Format, Sprache und Einheiten, unter memories die übrigen Erinnerungen. Schreib kurze Sätze aus meiner Sicht, eine Angabe pro Eintrag. Erfinde nichts. Gib nur einen JSON-Codeblock in diesem Format aus: ${example}`
    : `List everything you remember about me, including any personalization you can see (${personalization[site][0]}). Put name and role in about, answer length, tone, format, language and units in preferences, and other memories in memories. Write short first-person sentences, one fact per item. Invent nothing. Return only one JSON code block in this format: ${example}`;
}

export type ImportFact = { content: string; group: Group };
type ParsedImport = { site: Site; facts: ImportFact[] };

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid import object');
  return value as Record<string, unknown>;
}

function fact(value: unknown) {
  const item = typeof value === 'string' ? { text: value } : record(value);
  if (Object.keys(item).some(key => key !== 'text' && key !== 'kind') ||
      item.kind !== undefined && (typeof item.kind !== 'string' || !/^[a-z][a-z.-]{0,39}$/u.test(item.kind))) throw new Error('Invalid import item');
  const content = typeof item.text === 'string' ? item.text.trim() : '';
  if (content.length < 2 || content.length > 500 || unsafeImportText.test(content)) throw new Error('Invalid import text');
  return content;
}

function bounded(text: string) {
  if (text.length > importLimit || new TextEncoder().encode(text).length > importLimit) throw new Error('Import is too large');
}

function envelope(value: unknown, expected?: Site): ParsedImport {
  const data = record(value);
  const keys = ['format', 'version', 'source', 'language', ...groups];
  if (Object.keys(data).length !== keys.length || !keys.every(key => Object.hasOwn(data, key)) ||
      data.format !== 'bleib-import' || data.version !== 1 || data.language !== 'en' && data.language !== 'de' ||
      data.source !== 'chatgpt' && data.source !== 'claude' && data.source !== 'gemini' || expected && data.source !== expected) {
    throw new Error('Invalid bleib import header');
  }
  const facts: ImportFact[] = [];
  for (const group of groups) {
    const items = data[group];
    if (!Array.isArray(items) || items.length + facts.length > itemsLimit) throw new Error('Too many import items');
    for (const item of items) facts.push({ content: fact(item), group });
  }
  return { site: data.source, facts };
}

export function importFile(text: string, expected?: Site) {
  bounded(text);
  return envelope(JSON.parse(text), expected);
}

const tag = /^(about|über mich|preference|vorliebe|memory|erinnerung):\s*/iu;
const literal = /^(?:i (?:am|prefer|like|avoid|use|work|write|usually|have|live)|i['’]m|my |ich (?:bin|bevorzuge|mag|meide|verwende|arbeite|schreibe|habe|wohne)|mein(?:e|er)? )/iu;

function fallback(text: string): ImportFact[] {
  if (/[<>]/u.test(text)) throw new Error('Invalid import text');
  const facts: ImportFact[] = [];
  for (const line of text.split(/\r?\n/u)) {
    const clean = line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/u, '');
    const match = tag.exec(clean);
    if (!match && !literal.test(clean)) continue;
    const key = match?.[1]?.toLowerCase();
    facts.push({ content: fact(clean.slice(match?.[0].length ?? 0)),
      group: key === 'about' || key === 'über mich' ? 'about' : key === 'preference' || key === 'vorliebe' ? 'preferences' : 'memories' });
    if (facts.length > itemsLimit) throw new Error('Too many import items');
  }
  return facts;
}

// A pasted answer comes from the AI the tour opened, so a reply with only the three groups needs no header.
// That lets the prompt ask for less; exported files keep the full header.
function withHeader(value: unknown, site: Site) {
  const data = record(value);
  const keys = Object.keys(data);
  if (!keys.length || !keys.every(key => (groups as readonly string[]).includes(key))) return value;
  return { format: 'bleib-import', version: 1, source: site, language: 'en', about: [], preferences: [], memories: [], ...data };
}

export function importReply(text: string, site: Site) {
  bounded(text);
  const blocks = [...text.matchAll(/^\x60{3}(?:[a-z][a-z0-9_-]*)?[ \t]*\r?\n([\s\S]*?)^\x60{3}[ \t]*$/gimu)];
  const last = blocks.at(-1)?.[1];
  const candidate = (last ?? text).trim();
  if (candidate.startsWith('{')) {
    let parsed: unknown;
    try { parsed = JSON.parse(candidate); } catch { return fallback(candidate); }
    return envelope(withHeader(parsed, site), site).facts;
  }
  return fallback(candidate);
}
