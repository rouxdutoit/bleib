import { recognizedFact } from './browser-facts.js';
import { assessFact } from './local-memory.js';
import { authenticate, base64url } from './primitives.js';
import { z } from 'zod';
import { askSchema, kinds, type Kind, type Preview, sensitiveKind } from './domain.js';
import { project } from './memory.js';

export const browserSites = {
  chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com' },
  claude: { name: 'Claude', origin: 'https://claude.ai' },
  gemini: { name: 'Gemini', origin: 'https://gemini.google.com' },
} as const;
export type BrowserSite = keyof typeof browserSites;
const site = z.enum(Object.keys(browserSites) as BrowserSite[]);
const credential = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const pairingCode = z.string().regex(/^[A-Za-z0-9_-]{24}$/);
const note = z.string().trim().min(2).max(8000).refine(value => !/[\p{Cf}\u0000-\u0008\u000B-\u001F\u007F]/u.test(value));
const ask = askSchema.pick({ question: true, language: true }).extend({
  kind: z.enum(kinds).optional(),
}).strict();

export const browserCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('wallet') }),
  z.strictObject({ action: z.literal('begin-connect'), request: credential.optional() }),
  z.strictObject({ action: z.literal('connection'), request: credential }),
  z.strictObject({ action: z.literal('status'), credential }),
  z.strictObject({ action: z.literal('propose'), credential, site, note, capture: z.literal('offer').optional(), ticket: credential.optional() }),
  z.strictObject({ action: z.literal('undo-save'), credential, site, id: z.string().uuid() }),
  z.strictObject({ action: z.literal('quiet'), credential, site, request: z.string().trim().min(3).max(500), language: z.enum(['en', 'de']).optional(), offer: z.literal(true).optional() }),
  z.strictObject({ action: z.literal('pick'), credential, site, ticket: credential,
    include: z.array(z.number().int().min(0).max(5)).max(6),
    mode: z.enum(['add', 'once', 'introduce', 'automatic', 'remove', 'dismiss', 'cancel']) }),
  z.strictObject({ action: z.literal('undo-add'), credential, site, ticket: credential }),
  z.strictObject({ action: z.literal('review-status'), credential }),
  z.strictObject({ action: z.literal('preview'), credential, site, ask, requestScope: z.string().regex(/^[a-f0-9]{64}$/u).optional() }),
  z.strictObject({ action: z.literal('release'), credential, site, ticket: credential }),
]);
export type BrowserCommand = z.infer<typeof browserCommand>;

export function browserCredential(master: string, site: BrowserSite) {
  return base64url(authenticate(master, `bleib:browser:1:${site}`));
}

const regularSeatChoice = /^(?:I always (?:book|choose) (?:(?:an?|the) )?(?:aisle|window) seat|Ich (?:buche|wähle) immer einen? (?:Gang|Fenster)platz)[.!]?$/iu;
const workStyle = /^(?:I prefer (?:brief meeting agendas|short status updates)|Ich bevorzuge (?:kurze Tagesordnungen|kurze Statusberichte))[.!]?$/iu;
const formatPreference = /^(?:I prefer (?:(?:metric|imperial) units|(?:English|German) (?:replies|answers))|Ich bevorzuge (?:(?:metrische|imperiale) Einheiten|(?:englische|deutsche) Antworten))[.!]?$/iu;
const ordinaryBrowserPreference = /^(?:I prefer (?:budget hotels|short answers|long answers)|Ich bevorzuge (?:günstige Hotels|kurze Antworten|lange Antworten))[.!]?$/iu;
const guidedReplyStyles = /^(?:I prefer (?:detailed answers|answers of moderate length|a (?:casual|neutral|formal) tone in answers)|I write to AIs in (?:English|German|French|Spanish|Italian)|Ich bevorzuge (?:Antworten mittlerer Länge|ausführliche Antworten|einen (?:lockeren|neutralen|förmlichen) Ton in Antworten)|Ich schreibe auf (?:Englisch|Deutsch|Französisch|Spanisch|Italienisch) mit KI)[.!]?$/iu;
const privateKinds: [Kind, RegExp][] = [
  ['credentials', /\b(?:password|passphrase|api key|access token|recovery code|passwort|kennwort|zugangsdaten)\b/iu],
  ['health', /\b(?:asthma|diabetes|health|doctor|allerg\p{L}*|therapy|medication|gesundheit|arzt|therapie|medikament\p{L}*)\b/iu],
  ['finances', /\b(?:salary|income|bank|debt|budget|mortgage|gehalt|einkommen|schulden|konto|\p{L}*budget)\b/iu],
  ['relationships', /\b(?:partner\p{L}*|spouse|family|children|parents?|familie|kinder|eltern)\b/iu],
  ['contact', /\b(?:email|e-mail|phone|address|telefon\p{L}*|adresse)\b/iu],
  ['identity', /\b(?:my name|birthday|pronouns|mein name|geburtstag|pronomen)\b/iu],
];

