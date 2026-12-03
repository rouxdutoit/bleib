// Reads an AI's answer to "what do you remember about me?" in whatever shape it comes: the bleib JSON, any JSON list
// or object, a Markdown table, or bullets in the first, second or third person, in English or German. Every line it
// can't use comes back in `unread`, so nothing is dropped silently, as Migration Assistant tells you what it couldn't
// bring. Pure on purpose (no store, crypto, DOM or extension code), so the extension and the hosted app share it.

export type ReplySite = 'chatgpt' | 'claude' | 'gemini';
export type ImportLanguage = 'en' | 'de';
export const importGroups = ['about', 'preferences', 'memories'] as const;
export type ImportGroup = typeof importGroups[number];
type ImportFact = { content: string; group: ImportGroup };
export type ProviderReply = { facts: ImportFact[]; unread: string[] };

export const importLimit = 96 * 1024;
// Real ChatGPT answers run past 300 items (spike, 29 Nov 2026); the reveal groups and folds them, so the bound is only a
// guard against runaway text (the byte limit above).
export const importItemsLimit = 1000;
const factLength = 500;
const unsafeImportText = /[<>\p{Cf}\p{Cc}]|(?:https?:\/\/|javascript:|data:text\/html|www\.)/iu;

// The tour hands off through the provider's Copy control and a user paste.
// See docs/provider-import-boundaries.md for the provider terms and settings boundaries.
const personalization: Record<ReplySite, [string, string]> = {
  chatgpt: ['custom instructions, personality, and characteristics', 'benutzerdefinierte Anweisungen, Persönlichkeit und Eigenschaften'],
  claude: ['profile instructions, preferences, and writing styles', 'Profilanweisungen, Vorlieben und Schreibstile'],
  gemini: ['saved info and instructions', 'gespeicherte Infos und Anweisungen'],
};

export function importPrompt(site: ReplySite, language: ImportLanguage) {
  const example = JSON.stringify({ format: 'bleib-import', version: 1, source: site, language,
    about: [], preferences: [], memories: [] });
  return language === 'de'
    ? [
      `Bereite die Informationen über mich, die in künftigen Chats nützlich sind, für die Übernahme in eine andere KI auf. Nutze nur Erinnerungen und Personalisierung, die du tatsächlich sehen kannst (${personalization[site][1]}). Erfinde nichts und rate nicht. Leite keine Vorlieben allein aus meinem Verhalten ab. Lass einmalige Fragen, erledigte Aufgaben und Zugangsdaten wie Passwörter oder API-Schlüssel weg. Behalte ausdrücklich genannte laufende Projekte und längerfristige Anforderungen.`,
      'Schreib kurze, für sich verständliche Sätze in der Ich-Form. Trenne unabhängige Angaben und fasse sinngleiche zusammen. Behalte Verneinungen, Unsicherheit, Ausnahmen, Häufigkeiten, Zahlen, Daten und zeitlichen Geltungsbereich bei. Lass Einschränkungen beim zugehörigen Eintrag. Wenn sich Angaben widersprechen, behalte beide mit ihrem bekannten Kontext oder Datum bei. Verwende geläufige Begriffe nur bei gleicher Bedeutung.',
      'Unter about kommen Name und Rolle, unter preferences Wünsche zu Antwortlänge, Ton, Format, Sprache und Einheiten, unter memories weitere Fakten und persönliche Vorlieben. Stell innerhalb jeder Gruppe die Angaben zuerst, die in vielen künftigen Chats helfen können.',
      'Beispiele zur Umformulierung: Aus „Antworte kurz“ wird „Ich bevorzuge kurze Antworten.“ Aus „Ich esse einmal pro Woche Fisch, sonst vegetarisch“ wird „Ich esse überwiegend vegetarisch und einmal pro Woche Fisch.“ Die Beispiele zeigen nur den Stil. Übernimm ihren Inhalt nur, wenn er durch deine Erinnerungen belegt ist.',
      `Gib nur einen JSON-Codeblock in diesem Format aus. Verwende Deutsch für die Einträge. Die drei Gruppen enthalten ausschließlich Zeichenketten. Lass Gruppen ohne verlässliche Angaben leer und füge keine Felder hinzu: ${example}`,
    ].join(' ')
    : [
      `Prepare the information about me that would be useful in future chats so I can take it to another AI. Use only memories and personalization you can actually see (${personalization[site][0]}). Invent nothing and do not guess. Do not infer preferences from behavior alone. Leave out one-off questions, completed tasks, and credentials such as passwords or API keys. Keep explicitly stated ongoing projects and lasting constraints.`,
      'Write short, standalone first-person sentences. Split independent details and combine statements with the same meaning. Preserve negations, uncertainty, exceptions, frequency, numbers, dates, and temporal scope. Keep qualifications with the relevant fact. If facts conflict, keep both with their known context or dates. Use standard terms only when they preserve the meaning.',
      'Put name and role in about, preferences for answer length, tone, format, language, and units in preferences, and other facts and personal preferences in memories. Within each group, put the details most useful across future chats first.',
      'Examples of how to rewrite: “Keep answers short” becomes “I prefer short answers.” “I eat fish once a week, otherwise vegetarian” becomes “I eat mostly vegetarian meals and have fish once a week.” These are style examples only. Include their facts only if independently supported by your memories.',
      `Return only one JSON code block in this format. Write the entries in English. The three groups contain strings only. Leave groups empty when you have no reliable information for them, and add no extra fields: ${example}`,
    ].join(' ');
}

// The answer the import prompt asks for: a JSON block marked "format": "bleib-import", whose "source" names its AI.
export const bleibImportBlock = (text: string) => /["“”]format["“”]\s*:\s*["“”]bleib-import["“”]/u.test(text);

