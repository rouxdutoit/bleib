import { assessBrowserCapture } from './browser-capture.js';
import { sensitiveKind, type Agent, type Entry, type Kind } from './domain.js';
import { everydayTemplateSlot, templateSlot } from './picker.js';
import type { Slot } from './slots.js';
import { everydayDevice, everydayRoutine } from './everyday-facts.js';
import { cleanFact, foods, relevance } from './local-memory.js';
import { classifyMemory, kindMatches } from './memory-kinds.js';
import { plainQuotes } from './plain-text.js';
import { everydayName, everydayTopic, pastQuestion, pastQuestionTopic, sensitiveTopic, workTopic } from './memory-topics.js';

export type MemoryCategory = Kind | 'food' | 'travel';

export function memoryCategory(entry: Pick<Entry, 'kind' | 'title' | 'slot' | 'category'>): MemoryCategory {
  // Private is the flag, never a category: a memory saved before that rule shows its real category.
  if (entry.kind === 'private') return memoryCategory({ ...entry, kind: memoryKind(entry.title) });
  // A trip someone plans or takes is Travel, not an activity or a plan (0.9.11 real-site run: the Japan trip).
  if ((entry.kind === 'activities' || entry.kind === 'schedule') && trips.test(entry.title)) return 'travel';
  if (entry.kind !== 'preferences') return entry.kind;
  if (entry.category) return entry.category;
  const slot = entry.slot !== 'unclassified' && entry.slot || templateSlot(entry.title);
  if (slot === 'seat' || slot?.startsWith('travel.')) return 'travel';
  if (slot === 'tea' || slot?.startsWith('food.') || relevance('food tea', entry.title, entry.kind) || foods.test(entry.title)) return 'food';
  return entry.kind;
}

const trips = /\b(?:trip|travel\p{L}*|holiday|vacation|journey|flight to|fly(?:ing)? to|Reise\p{L}*|reisen|Urlaub|Flug nach|fliege nach)\b/iu;
const workFacts = /\b(?:I work as|I am an? (?:\p{L}+ )?(?:designer|engineer|developer|editor|writer|nurse|teacher|lawyer|doctor)|ich arbeite als|years? (?:of experience|in|as)|designer|engineer|developer|programmer|manager|consultant|teacher|nurse|freelanc\p{L}*|ux|startup|Jahre (?:Erfahrung|als)|Entwickler\p{L}*|Designer\p{L}*|Ingenieur\p{L}*|Berater\p{L}*|Lehrer\p{L}*)\b/iu;
const everydayActivities = /\b(?:dog|cat|bike|hik\p{L}*|walk\p{L}*|yoga|cycl\p{L}*|run(?:ning)?|swim\p{L}*|climb\p{L}*|garden\p{L}*|piano|guitar|Hund|Katze|Fahrrad|Rad fahren|laufen|schwimmen|klettern|Garten|Klavier|Gitarre)\b/iu;