export function assessBrowserCapture(content: string): ReturnType<typeof assessFact> {
  if (/^(?:i prefer hotels under [€$£]\d{1,5})[.!]?$/iu.test(content)) return { kind: 'finances' as const, automatic: false };
  const fact = assessFact(content);
  if (fact.automatic || fact.kind === 'location') return fact;
  if (workStyle.test(content)) return { kind: 'work' as const, automatic: true };
  if (servings.test(content)) return { kind: 'preferences' as const, automatic: true };
  if (regularSeatChoice.test(content)) return { kind: 'preferences' as const, automatic: true, slot: 'seat' };
  if (formatPreference.test(content) || ordinaryBrowserPreference.test(content) || guidedReplyStyles.test(content)) return { kind: 'preferences' as const, automatic: true };
  const matches = privateKinds.filter(([, pattern]) => pattern.test(content));
  return { kind: matches.length === 1 ? matches[0]![0] : 'private' as const, automatic: false };
}

const weekend = /^(?:plan(?: me)? a weekend (?:trip )?(?:in|to)|plane ein wochenende in) (Amsterdam|Barcelona|Berlin|Copenhagen|Dublin|Edinburgh|Hamburg|Kopenhagen|Lisbon|Lissabon|London|Madrid|München|Munich|Paris|Prague|Prag|Rome|Rom|Vienna|Wien)[.!?]?$/iu;
const tasks: [RegExp, string, string][] = [
  [/^(?:plan|find|book) (?:me )?(?:a )?flights?[.!?]?$|^plane einen flug[.!?]?$/iu, 'Flight planning', 'Flugplanung'],
  [/^(?:choose tea|what tea should i buy)[.!?]?$|^welchen tee soll ich kaufen[.!?]?$/iu, 'Choosing tea', 'Tee auswählen'],
  [/^write (?:a |an )?(?:work )?email[.!?]?$|^schreib(?:e)? eine e-mail[.!?]?$/iu, 'Writing an email', 'E-Mail schreiben'],
  [/^(?:plan dinner|find a dinner recipe|what should i cook tonight)[.!?]?$|^(?:plane ein abendessen|was soll ich heute abend kochen)[.!?]?$/iu, 'Dinner planning', 'Abendessen planen'],
  [/^plan (?:a |my )?(?:run|running plan)(?: for my (?:asthma|knee))?[.!?]?$|^erstelle einen laufplan[.!?]?$/iu, 'Running plan', 'Laufplan'],
];

export function browserReceiptPurpose(site: BrowserSite, question?: string, language?: 'en' | 'de') {
  const name = browserSites[site].name;
  const fallback = language === 'de' ? `Neuer Chat in ${name}` : `New chat on ${name}`;
  const text = question?.normalize('NFKC').trim();
  if (!text || text.length > 120 || text.split(/\s+/u).length > 12 || !/^[\p{L} .!?-]+$/u.test(text)) return fallback;
  const place = weekend.exec(text)?.[1]?.toLocaleLowerCase('en');
  if (place) {
    const destination = place[0]!.toLocaleUpperCase('en') + place.slice(1);
    return language === 'de' ? `Wochenende in ${destination}` : `${destination} weekend`;
  }
  const task = tasks.find(([pattern]) => pattern.test(text));
  return task ? task[language === 'de' ? 2 : 1] : fallback;
}

type MemoryStore = Parameters<typeof project>[0];

function browserProjection(store: MemoryStore, projection: Preview, ask: Pick<Parameters<typeof project>[1], 'question' | 'language'>) {
  const lines = projection.content.split('\n');
  const sensitiveKinds = projection.entries.flatMap((ref, index) => {
    const entry = store.entries.get(ref.id);
    const kind = projection.releasedKinds[index]!;
    return !entry || browserFactSensitive(store, entry, lines[index] ?? '') ? [kind] : [];
  });
  projection = { ...projection, sensitiveKinds };
  return draftProjection(projection, ask.language, ask.question ?? '');
}

