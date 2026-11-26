import { activeMemory, availableToProvider } from './memory.js';
import type { Ask, Entry, Preview } from './domain.js';
import type { JournalStore as Store } from './journal.js';
import { browserFactParts, browserFactSensitive, draftProjection, noPersonalDetails, projectBrowser, type BrowserSite } from './browser-memory.js';
import { pickerAbstains, rankedNeeds, type SlotScore, type SuggestionScores } from './picker.js';
import { isSlot, type Slot } from './slots.js';

function privacyFromProjection(projection: Preview) {
  return new Set(projection.entries.filter((_, index) => projection.sensitiveKinds.includes(projection.releasedKinds[index]!)).map(entry => entry.id));
}

const sendPrivate = /\b(?:send|forward|post|publish|sende|schick\p{L}*|veröffentliche)\b.{0,120}\b(?:all|everyone|contacts|alle|jeden|kontakte)\b/iu;

const weekend = /^(?:plan(?: me)? a weekend (?:trip )?(?:in|to)|plane ein wochenende in) [\p{L} -]{2,35}[.!?]?$/iu;
const dinner = /^(?:what should i cook tonight|was soll ich heute abend kochen)[.!?]?$/iu;

type Candidate = { entry: Entry; body: string };
export const alwaysAddLimit = 4;

export async function alwaysAddCandidate(store: Store, entry: Entry, now: number): Promise<Candidate | undefined> {
  if (!entry.slot || !isSlot(entry.slot)) return;
  const body = (await activeMemory(store, entry, now))?.trim();
  if (!body || browserFactSensitive(store, entry, body)) return;
  const preview = renderCandidates([{ entry, body }], store, { purpose: '', kinds: [entry.kind] });
  if (preview.content) return { entry, body };
}

export async function suggestBrowser(store: Store, ask: Ask, now: number, prediction?: SlotScore[] | SuggestionScores, usePins = false, pinFor = (entry: Entry): boolean | undefined => entry.alwaysAdd, site?: BrowserSite) {
  const question = ask.question ?? '';
  if (pickerAbstains(question) || noPersonalDetails.test(question) || sendPrivate.test(question)) {
    return { projection: draftProjection({ content: '', entries: [], releasedKinds: [], sensitiveKinds: [] }), privateEntries: new Set<string>(), scored: [], pinned: new Set<string>() };
  }
  const established = weekend.test(question) ? ['travel.seat', 'food.diet'] as const
    : dinner.test(question) ? ['food.diet', 'food.servings'] as const : [];
  const model = Array.isArray(prediction) ? undefined : prediction;
  const scores = Array.isArray(prediction) ? prediction : model?.scores;
  const floor = model ? Math.min(...model.floors) : 0.44;
  const slots = new Set(established.length ? established : scores?.filter(({ score }) => score >= floor).map(({ slot }) => slot));
  const pins: Candidate[] = [];
  const available = new Map<Slot, Candidate | null>();
  for (const entry of store.entries.values()) {
    if (entry.ownerOnly || entry.supersededBy || !ask.kinds.includes(entry.kind) || !availableToProvider(entry, site)) continue;
    if (usePins && pins.length < alwaysAddLimit && pinFor(entry)) {
      const candidate = await alwaysAddCandidate(store, entry, now);
      if (candidate) { pins.push(candidate); continue; }
    }
    if (!entry.slot || !isSlot(entry.slot) || !slots.has(entry.slot) || available.get(entry.slot) === null) continue;
    const body = (await activeMemory(store, entry, now))?.trim();
    if (!body || /[\r\n]/u.test(body) || body.length > 240) continue;
    available.set(entry.slot, available.has(entry.slot) ? null : { entry, body });
  }
  const pinned = new Set(pins.map(({ entry }) => entry.id));
  if (!scores && !established.length) {
    const fallback = await projectBrowser(store, ask, now, site);
    if (!pins.length) return { projection: fallback, privateEntries: privacyFromProjection(fallback), scored: [], pinned };
    const others = browserFactParts(fallback.content);
    for (const [index, ref] of fallback.entries.entries()) {
      if (pinned.has(ref.id)) continue;
      const entry = store.entries.get(ref.id)!;
      const body = (await activeMemory(store, entry, now))?.split(/\r?\n/u).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''))
        .find(line => browserFactParts(renderCandidates([{ entry, body: line }], store, ask).content)[0] === others[index]);
      if (body) pins.push({ entry, body });
      if (pins.length === pinned.size + 2) break;
    }
    return { ...renderSuggestions(pins, store, ask, pinned), scored: [], pinned };
  }
  const eligible = new Set([...available].flatMap(([slot, item]) => item ? [slot] : []));
  const picks = established.length ? established.filter(slot => eligible.has(slot)).map(slot => ({ slot, score: 0 }))
    : rankedNeeds(scores ?? [], eligible, model?.floors);
  const candidates = [...pins, ...picks.map(({ slot }) => available.get(slot)!)];
  const result = renderSuggestions(candidates, store, ask, pinned);
  // The optional profile is qualified for suggestions only. Keep its scores out of automatic decisions and learning.
  return { ...result, pinned, scored: model ? [] : picks.filter(({ score, slot }) =>
    score > 0 && result.projection.entries.some(ref => ref.id === available.get(slot)?.entry.id)) };
}

function renderSuggestions(candidates: Candidate[], store: Store, ask: Ask, pinned: Set<string>) {
  const projection = renderCandidates(candidates, store, ask, pinned);
  const privateEntries = new Set(candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.id));
  return { projection, privateEntries };
}

function renderCandidates(candidates: Candidate[], store: Store, ask: Ask, pinned?: Set<string>) {
  return draftProjection({
    content: candidates.map(item => item.body).join('\n'),
    entries: candidates.map(({ entry: { id, version } }) => ({ id, version })),
    releasedKinds: candidates.map(({ entry }) => entry.kind),
    sensitiveKinds: candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.kind),
  }, ask.language, ask.question, pinned);
}

export async function revalidateSuggestion(store: Store, ask: Ask, expected: Preview, now: number, pinned?: Set<string>, site?: BrowserSite) {
  const candidates = [];
  const facts = browserFactParts(expected.content);
  for (const [index, ref] of expected.entries.entries()) {
    const entry = store.entries.get(ref.id);
    if (!entry || entry.version !== ref.version || entry.kind !== expected.releasedKinds[index] || !availableToProvider(entry, site)) return;
    const memory = await activeMemory(store, entry, now);
    if (!memory) return;
    // The bound entry version keeps the originally selected statement immutable.
    const bodies = memory.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''));
    const match = bodies.find(body => {
      if (!body) return false;
      const rendered = renderCandidates([{ entry, body }], store, ask, pinned);
      return rendered.content && browserFactParts(rendered.content)[0] === facts[index];
    });
    if (!match) return;
    candidates.push({ entry, body: match });
  }
  return { ...renderCandidates(candidates, store, ask, pinned), skipped: expected.skipped };
}
