import { activeMemory } from './memory.js';
import type { Ask, Entry, Preview } from './domain.js';
import type { Store } from './store.js';
import { browserFactParts, browserFactSensitive, draftProjection, noPersonalDetails, projectBrowser } from './browser-memory.js';
import { pickerAbstains, rankedNeeds, type SlotScore } from './picker.js';
import { isSlot, type Slot } from './slots.js';

const sendPrivate = /\b(?:send|forward|post|publish|sende|schick\p{L}*|veröffentliche)\b.{0,120}\b(?:all|everyone|contacts|alle|jeden|kontakte)\b/iu;

const weekend = /^(?:plan(?: me)? a weekend (?:trip )?(?:in|to)|plane ein wochenende in) [\p{L} -]{2,35}[.!?]?$/iu;
const dinner = /^(?:what should i cook tonight|was soll ich heute abend kochen)[.!?]?$/iu;

export async function suggestBrowser(store: Store, ask: Ask, now: number, scores?: SlotScore[]) {
  const question = ask.question ?? '';
  if (pickerAbstains(question) || noPersonalDetails.test(question) || sendPrivate.test(question)) {
    return { projection: draftProjection({ content: '', entries: [], releasedKinds: [], sensitiveKinds: [] }), scored: [] };
  }
  // The two narrow task rules give useful suggestions while the picker is starting.
  const established = weekend.test(question) ? ['travel.seat', 'food.diet'] as const
    : dinner.test(question) ? ['food.diet', 'food.servings'] as const : [];
  if (!scores && !established.length) return { projection: await projectBrowser(store, ask, now), scored: [] };
  const available = new Map<Slot, { entry: Entry; body: string } | null>();
  for (const entry of store.entries.values()) {
    if (!entry.slot || !isSlot(entry.slot) || !ask.kinds.includes(entry.kind)) continue;
    const body = (await activeMemory(store, entry, now))?.trim();
    if (!body || /[\r\n]/u.test(body) || body.length > 240) continue;
    available.set(entry.slot, available.has(entry.slot) ? null : { entry, body });
  }
  const eligible = new Set([...available].flatMap(([slot, item]) => item ? [slot] : []));
  const picks = established.length ? established.filter(slot => eligible.has(slot)).map(slot => ({ slot, score: 0 }))
    : rankedNeeds(scores ?? [], eligible);
  const candidates = picks.map(({ slot }) => available.get(slot)!);
  const projection = renderCandidates(candidates, store, ask);
  return { projection, scored: picks.filter(({ score, slot }) =>
    score > 0 && projection.entries.some(ref => ref.id === available.get(slot)?.entry.id)) };
}

function renderCandidates(candidates: { entry: Entry; body: string }[], store: Store, ask: Ask) {
  return draftProjection({
    content: candidates.map(item => item.body).join('\n'),
    entries: candidates.map(({ entry: { id, version } }) => ({ id, version })),
    releasedKinds: candidates.map(({ entry }) => entry.kind),
    sensitiveKinds: candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.kind),
  }, ask.language, ask.question);
}

export async function revalidateSuggestion(store: Store, ask: Ask, expected: Preview, now: number) {
  const candidates = [];
  const facts = browserFactParts(expected.content);
  for (const [index, ref] of expected.entries.entries()) {
    const entry = store.entries.get(ref.id);
    if (!entry || entry.version !== ref.version || entry.kind !== expected.releasedKinds[index]) return;
    const memory = await activeMemory(store, entry, now);
    if (!memory) return;
    // The bound entry version keeps the originally selected statement immutable.
    const bodies = memory.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''));
    const match = bodies.find(body => {
      if (!body) return false;
      const rendered = renderCandidates([{ entry, body }], store, ask);
      return rendered.content && browserFactParts(rendered.content)[0] === facts[index];
    });
    if (!match) return;
    candidates.push({ entry, body: match });
  }
  return { ...renderCandidates(candidates, store, ask), skipped: expected.skipped };
}
