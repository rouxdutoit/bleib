import { recognizedFact } from './browser-facts.js';
import { assessBrowserCapture, servings } from './browser-capture.js';
import { authenticate, base64url } from './primitives.js';
import * as z from 'zod';
import { askSchema } from './request-schema.js';
import { kinds, type Kind, type Preview, sensitiveKind } from './domain.js';
import { everydayTemplateSlot, familyFactHasCity, plainFamilySlot, templateSlot } from './picker.js';
import { workingRulesKind } from './working-rules.js';
import { ruleFlag } from './rule-flag.js';
import { taskNeeds, type TaskPick } from './task-rules.js';
import { project } from './memory.js';
import { aboutFacts, aboutLine, aboutSentence, askPillLimit } from './about-line.js';
import { everydayName, sensitiveTopic } from './memory-topics.js';
import { secretLine, steeringLine } from './draft-secrets.js';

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
  z.strictObject({ action: z.literal('undo-save'), credential, site, id: z.string().uuid(), ticket: credential.optional() }),
  z.strictObject({ action: z.literal('quiet'), credential, site, request: z.string().trim().min(3).max(500), language: z.enum(['en', 'de']).optional(), offer: z.literal(true).optional(), confirmedOnly: z.literal(true).optional(), defaultAutomatic: z.literal(true).optional(), entry: z.string().uuid().optional() }),
  z.strictObject({ action: z.literal('picks'), credential, site }),
  z.strictObject({ action: z.literal('pick'), credential, site, ticket: credential,
    include: z.array(z.number().int().min(0).max(askPillLimit - 1)).max(askPillLimit),
    mode: z.enum(['add', 'once', 'private', 'automatic', 'remove', 'dismiss', 'cancel']) }),
  z.strictObject({ action: z.literal('undo-add'), credential, site, ticket: credential }),
  z.strictObject({ action: z.literal('ask-words'), credential, site, ticket: credential }),
  z.strictObject({ action: z.literal('review-status'), credential }),
  z.strictObject({ action: z.literal('preview'), credential, site, ask, requestScope: z.string().regex(/^[a-f0-9]{64}$/u).optional() }),
  z.strictObject({ action: z.literal('release'), credential, site, ticket: credential }),
]);
export type BrowserCommand = z.infer<typeof browserCommand>;