// A pet is part of everyday life, not an activity nor a person: "I have a dog called Juno." files under Preferences,
// the closest category bleib has.
const pet = /^(?:(?:i|we) (?:have|['’]ve got|own)|ich habe|wir haben) (?:an? |two |three |zwei |drei |einen |eine |ein )?(?:old |young |little |alten |jungen |kleinen )?(?:dogs?|cats?|pupp(?:y|ies)|kittens?|rabbits?|hamsters?|guinea pigs?|parrots?|budgies?|tortoises?|hund|hunde|hündin|katze|katzen|kater|welpen|kaninchen|hamster|meerschweinchen|papagei|wellensittich|schildkröte)(?: (?:called|named|namens) \p{L}{2,20}(?: (?:and|und) \p{L}{2,20})?)?[.!]?$/iu;

type Placed = { kind: Kind; sensitive: boolean };

// The kind bleib can name for a memory the person typed or kept, and whether its words are sensitive, or undefined when
// it can't tell. A past question ("I have asked about …") is filed by what it asked about.
function placedKind(text: string): Placed | undefined {
  const quoted = plainQuotes(text).trim();
  const content = pastQuestion(quoted) ? pastQuestionTopic(quoted) || quoted : quoted;
  const everydaySlot = everydayTemplateSlot(content);
  const plainFamily = everydaySlot?.startsWith('people.') === true;
  const sensitiveWords = sensitiveTopic(content, plainFamily);
  const by = (kind: Kind, everyday = false): Placed => ({ kind, sensitive: !everyday && (sensitiveKind(kind) || sensitiveWords !== undefined) });
  if (sensitiveWords === 'contact' || sensitiveWords === 'credentials') return by(sensitiveWords);
  if (everydaySlot && !sensitiveWords) {
    // The People category is reserved for protected details. Plain family facts keep their people slot.
    const family = everydaySlot.split('.')[0];
    if (family === 'location' || family === 'work' || family === 'activities' || family === 'schedule' || family === 'education') return by(family);
    return by('preferences');
  }
  // A stated condition or a named relative is health or People even when it is not one of the usual words ("I have hay
  // fever.", "My sister is called Mia.").
  const slot = templateSlot(content);
  if (slot?.startsWith('health.') || slot === 'food.allergy') return by('health');
  if (slot?.startsWith('people.')) return by('relationships');
  // "My name is Mika." is how to address someone, not a secret.
  if (everydayName(content)) return by('identity', true);
  const captured = assessBrowserCapture(content);
  // A home city, with whom someone lives there, is a place ("I live with my partner in Lisbon."); a street address isn't.
  if (captured.kind === 'location' && captured.slot === 'residence') return { kind: 'location', sensitive: false };
  // Health, money, IDs, an exact address, relationships, contact details and credentials stay Private whatever else the
  // line says: "I had knee surgery last year and avoid running downhill." is health, not Activities.
  if (sensitiveWords) return by(sensitiveWords);
  // Below here a sensitive kind needs sensitive words: "email templates" or "customers in their thirties" aren't Private.
  const plain = (kind: Kind) => !sensitiveKind(kind);
  if (slot?.startsWith('activities.')) return by('activities');
  if (pet.test(content)) return by('preferences');
  // A daily routine is an activity, not a plan: "I read the news every morning."
  if (everydayRoutine(content)) return by('activities');
  if (captured.automatic || captured.kind !== 'private' && captured.kind !== 'preferences' && plain(captured.kind)) return by(captured.kind);
  // Building a company and doing the work is Work, never Preferences.
  if (workTopic(content) || workFacts.test(content)) return by('work');
  const named = classifyMemory(content).kind;
  if (named !== 'private' && plain(named)) return by(named);
  // "I like hiking" names a liking and an activity: the activity is the more useful category.
  const specific = kindMatches(content).filter(kind => kind !== 'preferences');
  if (specific.length === 1 && !sensitiveKind(specific[0]!)) return by(specific[0]!);
  if (everydayActivities.test(content)) return by('activities');
  if (everydayDevice(content)) return by('preferences');
  const everyday = everydayTopic(content);
  if (everyday) return by(everyday);
  if (captured.kind === 'preferences') return by('preferences');
}

// The kind a memory belongs to: always a real category, so "Private" stays the flag and never a bin for anything
// bleib can't name. A sentence bleib can't place files under Preferences.
export function memoryKind(text: string): Kind {
  return placedKind(text)?.kind ?? 'preferences';
}

// Private only for what is sensitive by its kind or its words (health, money, IDs, an exact address, relationships,
// contact details, credentials). A sentence bleib can't place is an everyday preference, not Private (founder, LOOPFIX 6
// Real imports were 90% Private, so bleib asked before adding nearly everything).
export function memoryDefaults(text: string) {
  const placed = placedKind(text);
  const sensitive = placed ? placed.sensitive : sensitiveTopic(text) !== undefined;
  return { kind: placed?.kind ?? 'preferences', sensitive };
}

// Whether bleib can name a category for the sentence at all; a sentence it can't place is never offered as a fact.
export const placedMemory = (text: string) => placedKind(text) !== undefined;

// "I have asked about …": a past question an AI kept as chat history, offered in the reveal unticked.
export { pastQuestion } from './memory-topics.js';

// The kinds a slot family can hold. A slot the on-device model guessed must agree with the words: a health, money,
// people or contact slot only for a memory that is Private by its words, any other only for a matching kind, so "I have
// a dog called Juno." never lands in health.condition nor "I am training for a 10k run." in education.course (journey
// loop 4 P1-3). Authored templates are checked before the model and need no such guard.
const slotKinds: Readonly<Record<string, readonly Kind[]>> = {
  travel: ['preferences', 'activities'], food: ['preferences', 'health'], format: ['preferences'], work: ['work'],
  shopping: ['preferences'], activities: ['activities'], location: ['location', 'work'], schedule: ['schedule', 'work'],
  education: ['education'], health: ['health'], money: ['finances'], people: ['relationships'], contact: ['contact'],
};
const sensitiveSlot = (slot: Slot) => /^(?:health|money|people|contact)\./u.test(slot) || slot === 'food.allergy';

export function modelSlotFits(slot: Slot, text: string) {
  const named = placedKind(text)?.kind;
  if (sensitiveSlot(slot)) return named === undefined || sensitiveKind(named);
  return named === undefined || Boolean(slotKinds[slot.split('.')[0]!]?.includes(named));
}

// Whether the words themselves are about health, money, people, contact, identity or sign-in, which keeps a memory
// Private whatever category the person picks.
export const sensitiveMemory = (text: string) => memoryDefaults(text).sensitive;

export function privateMemory(entry: Pick<Entry, 'sensitive' | 'ownerOnly' | 'kind'>, kinds: ReadonlySet<Kind>) {
  return entry.sensitive || entry.ownerOnly === true || sensitiveKind(entry.kind) || kinds.has(entry.kind);
}

export type SharingChoice = 'always' | 'ask';
export type ChoiceHistory = { choice: SharingChoice; ids: string[] };

export function observeChoice(previous: ChoiceHistory | undefined, choice: SharingChoice, id: string): ChoiceHistory {
  const ids = previous?.choice === choice ? previous.ids : [];
  return { choice, ids: [...new Set([...ids, id])].slice(-3) };
}

export function learnedChoice(history?: ChoiceHistory) {
  return history && history.ids.length === 3 ? history.choice : undefined;
}

type ReviewMemory = { entry: Entry; body: string; reviewedAt?: number; activityAt: number; updatedAt?: number };
export type TidySuggestion = { type: 'duplicate' | 'conflict' | 'stale'; entries: ReviewMemory[]; safe: boolean };
const year = 365 * 24 * 60 * 60 * 1000;

function conflictValue(value: string, slot?: string) {
  if (slot === 'travel.seat' || slot === 'seat') {
    if (/\b(?:aisle|gangplatz)\b/u.test(value)) return 'aisle';
    if (/\b(?:window|fensterplatz)\b/u.test(value)) return 'window';
  }
  if (/^(?:i (?:am|eat)|ich (?:bin|esse))\b/u.test(value)) {
    if (/\b(?:vegetarian|vegan|vegetarisch|vegetarier\p{L}*)\b/u.test(value)) return 'vegetarian';
    if (/\b(?:fish|fisch)\b/u.test(value) && !/\b(?:not|never|no|nicht|kein\p{L}*)\b/u.test(value)) return 'fish';
  }
}

export function tidySuggestions(rows: ReviewMemory[], kinds: ReadonlySet<Kind>, now: number): TidySuggestion[] {
  const groups = new Map<string, ReviewMemory[]>();
  const conflicts = new Map<string, ReviewMemory[]>();
  const used = new Set<string>();
  for (const row of rows) {
    if (row.entry.workingRule) continue;
    const fact = cleanFact(row.body);
    if (!fact) continue;
    const identical = groups.get(fact) ?? [];
    identical.push(row);
    groups.set(fact, identical);
    const value = conflictValue(fact, row.entry.slot);
    if (!value) continue;
    const key = value === 'fish' || value === 'vegetarian' ? 'diet' : 'seat';
    const candidates = conflicts.get(key) ?? [];
    candidates.push(row);
    conflicts.set(key, candidates);
  }
  const suggestions: TidySuggestion[] = [];
  function offer(type: TidySuggestion['type'], entries: ReviewMemory[]) {
    if (entries.some(row => used.has(row.entry.id)) ||
      entries.every(row => (row.reviewedAt ?? -1) >= Math.max(...entries.map(other => other.activityAt)))) return;
    for (const row of entries) used.add(row.entry.id);
    const safe = type !== 'stale' && entries.every(({ entry }) =>
      !privateMemory(entry, kinds) && !entry.ownerOnly && !entry.alwaysAdd && !Object.keys(entry.sharing ?? {}).length &&
      entry.kind === entries[0]?.entry.kind);
    suggestions.push({ type, entries: [...entries].sort((a, b) => (b.updatedAt ?? b.activityAt) - (a.updatedAt ?? a.activityAt)), safe });
  }
  for (const entries of groups.values()) if (entries.length > 1) offer('duplicate', entries);
  for (const entries of conflicts.values()) {
    if (new Set(entries.map(({ entry, body }) => conflictValue(cleanFact(body), entry.slot))).size > 1) offer('conflict', entries);
  }
  for (const row of rows) if (!row.entry.workingRule && row.activityAt > 0 && now - row.activityAt >= year) offer('stale', [row]);
  return suggestions;
}


export function effectiveChoice(entry: Entry, agent: Agent) {
  return entry.sharing?.[agent.id] ?? agent.memoryDefaults?.[memoryCategory(entry)];
}