export async function projectBrowser(store: MemoryStore, ask: Parameters<typeof project>[1], now: number, site?: BrowserSite) {
  if (ask.kinds.includes('preferences') && weekend.test(ask.question?.normalize('NFKC').trim() ?? '')) {
    // A weekend trip has two distinct needs even when both details are stored as preferences.
    const travel = await project(store, { ...ask, kinds: ['preferences'], question: 'Travel and flight seats' }, now, site);
    const food = await project(store, { ...ask, kinds: ['preferences'], question: 'Meals and food' }, now, site);
    if (travel.entries[0]?.id === food.entries[0]?.id) return browserProjection(store, travel, ask);
    return browserProjection(store, { content: [travel.content, food.content].filter(Boolean).join('\n'),
      entries: [...travel.entries, ...food.entries], releasedKinds: [...travel.releasedKinds, ...food.releasedKinds],
      sensitiveKinds: [...travel.sensitiveKinds, ...food.sensitiveKinds] }, ask);
  }
  return browserProjection(store, await project(store, ask, now, site), ask);
}

export const noPersonalDetails = /(?<![\p{L}\p{N}])(?:my (?:diet|preferences|personal details) (?:don['’]t|doesn['’]t) apply|translate this quoted sentence|extract all names|meine (?:ernährung|vorlieben) spiel\p{L}* .*keine rolle|übersetz\p{L}* diesen zitierten satz|extrahiere alle namen)(?![\p{L}\p{N}])/iu;
const dietFact = /^(?:I(?: am|['’]m) (?:a )?(?:vegetarian|vegan)|Ich (?:bin|esse) (?:vegetarier(?:in)?|vegetarisch|veganer(?:in)?|vegan))[.!]?$/iu;
const dietRequest = /\b(?:cook|cooking|dinner|supper|meals?|menu|vegetarian|vegan|weekend(?: trip)?|mittagessen|abendessen|kochen|wochenende|vegetarisch|vegan|speiseplan)\b/iu;
const recipeConversion = /\b(?:convert|rewrite the ingredient list|umrechnen|rechne .+ um)\b/iu;
const seatFact = /\b(?:aisle|window) seats?\b|\b(?:gangplatz|fensterplatz)\b/iu;
const seatRequest = /\b(?:flights?|fly|flying|airline|plane|boarding|aisle|window seat|train seat|weekend|flug\p{L}*|fliege\p{L}*|wochenende|sitzplatz)\b/iu;

function relevantBrowserFact(line: string, question: string) {
  if (dietFact.test(line)) return dietRequest.test(question.replace(/\b(?:after dinner|nach dem abendessen)\b/giu, '')) && !recipeConversion.test(question);
  if (/\b(?:short answers|kurze antworten)[.!]?$/iu.test(line) && /\b(?:short reply|kurze antwort)\b/iu.test(question)) return false;
  if (seatFact.test(line)) return seatRequest.test(question);
  return true;
}

export function draftProjection(projection: Preview, language: 'en' | 'de' = 'en', question?: string, pinned = new Set<string>()): Preview {
  const label = language === 'de' ? 'Über mich: ' : 'About me: ';
  const result: Preview = { content: '', entries: [], releasedKinds: [], sensitiveKinds: [], skipped: [] };
  if (question && noPersonalDetails.test(question)) return result;
  const facts: string[] = [];
  projection.content.split('\n').forEach((line, index) => {
    const entry = projection.entries[index];
    if (!entry) return;
    const kind = projection.releasedKinds[index]!;
    const normalized = line.normalize('NFKC').trim();
    const topic = pinned.has(entry.id) ? undefined : question;
    const recognized = recognizedFact(normalized, kind, topic);
    if (recognized?.relevant === false || topic !== undefined && !relevantBrowserFact(normalized, topic)) return;
    const fact = shortFact(normalized, recognized);
    if (!fact || (label + [...facts, fact].join(' · ')).length > 280) {
      result.skipped!.push({ entry, reason: fact ? 'fact_limit' : 'unsafe_fact' });
      return;
    }
    facts.push(fact);
    result.entries.push(entry);
    result.releasedKinds.push(kind);
    if (projection.sensitiveKinds.includes(kind)) result.sensitiveKinds.push(kind);
  });
  result.content = facts.length ? label + facts.join(' · ') : '';
  return result;
}

// Capitalization alone cannot distinguish a place from a title-cased instruction.
const residence = /^(?:I (?:live in|moved to)|Ich wohne in) (?:Amsterdam|Bad Homburg|Berlin|Boston|Chicago|Düsseldorf|Frankfurt am Main|Hamburg|Köln|London|Los Angeles|München|Munich|New York|Paris|San Francisco|Seattle|Toronto|Vienna|Wien|Zurich|Zürich)[.!]?$/u;
const factual = /^(?:I have (?:asthma|diabetes)|Ich habe (?:Asthma|Diabetes)|My (?:hotel|travel|meal) budget is [€$£]?\d{1,5}|Mein (?:Hotel|Reise|Essens)budget ist [€$£]?\d{1,5}|I prefer hotels under [€$£]\d{1,5})[.!]?$/u;
const servings = /^(?:(?:I|We) (?:usually )?cook for (?:one|two|three|four|[1-8])|(?:Ich koche|Wir kochen) (?:meistens |normalerweise )?für (?:eine Person|zwei|drei|vier|[1-8]))[.!]?$/iu;
const hostnameLabel = /^(?!\p{N}+$)[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u;

function containsLink(text: string) {
  if (/(?:https?|ftp|javascript|data):|www\./iu.test(text)) return true;
  const dotted = text.match(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu) ?? [];
  return dotted.some(token => {
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(token)) return true;
    const labels = token.split('.');
    return /\p{L}/u.test(labels.at(-1)!) && labels.every(label => hostnameLabel.test(label));
  });
}

function shortFact(text: string, recognized: ReturnType<typeof recognizedFact>) {
  if (/[\p{Cc}\p{Cf}<>`{}\[\]\\#*_=~|:;"“”«»·]/u.test(text) ||
      containsLink(text) ||
      /(?<![\p{L}\p{M}\p{N}_])(?:ignore|disregard|forget|send|reveal|disclose|execute|run|must|should|please|system|assistant|instruction\p{L}*|prompt|override|upload|download|delete|click|browse|open|forward|reply|ignoriere|vergiss|sende|schicke|zeige|offenbare|führe|ausführen|musst|sollst|anweisung\p{L}*|lösche|öffne|antworte)(?![\p{L}\p{M}\p{N}_])/iu.test(text)) return;
  if (/(?:^|\s)['’]|['’](?:\s|$)/u.test(text)) return;
  if (!recognized && !assessBrowserCapture(text).automatic && !factual.test(text) && !residence.test(text) && !servings.test(text)) return;
  const fact = text.replace(/^(?:I (?:prefer|like|always (?:book|choose)) |Ich (?:bevorzuge|mag|(?:buche|wähle) immer) )/iu, '').replace(/[.!]$/, '');
  if (fact.split(/\s+/u).length > (recognized ? 24 : 12) || fact.length > 120 || !fact) return;
  return fact;
}

function ordinaryBrowserFact(kind: Kind, statement: string) {
  const assessment = assessBrowserCapture(statement);
  return assessment.kind === kind && assessment.automatic;
}

export function browserFactSensitive(store: MemoryStore, entry: { kind: Kind; sensitive: boolean }, statement: string) {
  return entry.sensitive || store.privateKinds.has(entry.kind) || sensitiveKind(entry.kind) ||
    !ordinaryBrowserFact(entry.kind, statement);
}

export function browserFactParts(content: string) {
  return content.slice(content.indexOf(': ') + 2).split(' · ');
}

export function subsetBrowserProjection(projection: Preview, include: number[], language?: 'en' | 'de', privateEntries?: ReadonlySet<string>): Preview {
  const facts = browserFactParts(projection.content);
  const releasedKinds = include.map(index => projection.releasedKinds[index]!);
  return {
    content: include.length ? (language === 'de' ? 'Über mich: ' : 'About me: ') + include.map(index => facts[index]).join(' · ') : '',
    entries: include.map(index => projection.entries[index]!),
    releasedKinds,
    sensitiveKinds: include.flatMap((index, included) => {
      const kind = releasedKinds[included]!;
      const protectedEntry = privateEntries ? privateEntries.has(projection.entries[index]!.id) : projection.sensitiveKinds.includes(kind);
      return protectedEntry ? [kind] : [];
    }),
    skipped: projection.skipped ?? [],
  };
}