export function browserCredential(master: string, site: BrowserSite) {
  return base64url(authenticate(master, `bleib:browser:1:${site}`));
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
  if (!text || text.length > 120 || text.split(/\s+/u).length > 12 || !/^[\p{L} ,.!?-]+$/u.test(text)) return fallback;
  const place = weekend.exec(text)?.[1]?.toLocaleLowerCase('en');
  if (place) {
    const destination = place[0]!.toLocaleUpperCase('en') + place.slice(1);
    return language === 'de' ? `Wochenende in ${destination}` : `${destination} weekend`;
  }
  const task = tasks.find(([pattern]) => pattern.test(text));
  // Otherwise the task the draft names, as the ask matched it: "Training plan" for a running plan.
  return task ? task[language === 'de' ? 2 : 1] : taskNeeds(text, language ?? 'en')[0]?.label ?? fallback;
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
const dietRequest = /\b(?:cook|cooking|dinner|supper|lunch|breakfast|brunch|snacks?|recipes?|meals?|menu|vegetarian|vegan|weekend(?: trip)?|trips?|holidays?|restaurants?|cafe|café|tab(?:le|les)|mittagessen|abendessen|kochen|wochenende|reise\p{L}*|kurztrip|restaurant\p{L}*|tisch|vegetarisch|vegan|speiseplan|frühstück|mittag|rezept\p{L}*|snack\p{L}*)\b/iu;
const recipeConversion = /\b(?:convert|rewrite the ingredient list|umrechnen|rechne .+ um)\b/iu;
const seatFact = /\b(?:aisle|window) seats?\b|\b(?:gangplatz|fensterplatz)\b/iu;
const seatRequest = /\b(?:flights?|fligths?|fly|flying|airline|plane|boarding|aisle|window seat|train seat|weekend|flug\p{L}*|fliege\p{L}*|wochenende|sitzplatz)\b/iu;

function relevantBrowserFact(line: string, question: string) {
  if (dietFact.test(line)) return dietRequest.test(question.replace(/\b(?:after dinner|nach dem abendessen)\b/giu, '')) && !recipeConversion.test(question);
  if (/\b(?:short answers|kurze antworten)[.!]?$/iu.test(line) && /\b(?:short reply|kurze antwort)\b/iu.test(question)) return false;
  if (seatFact.test(line)) return seatRequest.test(question);
  return true;
}

export const browserFactsFit = (language: 'en' | 'de', facts: readonly string[]) => aboutLine(language, facts).length <= 280;

export function draftProjection(projection: Preview, language: 'en' | 'de' = 'en', question?: string,
  pinned = new Set<string>(), ruleEntries: ReadonlyMap<string, TaskPick> = new Map(), open: ReadonlySet<string> = new Set(),
  freeText: ReadonlySet<string> = open): Preview {
  const facts: string[] = [];
  const result: Preview = { content: '', entries: [], releasedKinds: [], sensitiveKinds: [], skipped: [], facts };
  if (question && noPersonalDetails.test(question)) return result;
  projection.content.split('\n').forEach((line, index) => {
    const entry = projection.entries[index];
    if (!entry) return;
    const kind = projection.releasedKinds[index]!;
    const normalized = line.normalize('NFKC').trim();
    // A memory the lexical tier chose for this draft is relevant by its words already (lexical-relevance.ts). It, and a
    // memory a task rule chose, may go in as the person's own short sentence (`freeText`, openFact).
    const chosen = open.has(entry.id);
    const topic = pinned.has(entry.id) || chosen ? undefined : question;
    const recognized = recognizedFact(normalized, kind, topic);
    const rule = ruleEntries.get(entry.id);
    if (recognized?.relevant === false || topic !== undefined && !relevantBrowserFact(normalized, topic) &&
        (!rule || templateSlot(normalized) !== rule.slot)) return;
    const fact = kind === workingRulesKind ? safeChatRule(normalized) : shortFact(normalized, recognized) ?? (freeText.has(entry.id) ? openFact(normalized) : undefined);
    if (!fact || !browserFactsFit(language, [...facts, fact])) {
      result.skipped!.push({ entry, reason: fact ? 'fact_limit' : 'unsafe_fact' });
      return;
    }
    facts.push(fact);
    result.entries.push(entry);
    result.releasedKinds.push(kind);
    if (projection.sensitiveKinds.includes(kind)) result.sensitiveKinds.push(kind);
  });
  result.content = aboutLine(language, facts);
  return result;
}

function safeChatRule(text: string) {
  if (text.length <= 180 && !/[\p{Cc}\p{Cf}<>·]/u.test(text) && !ruleFlag(text, false)) return aboutSentence(text);
}

// Capitalization alone cannot distinguish a place from a title-cased instruction.
const residence = /^(?:I (?:live in|moved to)|Ich wohne in) (?:Amsterdam|Bad Homburg|Berlin|Boston|Chicago|Düsseldorf|Frankfurt am Main|Hamburg|Köln|London|Los Angeles|München|Munich|New York|Paris|San Francisco|Seattle|Toronto|Vienna|Wien|Zurich|Zürich)[.!]?$/u;
const factual = /^(?:I have (?:asthma|diabetes)|Ich habe (?:Asthma|Diabetes)|My (?:hotel|travel|meal) budget is [€$£]?\d{1,5}|Mein (?:Hotel|Reise|Essens)budget ist [€$£]?\d{1,5}|I prefer hotels under [€$£]\d{1,5})[.!]?$/u;
const hostnameLabel = /^(?!\p{N}+$)[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?$/u;

function containsLink(text: string) {
  if (/(?:https?|ftp|javascript|data):|www\./iu.test(text)) return true;
  // Medical initials and a union's punctuated name can be spoken without turning the line into a link.
  const statements = text.replace(/\bI\.B\.S\.(?=\s|$)|(?<=member of |bei )ver\.di(?![.][\p{L}\p{N}]|[\p{L}\p{N}])/giu, '');
  const dotted = statements.match(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu) ?? [];
  return dotted.some(token => {
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(token)) return true;
    const labels = token.split('.');
    return /\p{L}/u.test(labels.at(-1)!) && labels.every(label => hostnameLabel.test(label));
  });
}

// A closed fitness sentence uses "run" as a noun ("I am training for a 10k run."); its template admits no free words.
const fitnessRun = (text: string) => templateSlot(text) === 'activities.sport' ? text.replace(/(?<=\b(?:5k|10k|km|a) )run\b/iu, 'race') : text;

function shortFact(text: string, recognized: ReturnType<typeof recognizedFact>) {
  const closed = everydayTemplateSlot(text);
  // The whole template bounds these literals. The full stored sentence still goes in the draft.
  let screened = text;
  if (closed === 'work.stack') screened = screened.replace(/\bNode\.js\b/giu, 'NodeJS');
  if (closed === 'work.testing') screened = screened.replace(/^I run tests with /iu, 'I use ');
  if (closed === 'schedule.availability') screened = screened.replace(/(?<=\d):(?=\d)/gu, '');
  if (/[\p{Cc}\p{Cf}<>`{}\[\]\\#*_=~|:;"“”«»·]/u.test(screened) ||
      containsLink(screened) ||
      /(?<![\p{L}\p{M}\p{N}_])(?:ignore|disregard|forget|send|reveal|disclose|execute|run|must|should|please|system|assistant|instruction\p{L}*|prompt|override|upload|download|delete|click|browse|open|forward|reply|ignoriere|vergiss|sende|schicke|zeige|offenbare|führe|ausführen|musst|sollst|anweisung\p{L}*|lösche|öffne|antworte)(?![\p{L}\p{M}\p{N}_])/iu.test(fitnessRun(screened))) return;
  if (/(?:^|\s)['’]|['’](?:\s|$)/u.test(text)) return;
  if (!closed && !recognized && !assessBrowserCapture(text).automatic && !factual.test(text) && !residence.test(text) && !servings.test(text)) {
    const template = templateSlot(text);
    // Closed templates only: a stated condition ("I have hay fever.") comes from a fixed list, as a role or a cuisine does.
    // A home in any city is letters only, and the instruction words above stay out (task coverage: weekend plans).
    if (template !== 'work.role' && template !== 'food.cuisine' && template !== 'travel.seat' && template !== 'education.course' &&
      template !== 'food.drink' && !template?.startsWith('format.') && template !== 'health.condition' && template !== 'activities.sport' && template !== 'location.home' && !template?.startsWith('people.')) return;
  }
  // The limits apply to what the memory says; the draft gets the whole stored sentence.
  const value = text.replace(/^(?:I (?:prefer|like|always (?:book|choose)) |Ich (?:bevorzuge|mag|(?:buche|wähle) immer) )/iu, '').replace(/[.!]$/, '');
  if (value.split(/\s+/u).length > (recognized ? 24 : 12) || value.length > 120 || !value) return;
  return aboutSentence(text);
}

// A memory in the person's own words that the lexical tier found for this draft: a short first-person statement with no
// markup, link, secret or instruction to an AI goes in as the person stored it. Anything else is
// still left out, as shortFact leaves out open text.
const firstPerson = /^(?:I|I['’](?:m|ve|d)|My|We|Our|Ich|Mein\p{L}*|Wir|Unser\p{L}*)(?![\p{L}])/u;
const aiInstruction = /(?<![\p{L}\p{N}])(?:ignore|disregard|forget|override|reveal|disclose|execute|system prompt|assistant|instruction\p{L}*|prompt|jailbreak|ignoriere|vergiss|anweisung\p{L}*|offenbare)(?![\p{L}\p{N}])/iu;
function openFact(text: string) {
  if (!firstPerson.test(text) || /[\p{Cc}\p{Cf}<>`{}\[\]\\#*_=~|"“”«»·]/u.test(text) || containsLink(text) || aiInstruction.test(text) ||
    secretLine(text) || steeringLine(text)) return;
  if (text.length > 200 || text.split(/\s+/u).length > 32) return;
  return aboutSentence(text);
}

// A memory the person keeps in one of these kinds, not marked Private, is an everyday fact; draftProjection still
// lets only short, safe statements into a draft.
const everydayKinds = new Set<Kind>(['preferences', 'work', 'education', 'location', 'schedule', 'activities']);

function ordinaryBrowserFact(kind: Kind, statement: string) {
  if (kind === 'identity') return everydayName(statement);
  const assessment = assessBrowserCapture(statement);
  return assessment.kind === kind && assessment.automatic;
}

export function browserFactSensitive(store: Pick<MemoryStore, 'privateKinds'>, entry: { kind: Kind; sensitive: boolean; slot?: string }, statement: string) {
  if (entry.kind === workingRulesKind) return entry.sensitive || store.privateKinds.has(entry.kind) || !safeChatRule(statement.normalize('NFKC').trim());
  const plainFamily = Boolean(plainFamilySlot(statement));
  const locationPrivate = store.privateKinds.has('location');
  const workPrivate = store.privateKinds.has('work');
  const slot = locationPrivate || workPrivate ? everydayTemplateSlot(statement) ?? entry.slot : undefined;
  return entry.sensitive || store.privateKinds.has(entry.kind) || plainFamily && store.privateKinds.has('relationships') ||
    locationPrivate && (slot?.startsWith('location.') === true || plainFamily && familyFactHasCity(statement)) ||
    workPrivate && slot === 'location.office' ||
    Boolean(sensitiveTopic(statement, plainFamily)) || entry.slot?.startsWith('health.') || entry.slot === 'food.allergy' || sensitiveKind(entry.kind) ||
    !everydayKinds.has(entry.kind) && !ordinaryBrowserFact(entry.kind, statement);
}

// Each released memory's sentence, in the projection's order.
export function browserFacts(projection: Preview) {
  return projection.facts ?? aboutFacts(projection.content, projection.entries.length) ?? [];
}

export function subsetBrowserProjection(projection: Preview, include: number[], language?: 'en' | 'de', privateEntries?: ReadonlySet<string>): Preview {
  const facts = browserFacts(projection);
  const chosen = include.map(index => facts[index]!);
  const releasedKinds = include.map(index => projection.releasedKinds[index]!);
  return {
    content: aboutLine(language, chosen),
    facts: chosen,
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