/** One fact as bleib stores it, or nothing when it is too short, too long, or carries markup, a link or control text. */
export function importFact(text: string) {
  const content = text.trim().replace(/[ \t]+/gu, ' ');
  // Leftover JSON (braces, brackets, an unmatched quote) means the line wasn't read cleanly, so it goes back as unread.
  const leftover = /[{}[\]]/u.test(content) || (content.match(/"/gu)?.length ?? 0) % 2 === 1;
  return content.length >= 2 && content.length <= factLength && !unsafeImportText.test(content) && !leftover ? content : undefined;
}

function bounded(text: string) {
  if (text.length > importLimit || new TextEncoder().encode(text).length > importLimit) throw new Error('Import is too large');
}

const skip = Symbol('skip');
type Statement = string | undefined | typeof skip;

// An answer's own framing is never a fact, wherever the AI put it (a list item, a JSON entry): a line that only
// introduces what follows ("Here is the list you wanted:") or signs off ("Let me know if…").
const framing = /^(?:here(?:['’]s| is| are)\b|hier (?:ist|sind)\b|let me know\b|lass (?:es )?mich wissen\b|sag (?:mir )?bescheid\b|feel free\b|i hope\b|ich hoffe\b|hope this\b|anything else\b)/iu;
const answerFrame = (line: string) => {
  const text = line.trim().replace(/^[-*•+▪◦‣–—]\s+/u, '').replace(/^["“]|["”],?$/gu, '');
  return /:\s*$/u.test(text) || framing.test(text);
};

class Collector {
  readonly facts: ImportFact[] = [];
  readonly unread: string[] = [];
  private readonly seen = new Set<string>();
  readonly language: ImportLanguage;
  constructor(language: ImportLanguage) { this.language = language; }

  add(result: Statement, group: ImportGroup, original: string) {
    if (result === skip || answerFrame(original)) return;
    const content = result === undefined ? undefined : importFact(result);
    if (!content || this.facts.length >= importItemsLimit) { this.miss(original); return; }
    const key = content.toLocaleLowerCase().replace(/[\s.!]+$/u, '');
    if (this.seen.has(key)) return;
    this.seen.add(key);
    this.facts.push({ content, group });
  }

  miss(original: string) {
    const line = original.trim();
    if (line) this.unread.push(line);
  }

  get size() { return this.facts.length + this.unread.length; }
}

// ---- Words and people ------------------------------------------------------------------------------------------

const germanMarkers = /[äöüß]|\b(?:ich|du|und|nicht|der|die|das|ein|eine|einen|mit|gern|gerne|kein\w*|auf|für|ist|bin|mein\w*|dein\w*)\b/giu;
const englishMarkers = /\b(?:i|you|and|not|the|is|am|are|with|my|your|a|to|of|at|for)\b/giu;
const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;

function answerLanguage(text: string, fallback: ImportLanguage): ImportLanguage {
  const de = count(text, germanMarkers);
  const en = count(text, englishMarkers);
  return de > en ? 'de' : en > de ? 'en' : fallback;
}

function lineLanguage(line: string, answer: ImportLanguage): ImportLanguage {
  const de = count(line, germanMarkers);
  const en = count(line, englishMarkers);
  return de > en ? 'de' : en > de ? 'en' : answer;
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const words = (text: string) => text.split(/\s+/u).filter(Boolean);

function finish(sentence: string) {
  const text = capitalize(sentence.trim().replace(/\s+/gu, ' ').replace(/\s+([.,!?;:])/gu, '$1'));
  return /[\p{L}\p{N})%]$/u.test(text) ? text + '.' : text;
}

const firstPerson = /^(?:i|i['’](?:m|ve|d|ll)|my|me|mine|myself|ich|mein(?:e[mnrs]?)?|mir|mich)\b/iu;

// "You are vegetarian." → "I am vegetarian.": the AI's second person is the owner's first person.
function fromYou(line: string) {
  return line
    .replace(/\byou aren['’]t\b/giu, 'I’m not')
    .replace(/\byou(['’])re\b/giu, 'I$1m')
    .replace(/\byou are\b/giu, 'I am')
    .replace(/\byou were\b/giu, 'I was')
    .replace(/\byou(['’])(ve|d|ll)\b/giu, 'I$1$2')
    .replace(/\byourself\b/giu, 'myself')
    .replace(/\byours\b/giu, 'mine')
    .replace(/\byour\b/giu, 'my')
    .replace(/\byou\b/giu, (_match, offset: number, whole: string) =>
      /(?:^|[,;:]|\b(?:and|but|or|that|because|when|where|if|so|while|who))\s*$/iu.test(whole.slice(0, offset)) ? 'I' : 'me');
}

const englishIrregular: Record<string, string> = { is: 'am', has: 'have', does: 'do', was: 'was', goes: 'go' };

function englishBase(word: string) {
  const verb = word.toLocaleLowerCase();
  if (englishIrregular[verb]) return englishIrregular[verb];
  if (verb.length < 3 || !/^[a-z-]+s$/u.test(verb) || /(?:ss|us|is|ous|ics|ness)$/u.test(verb)) return undefined;
  if (/[^aeiou]ies$/u.test(verb) && verb.length > 4) return verb.slice(0, -3) + 'y';
  if (/(?:sh|ch|x|z|ss|o)es$/u.test(verb)) return verb.slice(0, -2);
  return verb.slice(0, -1);
}

const ownEnglish = (rest: string) => rest
  .replace(/\b(?:themselves|himself|herself)\b/giu, 'myself')
  .replace(/\b(?:their|his)\b/giu, 'my')
  .replace(/\bher\b(?=\s+\p{L})/giu, 'my')
  .replace(/\b(?:them|him|her)\b/giu, 'me');

const adverbs = /^(?:often|usually|always|never|currently|sometimes|mostly|rarely|regularly|frequently|typically|generally|also|now|still|really|strongly|mainly|occasionally)$/iu;
const nounFollowers = /^(?:are|were|have|include|includes|is|was|and|or|of|&|:)$/iu;
const englishStates = /^(?:allergic|based|located|interested|married|single|divorced|retired|vegetarian|vegan|pescatarian|lactose|gluten|left-handed|right-handed|fluent|self-employed|\p{L}+(?:ed|ic|arian))$/iu;
// "Name is Sam", "Favourite colour is blue": the owner's own thing, missing its "My".
const ownedNouns = /^(?:(?:full |first |last |preferred )?name|favou?rite \p{L}+(?: \p{L}+)?|partner|wife|husband|son|daughter|dog|cat|pet|birthday|job|role|hometown|home town|native language|mother tongue)(?:['’]s name)? (?:is|are|was)\b/iu;
const prepositions = /^(?:to|in|at|on|by|with|about|of|from|for)$/iu;

// A list item with no subject, as ChatGPT writes its memories: "Prefers aisle seats" → "I prefer aisle seats".
function fromEnglishItem(line: string) {
  const [first = '', second = '', ...rest] = words(line);
  if (adverbs.test(first) && second) {
    const verb = englishBase(second);
    return verb ? `I ${first.toLocaleLowerCase()} ${verb} ${ownEnglish(rest.join(' '))}` : undefined;
  }
  const verb = englishBase(first);
  if (verb && (englishIrregular[first.toLocaleLowerCase()] || second && !nounFollowers.test(second))) {
    return `I ${verb} ${ownEnglish([second, ...rest].join(' '))}`;
  }
  if (englishStates.test(first) && (!second || prepositions.test(second))) return `I am ${line.charAt(0).toLocaleLowerCase()}${line.slice(1)}`;
  if (ownedNouns.test(line)) return `My ${line.charAt(0).toLocaleLowerCase()}${line.slice(1)}`;
  return undefined;
}

function fromEnglishThird(line: string) {
  const possessive = /^(?:the\s+)?user['’]s\s+(.*)$/iu.exec(line) ?? /^(?:his|her|their)\s+(.*)$/iu.exec(line);
  if (possessive) return 'My ' + ownEnglish(possessive[1]!);
  const subject = /^(?:(?:the\s+)?user|he|she|they)\s+(\S+)\s*(.*)$/iu.exec(line);
  if (!subject) return undefined;
  const [, verb = '', rest = ''] = subject;
  const base = /^(?:are|is)$/iu.test(verb) ? 'am' : /^were$/iu.test(verb) ? 'was' : englishBase(verb) ?? verb.toLocaleLowerCase();
  return `I ${base} ${ownEnglish(rest)}`;
}

const germanIrregular: Record<string, string> = {
  bist: 'bin', ist: 'bin', sind: 'bin', hast: 'habe', hat: 'habe', haben: 'habe', isst: 'esse', liest: 'lese', reist: 'reise',
  fährst: 'fahre', fährt: 'fahre', schläfst: 'schlafe', schläft: 'schlafe', läufst: 'laufe', läuft: 'laufe', trägst: 'trage',
  trägt: 'trage', sprichst: 'spreche', spricht: 'spreche', nimmst: 'nehme', nimmt: 'nehme', gibst: 'gebe', gibt: 'gebe',
  siehst: 'sehe', sieht: 'sehe', hilfst: 'helfe', hilft: 'helfe', triffst: 'treffe', trifft: 'treffe', vergisst: 'vergesse',
  wirst: 'werde', wird: 'werde', weißt: 'weiß', weiß: 'weiß', kannst: 'kann', kann: 'kann', willst: 'will', will: 'will',
  musst: 'muss', muss: 'muss', darfst: 'darf', darf: 'darf', sollst: 'soll', soll: 'soll', magst: 'mag', mag: 'mag',
  möchtest: 'möchte', möchte: 'möchte', tust: 'tue', tut: 'tue', heißt: 'heiße', hältst: 'halte', hält: 'halte', lässt: 'lasse',
  fängst: 'fange', fängt: 'fange', wäschst: 'wasche', wäscht: 'wasche', bäckst: 'backe', bäckt: 'backe', sitzt: 'sitze',
  tanzt: 'tanze', nutzt: 'nutze', putzt: 'putze', hasst: 'hasse', küsst: 'küsse',
};
// Capitalised words that end like a verb but are nouns: Arbeit, Student, Pianist, Sport, Kunst, Soldat.
const germanNouns = /(?:st|eit|ent|ant|ist|at|ort|tät)$/u;

// The ich form of a German verb from its du form ("arbeitest"), its er/sie form ("arbeitet") or the plural ("arbeiten").
function ichForm(word: string, from: 'du' | 'third' | 'plural') {
  const verb = word.toLocaleLowerCase();
  if (Object.hasOwn(germanIrregular, verb)) return germanIrregular[verb];
  if (from === 'plural') return /ern$/u.test(verb) ? verb.slice(0, -1) + 'e' : /en$/u.test(verb) && verb.length > 4 ? verb.slice(0, -2) + 'e' : undefined;
  if (from === 'du') {
    if (/est$/u.test(verb) && verb.length > 5) return verb.slice(0, -3) + 'e';
    if (/[ßzx]t$/u.test(verb)) return verb.slice(0, -1) + 'e';
    return /st$/u.test(verb) && verb.length > 3 ? verb.slice(0, -2) + 'e' : undefined;
  }
  if (germanNouns.test(verb) || !/^\p{Ll}+$/u.test(verb)) return undefined;
  if (/et$/u.test(verb) && verb.length > 4) return verb.slice(0, -2) + 'e';
  return /t$/u.test(verb) && verb.length > 3 ? verb.slice(0, -1) + 'e' : undefined;
}

const ownGerman = (rest: string) => rest
  .replace(/\bsich\b/gu, 'mich')
  .replace(/\b(?:sein|ihr)(e[mnrs]?)?\b/gu, 'mein$1');

// "Du arbeitest als Designerin." → "Ich arbeite als Designerin."; "du gern Tee trinkst" (after "dass") → "Ich trinke gern Tee".
function fromDu(line: string) {
  const main = /^du\s+(\S+)\s*(.*)$/iu.exec(line);
  let text = line;
  if (main) {
    const [, second = '', rest = ''] = main;
    const verb = ichForm(second, 'du');
    const final = /^(.*\S)\s+(\p{L}+)([.!]?)$/u.exec(rest);
    const late = !verb && final ? ichForm(final[2]!, 'du') : undefined;
    text = verb ? `Ich ${verb} ${rest}` : late && final ? `Ich ${late} ${second} ${final[1]}${final[3]}` : `Ich ${second} ${rest}`;
  }
  return capitalize(text
    .replace(/\b(dass|weil|wenn|ob|und|aber)\s+du\s+(\S+)/giu, (_m, word: string, verb: string) => `${word} ich ${ichForm(verb, 'du') ?? verb}`)
    .replace(/\bdich\b/giu, 'mich')
    .replace(/\bdir\b/giu, 'mir')
    .replace(/\bdein(e[mnrs]?)?\b/giu, 'mein$1'));
}

function fromGermanThird(line: string) {
  const possessive = /^(?:sein|ihr)(e[mnrs]?)?\s+(.*)$/iu.exec(line);
  if (possessive && !/^ihr\s+\p{Ll}+t\b/iu.test(line)) return `Mein${possessive[1] ?? ''} ${possessive[2]}`;
  const subject = /^(?:(?:der|die)\s+(?:nutzer(?:in)?|benutzer(?:in)?|anwender(?:in)?|person|user(?:in)?)|er|sie)\s+(\S+)\s*(.*)$/iu.exec(line);
  if (!subject) return undefined;
  const [, verb = '', rest = ''] = subject;
  const form = ichForm(verb, /en$/u.test(verb) && /^sie\b/iu.test(line) ? 'plural' : 'third') ?? verb;
  return `Ich ${form} ${ownGerman(rest)}`;
}

const germanStates: [RegExp, (word: string) => string][] = [
  [/^(?:vegetarisch|vegan|glutenfrei|laktosefrei|halal|koscher)$/iu, word => `Ich esse ${word.toLocaleLowerCase()}`],
  [/^(?:vegetarier|veganer)(?:in)?$/iu, word => `Ich bin ${word}`],
];

// A German list item with no subject: "Bevorzugt einen Gangplatz" → "Ich bevorzuge einen Gangplatz".
function fromGermanItem(line: string) {
  const [first = '', second = '', ...rest] = words(line);
  for (const [pattern, write] of germanStates) if (!second && pattern.test(first)) return write(first);
  if (/^allergisch\b/iu.test(first)) return `Ich bin ${line.charAt(0).toLocaleLowerCase()}${line.slice(1)}`;
  if (!second || /^(?:ist|sind|war|hat|wird|und|oder|von|:)$/iu.test(second)) return undefined;
  const verb = ichForm(first, 'third');
  return verb ? `Ich ${verb} ${ownGerman([second, ...rest].join(' '))}` : undefined;
}

// The fact in the owner's own voice, or nothing when the line doesn't say something about them.
function inFirstPerson(line: string, listed: boolean, answer: ImportLanguage) {
  if (firstPerson.test(line)) return line;
  if (/^(?:you|your|yours)\b/iu.test(line)) return fromYou(line);
  if (/^(?:du|dein(?:e[mnrs]?)?|dir|dich)\b/iu.test(line)) return fromDu(line);
  const de = lineLanguage(line, answer) === 'de';
  const third = de ? fromGermanThird(line) : fromEnglishThird(line);
  if (third) return third;
  if (!listed) return undefined;
  return de ? fromGermanItem(line) : fromEnglishItem(line);
}

// "You mentioned that you're vegetarian" and "Du hast erwähnt, dass du vegetarisch isst" report the fact; keep the fact.
const reporting = new RegExp([
  String.raw`^(?:i (?:know|remember|recall|understand|have noted|noted)|you(?:['’]ve| have)? (?:mentioned|said|told me|shared|noted|indicated|stated)|(?:from|based on) (?:our|previous|past|earlier) (?:conversations?|chats?)),?\s*(?:that\s+)?(?=you\b|your\b)`,
  String.raw`^(?:ich weiß|ich erinnere mich|du hast (?:mir )?(?:erzählt|gesagt|erwähnt|geschrieben|mitgeteilt)|(?:aus|basierend auf) (?:unseren|früheren) (?:gesprächen|chats)),?\s*(?:dass\s+)?(?=du\b|dein)`,
].join('|'), 'iu');

// ---- Labels ----------------------------------------------------------------------------------------------------

const labelTemplates: { pattern: RegExp; language?: ImportLanguage; write: (value: string, language: ImportLanguage) => string | undefined }[] = [
  { pattern: /^(?:name|full name|preferred name)$/u, write: (value, language) => language === 'de' ? `Ich heiße ${value}` : `My name is ${value}` },
  { pattern: /^(?:location|city|home|hometown|home city|home town|based in|lives in|residence|current location|where i live)$/u, language: 'en', write: value => `I live in ${value}` },
  { pattern: /^(?:wohnort|ort|stadt|heimatstadt|standort|wohnt in|zuhause)$/u, language: 'de', write: value => `Ich wohne in ${value}` },
  { pattern: /^(?:job|occupation|role|profession|job title|work|position|current role)$/u, write: (value, language) => language === 'de' ? `Ich arbeite als ${value}` : `I work as ${withArticle(value)}` },
  { pattern: /^(?:beruf|rolle|tätigkeit|arbeit)$/u, language: 'de', write: value => `Ich arbeite als ${value}` },
  { pattern: /^(?:employer|company|workplace)$/u, language: 'en', write: value => `I work at ${value}` },
  { pattern: /^(?:arbeitgeber|firma|unternehmen)$/u, language: 'de', write: value => `Ich arbeite bei ${value}` },
  { pattern: /^(?:pronouns)$/u, language: 'en', write: value => `My pronouns are ${value}` },
  { pattern: /^(?:pronomen)$/u, language: 'de', write: value => `Meine Pronomen sind ${value}` },
  { pattern: /^(?:age)$/u, language: 'en', write: value => /^\d{1,3}$/u.test(value) ? `I am ${value} years old` : undefined },
  { pattern: /^(?:alter)$/u, language: 'de', write: value => /^\d{1,3}$/u.test(value) ? `Ich bin ${value} Jahre alt` : undefined },
  { pattern: /^(?:allerg(?:y|ies))$/u, language: 'en', write: value => `I am allergic to ${lower(value)}` },
  { pattern: /^(?:allergien?)$/u, language: 'de', write: value => `Ich bin allergisch gegen ${value}` },
  { pattern: /^(?:diet|dietary preference|dietary restrictions?)$/u, language: 'en',
    write: value => /^(?:vegetarian|vegan|pescatarian|keto|halal|kosher|gluten-free|lactose-free|paleo)$/iu.test(value) ? `I am ${lower(value)}` : undefined },
  { pattern: /^(?:ernährung|ernährungsweise|diät)$/u, language: 'de',
    write: value => /isch$|^vegan$/iu.test(value) ? `Ich esse ${lower(value)}` : /^(?:vegetarier|veganer)(?:in)?$/iu.test(value) ? `Ich bin ${value}` : undefined },
  { pattern: /^(?:seat|seat preference|seating|preferred seat)$/u, language: 'en',
    write: value => /^(?:aisle|window|middle|exit row)$/iu.test(value) ? `I prefer ${lower(value)} seats` : undefined },
];

const lower = (value: string) => /^\p{Lu}\p{Ll}/u.test(value) ? value.charAt(0).toLocaleLowerCase() + value.slice(1) : value;

function withArticle(value: string) {
  const role = lower(value);
  if (/^(?:a|an|the)\s/iu.test(role) || /^\p{Lu}/u.test(role)) return role;
  return (/^[aeiou]/iu.test(role) ? 'an ' : 'a ') + role;
}

const labelKey = (label: string) => label.replace(/([a-z])([A-Z])/gu, '$1 $2').replace(/[_-]+/gu, ' ').trim().toLocaleLowerCase();
const remarkLabels = /^(?:note|notes|nb|ps|p\.s|hinweis|anmerkung|tip|tipp|source|quelle|disclaimer)$/u;

// "Location: Berlin" → "I live in Berlin."; a label bleib has no sentence for stays "Seat: Aisle".
function fromLabel(label: string, value: string, answer: ImportLanguage): Statement {
  const key = labelKey(label);
  if (remarkLabels.test(key)) return skip;
  if (!value) return skip;
  const sentence = inFirstPerson(value, true, answer);
  if (sentence) return finish(sentence);
  for (const template of labelTemplates) {
    if (!template.pattern.test(key)) continue;
    const written = template.write(value.replace(/[.\s]+$/u, ''), template.language ?? answer);
    if (written) return finish(written);
  }
  return `${capitalize(key)}: ${value}`;
}

const subjectStart = /^(?:i|i['’]m|my|you|your|ich|du|mein\w*|dein\w*|he|she|they|the user|er|sie|der nutzer|die nutzerin)\b/iu;

function splitLabel(line: string) {
  const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*[:：–—-]?\s*(.*)$/u.exec(line);
  if (bold) return { label: bold[1]!.replace(/[:：]\s*$/u, '').trim(), value: bold[2]!.trim() };
  const plain = /^([\p{L}][\p{L}\p{N} '’&/()-]{0,38}?)\s*[:：]\s+(\S.*)$/u.exec(line);
  if (!plain || words(plain[1]!).length > 4 || subjectStart.test(plain[1]!)) return undefined;
  return { label: plain[1]!.trim(), value: plain[2]!.trim() };
}

// ---- Lines -----------------------------------------------------------------------------------------------------

const tidy = (text: string) => text
  .replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/gu, '')
  // ChatGPT's saved memories carry their date first: "[2025-03-02]. User prefers aisle seats."
  .replace(/^\[?\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\]?[.:]?\s+(?=\S)/u, '')
  .replace(/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}\s]+|[\p{Extended_Pictographic}\p{Emoji_Modifier}\u{fe0f}\s]+$/gu, '')
  .replace(/\s*(?:【[^】]*】|\[\d{1,3}\])/gu, '')
  .trim();

const unmark = (text: string) => text
  .replace(/\*\*|__|`/gu, '')
  .replace(/(?<![\p{L}\p{N}*])\*(?=\S)([^*]+?)\*(?![\p{L}\p{N}*])/gu, '$1')
  .replace(/(?<![\p{L}\p{N}_])_(?=\S)([^_]+?)_(?![\p{L}\p{N}_])/gu, '$1')
  .replace(/^["“„'‘](.*)["”“'’]$/u, '$1')
  .trim();

function statement(text: string, listed: boolean, answer: ImportLanguage): Statement {
  const line = tidy(text);
  const labelled = splitLabel(line);
  if (labelled) return fromLabel(labelled.label, unmark(labelled.value), answer);
  const plain = unmark(line).replace(reporting, '');
  const sentence = inFirstPerson(plain, listed, answer);
  if (sentence) return finish(sentence);
  return listed && words(plain).length >= 2 ? finish(plain) : undefined;
}

const remarks = new RegExp('^(?:' + [
  String.raw`here(?:['’]s| is| are| you go)\b`, String.raw`(?:i['’]m )?sorry\b`, 'unfortunately', String.raw`sure\b`, 'certainly', 'of course', 'absolutely', String.raw`ok(?:ay)?\b`,
  'got it', String.raw`thanks?\b`, 'thank you', 'cheers', 'glad to', String.raw`you['’]re welcome`, String.raw`danke\b`, 'vielen dank', String.raw`gern geschehen`, String.raw`great\b`, 'happy to', String.raw`below\b`, String.raw`above\b`, 'these are', String.raw`this is (?:what|everything|all)`,
  String.raw`that(?:['’]s| is) (?:all|everything|it|what)`, String.raw`done\b`, 'based on', String.raw`from (?:our|what)`, 'let me know', 'feel free',
  String.raw`if you(?:['’]d| would)? (?:like|want)`, 'hope this', 'i hope', 'is there', 'would you like', 'do you want', 'want me to', 'shall i',
  'anything else', String.raw`please (?:let|tell)`, String.raw`you (?:can|may)\b`, String.raw`du (?:kannst|darfst)\b`, String.raw`i (?:don['’]t|do not|can['’]t|cannot) (?:have|see|recall|remember|access|store|know)`,
  String.raw`i (?:have|['’]ve) (?:the following|saved|stored|noted|got)`, String.raw`i (?:know|remember|recall) (?:the following|this|these|a few|some)`,
  String.raw`hier (?:ist|sind)\b`, String.raw`gerne?\b`, 'natürlich', String.raw`klar\b`, String.raw`sicher\b`, 'basierend auf', 'aus unseren', 'folgendes',
  String.raw`das (?:ist|wäre|war['’]?s)\b`, 'das weiß ich', 'lass mich wissen', String.raw`sag (?:mir )?bescheid`, 'sag mir', 'falls du', 'wenn du',
  'möchtest du', 'soll ich', 'ich hoffe', 'gibt es', String.raw`bitte\b`, 'hinweis', String.raw`ich (?:habe|hab) (?:keine|folgende|nur)`,
  String.raw`ich weiß (?:folgendes|nicht)`, 'leider', 'entschuldigung', String.raw`tut mir leid`, String.raw`ich kann (?:mich )?(?:nicht|keine)`, 'mehr weiß ich', String.raw`fertig\b`,
].join('|') + ')', 'iu');

const remark = (line: string) => /\?\s*$/u.test(line) || remarks.test(unmark(tidy(line)));

const listMarker = /^(?:[-*•+▪◦‣–—]|\d{1,3}[.)]|\(?[a-z]\))\s+(?:\[[ xX]\]\s+)?/u;
const quotedItem = /^["“](.+?)["”],?$/u;
const ignorable = /^(?:`{3,}.*|(?:[-*_=]\s*){2,}|[[\]{}(),;:"'`\s]+|"[^"]*"\s*:.*)$/u;
const tableRow = /^\|.*\|$/u;

function listItem(line: string) {
  const marker = listMarker.exec(line);
  if (marker) return { text: line.slice(marker[0].length).trim(), listed: true };
  const quoted = quotedItem.exec(line);
  return quoted ? { text: quoted[1]!.trim(), listed: true } : { text: line, listed: false };
}

const aboutWords = /\b(?:about(?: you| me)?|identity|profile|personal(?: details| info)?|background|basics|who you are|über (?:dich|mich)|profil|persönliches|zur person)\b/iu;
const preferenceWords = /\b(?:preferences?|style|instructions?|answers?|responses?|tone|format(?:ting)?|communication|vorlieben|stil|antworten?|anweisungen|kommunikation|ton)\b/iu;

function groupFor(heading: string, fallback: ImportGroup): ImportGroup {
  if (words(heading).length > 5) return fallback;
  return aboutWords.test(heading) ? 'about' : preferenceWords.test(heading) ? 'preferences' : 'memories';
}

const tags = /^(about|über mich|preferences?|vorlieben?|memor(?:y|ies)|erinnerung(?:en)?)\s*:\s*/iu;
function tagGroup(tag: string): ImportGroup {
  return /^(?:about|über)/iu.test(tag) ? 'about' : /^(?:pref|vorl)/iu.test(tag) ? 'preferences' : 'memories';
}

function heading(line: string) {
  const marked = /^#{1,6}\s+(.*)$/u.exec(line) ?? /^(?:[-*•+]\s+)?(?:\*\*|__)([^*_]+?)(?:\*\*|__)\s*:?\s*$/u.exec(line) ??
    /^(?:[-*•+]\s+)?([^:]{1,120}):$/u.exec(line);
  return marked ? unmark(marked[1]!) : undefined;
}

const clauses = (sentence: string) => sentence.replace(reporting, '').split(/,?\s+(?:and\s+)?that\s+(?=you\b|you['’]|your\b)|,?\s+(?:und\s+)?dass\s+(?=du\b|dein)/iu)
  .map((part, index, all) => index < all.length - 1 ? part.replace(/[,;]\s*$/u, '') : part).filter(part => part.trim());
const sentences = (line: string) => line.split(/(?<=[.!?])\s+(?=["“„]?[\p{Lu}])/u);

function readText(text: string, out: Collector) {
  let group: ImportGroup = 'memories';
  const lines = text.split(/\r?\n/u).map(line => line.trim());
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!;
    if (!line || ignorable.test(line)) continue;
    if (tableRow.test(line)) { index = readTable(lines, index, group, out) - 1; continue; }
    const title = heading(line);
    if (title !== undefined) { group = groupFor(title, group); continue; }
    const item = listItem(line);
    if (!item.listed && isPlainHeading(item.text, lines.slice(index + 1))) { group = groupFor(item.text, group); continue; }
    const tagged = tags.exec(item.text);
    const lineGroup = tagged ? tagGroup(tagged[1]!) : group;
    const body = tagged ? item.text.slice(tagged[0].length) : item.text;
    for (const sentence of item.listed || tagged ? [body] : sentences(body)) {
      if (!item.listed && !tagged && remark(sentence)) continue;
      // Prose lists several facts in one sentence; each "that you …" clause is its own fact.
      for (const part of item.listed || tagged ? [sentence] : clauses(sentence)) {
        out.add(statement(part, item.listed || Boolean(tagged), out.language), lineGroup, unmark(tidy(part)));
      }
    }
  }
}

// Gemini titles a list with a bare line: "Travel" over its bullets.
function isPlainHeading(text: string, after: string[]) {
  const next = after.find(Boolean);
  return words(text).length <= 4 && !/[.!?]$/u.test(text) && !firstPerson.test(text) && next !== undefined && listMarker.test(next);
}

// ---- Tables ----------------------------------------------------------------------------------------------------

const factHeader = /memor|fact|statement|preference|detail|text|content|info|note|description|erinnerung|angabe|inhalt|vorliebe|beschreibung|notiz/iu;
const valueHeader = /^(?:value|wert|details?|angabe|answer|antwort)$/iu;
const categoryHeader = /^(?:category|kategorie|type|typ|group|gruppe|topic|thema|area|bereich|kind|art|section)$/iu;
const cells = (row: string) => row.slice(1, -1).split('|').map(cell => cell.trim());
const separatorRow = (row: string[]) => row.every(cell => !cell || /^:?-{2,}:?$/u.test(cell));

function readTable(lines: string[], start: number, group: ImportGroup, out: Collector) {
  const rows: string[][] = [];
  let index = start;
  for (; index < lines.length && tableRow.test(lines[index]!); index++) rows.push(cells(lines[index]!));
  const header = rows.length > 1 && separatorRow(rows[1]!) ? rows[0] : undefined;
  const body = (header ? rows.slice(2) : rows).filter(row => !separatorRow(row));
  const named = header?.findIndex(cell => factHeader.test(cell) && !valueHeader.test(cell)) ?? -1;
  const valued = header?.findIndex(cell => valueHeader.test(cell)) ?? -1;
  const category = header?.findIndex(cell => categoryHeader.test(cell)) ?? -1;
  for (const row of body) {
    const column = named >= 0 ? named : valued >= 0 ? valued : row.length - 1;
    const cell = row[column] ?? '';
    const original = row.filter(Boolean).join(' · ');
    const rowGroup = category >= 0 && row[category] ? groupFor(row[category]!, group) : group;
    const label = named < 0 && column > 0 && (valued >= 0 || row.length === 2) ? row[0] : undefined;
    out.add(!cell ? undefined : label ? fromLabel(label, unmark(cell), out.language) : statement(cell, true, out.language), rowGroup, original);
  }
  return index;
}

// ---- JSON ------------------------------------------------------------------------------------------------------

const groupKeys: Record<string, ImportGroup> = { about: 'about', preferences: 'preferences', memories: 'memories' };
const groupKey = (key: string) => groupKeys[key.toLocaleLowerCase()];
// Pure bookkeeping keys carry no facts. Keys like notes or summary can hold facts, so they are read as plain statements, never skipped.
const metaKeys = /^(?:format|version|source|language|lang|status|id|date|created(?:_at)?|updated(?:_at)?|timestamp|confidence|count|total)$/iu;
const remarkKeys = /^(?:notes?|comments?|summary|message|remarks?|hinweise?|anmerkungen?)$/iu;
const textKeys = ['text', 'memory', 'fact', 'content', 'value', 'detail', 'details', 'statement', 'description', 'preference', 'info',
  'information', 'note', 'item', 'entry', 'erinnerung', 'inhalt', 'wert'];
const labelKeys = ['label', 'key', 'name', 'title', 'topic', 'attribute', 'field'];
const hintKeys = ['category', 'kind', 'type', 'group', 'section', 'kategorie'];

function field(data: Record<string, unknown>, keys: string[]) {
  const lowered = new Map(Object.keys(data).map(key => [key.toLocaleLowerCase(), key]));
  for (const key of keys) {
    const actual = lowered.get(key);
    if (actual !== undefined && typeof data[actual] === 'string') return { key, value: data[actual] as string };
  }
  return undefined;
}

// A remark about the export itself ("Nothing else stored.") is not a fact, but it is shown, never dropped.
const selfRemark = /\b(?:nothing else|that'?s (?:all|everything)|these are (?:all|the)|no (?:other|more) (?:memories|details)|i (?:don'?t|do not|can'?t|cannot) (?:have|store|remember|keep)|as an ai|stored memor|saved memor|nichts weiter|das ist alles|keine weiteren)\b/iu;

function readRemarks(value: unknown, group: ImportGroup, out: Collector, depth: number) {
  if (typeof value === 'string') {
    if (selfRemark.test(value)) out.miss(value);
    else out.add(statement(value, true, out.language), group, value);
    return;
  }
  if (Array.isArray(value)) { for (const item of value) readRemarks(item, group, out, depth + 1); return; }
  walk(value, group, out, depth);
}

function walk(value: unknown, group: ImportGroup | undefined, out: Collector, depth = 0) {
  if (depth > 8) return;
  if (typeof value === 'string') { out.add(statement(value, true, out.language), group ?? 'memories', value); return; }
  if (Array.isArray(value)) { for (const item of value) walk(item, group, out, depth + 1); return; }
  if (!value || typeof value !== 'object') return;
  const data = value as Record<string, unknown>;
  const hint = field(data, hintKeys)?.value;
  const known = group ?? (hint ? groupFor(hint, 'memories') : undefined);
  const text = field(data, textKeys);
  if (text && !Object.values(data).some(entry => entry && typeof entry === 'object')) {
    const label = /^(?:value|detail|details|info|wert)$/u.test(text.key) ? field(data, labelKeys)?.value : undefined;
    out.add(label ? fromLabel(label, unmark(text.value), out.language) : statement(text.value, true, out.language), known ?? 'memories', text.value);
    return;
  }
  for (const [key, entry] of Object.entries(data)) {
    if (metaKeys.test(key) || hintKeys.includes(key.toLocaleLowerCase())) continue;
    if (remarkKeys.test(key)) { readRemarks(entry, known ?? 'memories', out, depth + 1); continue; }
    const section = groupKey(key) ?? known;
    if (typeof entry === 'string' || typeof entry === 'number') {
      out.add(fromLabel(key, unmark(String(entry)), out.language), section ?? groupFor(key, 'memories'), `${key}: ${entry}`);
    } else if (entry && typeof entry === 'object') walk(entry, section ?? groupFor(labelKey(key), 'memories'), out, depth + 1);
  }
}

// A broken JSON block (a trailing comma, a cut-off answer) still holds its strings; read them in order.
function readLoose(block: string, out: Collector) {
  let group: ImportGroup | undefined;
  let key: string | undefined;
  for (const match of block.matchAll(/"((?:[^"\\\n]|\\.)*)"\s*(:)?/gu)) {
    let text = match[1]!;
    try { text = JSON.parse(`"${text}"`) as string; } catch { /* Keep the raw string. */ }
    if (match[2]) { key = text; group = groupKey(text) ?? group; continue; }
    if (key && (metaKeys.test(key) || hintKeys.includes(key.toLocaleLowerCase()))) continue;
    const labelled = key && !groupKey(key) && !remarkKeys.test(key) && !textKeys.includes(key.toLocaleLowerCase());
    out.add(labelled ? fromLabel(key!, unmark(text), out.language) : statement(text, true, out.language), group ?? 'memories', text);
  }
}

function jsonBlocks(text: string) {
  const fenced = [...text.matchAll(/^[ \t]*`{3,}[^\n`]*\r?\n([\s\S]*?)^[ \t]*`{3,}[ \t]*$/gmu)].map(match => match[1]!.trim())
    .filter(block => /^[[{]/u.test(block));
  if (fenced.length) return fenced;
  const start = text.search(/^[ \t]*[[{]\s*["{[\]}]/mu);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  return start >= 0 && end > start ? [text.slice(start, end + 1).trim()] : [];
}

function withoutJson(text: string) {
  const fence = /^[ \t]*`{3,}[^\n`]*\r?\n[\s\S]*?^[ \t]*`{3,}[ \t]*$/gmu;
  if (fence.test(text)) return text.replace(fence, '\n');
  const start = text.search(/^[ \t]*[[{]\s*["{[\]}]/mu);
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  return start >= 0 && end > start ? `${text.slice(0, start)}\n${text.slice(end + 1)}` : '';
}

function readJson(blocks: string[], out: Collector) {
  for (const block of blocks) {
    let parsed: unknown;
    try { parsed = JSON.parse(block); } catch { readLoose(block, out); continue; }
    walk(parsed, undefined, out);
  }
  return out.size > 0;
}

/**
 * Reads a pasted AI answer into facts in the owner's first person, grouped as the review shows them. `unread` lists every
 * line that says something but couldn't be used (a link, markup, too long, or no fact bleib can read), so the person can
 * see and add them; headings, preambles and closing remarks are not counted. Only an answer over the size limit throws.
 */
export function parseProviderReply(text: string, language: ImportLanguage = 'en', options: { jsonOnly?: boolean } = {}): ProviderReply {
  bounded(text);
  const out = new Collector(answerLanguage(text, language));
  // An answer bleib read from the AI's page is its bleib-import JSON object alone: nothing else is ever read as a fact.
  if (options.jsonOnly) {
    readJson([text.trim()], out);
    return { facts: out.facts, unread: out.unread };
  }
  const blocks = jsonBlocks(text);
  if (!blocks.length || !readJson(blocks, out)) readText(text, out);
  else {
    // Text around a JSON block (a list after the closing fence, a bullet before it) is read too, so nothing is lost.
    const rest = withoutJson(text);
    if (rest.trim()) readText(rest, out);
  }
  return { facts: out.facts, unread: out.unread };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid import object');
  return value as Record<string, unknown>;
}

/** A bleib export file: the header must be exact, and any item bleib can't keep is handed back as unread. */
export function parseImportFile(text: string, expected?: ReplySite) {
  bounded(text);
  const data = record(JSON.parse(text));
  const keys = ['format', 'version', 'source', 'language', ...importGroups];
  if (Object.keys(data).length !== keys.length || !keys.every(key => Object.hasOwn(data, key)) ||
      data.format !== 'bleib-import' || data.version !== 1 || data.language !== 'en' && data.language !== 'de' ||
      data.source !== 'chatgpt' && data.source !== 'claude' && data.source !== 'gemini' || expected && data.source !== expected) {
    throw new Error('Invalid bleib import header');
  }
  const items = importGroups.reduce((total, group) => {
    const list = data[group];
    if (!Array.isArray(list)) throw new Error('Invalid import group');
    return total + list.length;
  }, 0);
  if (items > importItemsLimit) throw new Error('Too many import items');
  const out = new Collector(data.language);
  for (const group of importGroups) walk(data[group], group, out);
  return { site: data.source as ReplySite, language: data.language as ImportLanguage, facts: out.facts, unread: out.unread };
}
