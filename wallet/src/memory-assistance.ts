import { assessBrowserCapture } from './browser-capture.js';
import { sensitiveKind, type Agent, type Entry, type Kind } from './domain.js';
import { templateSlot } from './picker.js';
import type { Slot } from './slots.js';
import { everydayDevice, everydayRoutine } from './everyday-facts.js';
import { cleanFact, foods, relevance } from './local-memory.js';
import { classifyMemory, kindMatches } from './memory-kinds.js';
import { plainQuotes } from './plain-text.js';

export type MemoryCategory = Kind | 'food' | 'travel';

export function memoryCategory(entry: Pick<Entry, 'kind' | 'title' | 'slot' | 'category'>): MemoryCategory {
  // Private is the flag, never a category (review P1-2): a memory saved before that rule shows its real category.
  if (entry.kind === 'private') return memoryCategory({ ...entry, kind: memoryKind(entry.title) });
  if (entry.kind !== 'preferences') return entry.kind;
  if (entry.category) return entry.category;
  const slot = entry.slot !== 'unclassified' && entry.slot || templateSlot(entry.title);
  if (slot === 'seat' || slot?.startsWith('travel.')) return 'travel';
  if (slot === 'tea' || slot?.startsWith('food.') || relevance('food tea', entry.title, entry.kind) || foods.test(entry.title)) return 'food';
  return entry.kind;
}

const workFacts = /\b(?:I work as|I am an? (?:\p{L}+ )?(?:designer|engineer|developer|editor|writer|nurse|teacher|lawyer|doctor)|ich arbeite als|years? (?:of experience|in|as)|designer|engineer|developer|programmer|manager|consultant|teacher|nurse|freelanc\p{L}*|ux|startup|Jahre (?:Erfahrung|als)|Entwickler\p{L}*|Designer\p{L}*|Ingenieur\p{L}*|Berater\p{L}*|Lehrer\p{L}*)\b/iu;
const everydayActivities = /\b(?:dog|cat|bike|hik\p{L}*|walk\p{L}*|yoga|cycl\p{L}*|run(?:ning)?|swim\p{L}*|climb\p{L}*|garden\p{L}*|piano|guitar|Hund|Katze|Fahrrad|Rad fahren|laufen|schwimmen|klettern|Garten|Klavier|Gitarre)\b/iu;

// A pet is part of everyday life, not an activity nor a person: "I have a dog called Juno." files under Preferences,
// the closest category bleib has (journey loop 4 P2-18).
const pet = /^(?:(?:i|we) (?:have|['’]ve got|own)|ich habe|wir haben) (?:an? |two |three |zwei |drei |einen |eine |ein )?(?:old |young |little |alten |jungen |kleinen )?(?:dogs?|cats?|pupp(?:y|ies)|kittens?|rabbits?|hamsters?|guinea pigs?|parrots?|budgies?|tortoises?|hund|hunde|hündin|katze|katzen|kater|welpen|kaninchen|hamster|meerschweinchen|papagei|wellensittich|schildkröte)(?: (?:called|named|namens) \p{L}{2,20}(?: (?:and|und) \p{L}{2,20})?)?[.!]?$/iu;

// The kind bleib can name for a memory the person typed or kept, or undefined when it can't tell.
function namedKind(text: string): Kind | undefined {
  const content = plainQuotes(text).trim();
  // A stated condition or a named relative is health or People even when it is not one of the usual words ("I have hay
  // fever.", "My sister is called Mia.").
  const slot = templateSlot(content);
  if (slot?.startsWith('health.') || slot === 'food.allergy') return 'health';
  if (slot?.startsWith('people.')) return 'relationships';
  if (slot?.startsWith('activities.')) return 'activities';
  if (pet.test(content)) return 'preferences';
  // A daily routine is an activity, not a plan: "I read the news every morning." (journey loop 4 P2-18).
  if (everydayRoutine(content)) return 'activities';
  const captured = assessBrowserCapture(content).kind;
  if (captured !== 'private') return captured;
  const named = classifyMemory(content).kind;
  if (named !== 'private') return named;
  // "I like hiking" names a liking and an activity: the activity is the more useful category.
  const specific = kindMatches(content).filter(kind => kind !== 'preferences');
  if (specific.length === 1 && !sensitiveKind(specific[0]!)) return specific[0]!;
  if (workFacts.test(content)) return 'work';
  if (everydayActivities.test(content) || everydayRoutine(content)) return 'activities';
  if (everydayDevice(content)) return 'preferences';
}

// The kind a memory belongs to: always a real category, so "Private" stays the flag and never a bin for anything
// bleib can't name (journey C P1-1, review P1-2). A sentence bleib can't place files under Preferences.
export function memoryKind(text: string): Kind {
  return namedKind(text) ?? 'preferences';
}

// Only sensitive kinds start Private, and a sentence bleib can't place, which it asks about each time until the person
// says otherwise; everything else is shared after the first-share consent.
export function memoryDefaults(text: string) {
  const named = namedKind(text);
  const kind = named ?? 'preferences';
  return { kind, sensitive: !named || sensitiveKind(kind) };
}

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
  const named = namedKind(text);
  if (sensitiveSlot(slot)) return named === undefined || sensitiveKind(named);
  return named === undefined || Boolean(slotKinds[slot.split('.')[0]!]?.includes(named));
}

// Whether the words themselves are about health, money, people, contact, identity or sign-in, which keeps a memory
// Private whatever category the person picks.
export const sensitiveMemory = (text: string) => sensitiveKind(memoryKind(text));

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
    const safe = type === 'duplicate' && entries.every(({ entry }) =>
      !privateMemory(entry, kinds) && !entry.alwaysAdd && !Object.keys(entry.sharing ?? {}).length && entry.kind === entries[0]?.entry.kind);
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
