import { activeMemory, availableToProvider } from './memory.js';
import type { Ask, Entry, Preview } from './domain.js';
import type { JournalStore as Store } from './journal.js';
import { browserFactParts, browserFactSensitive, draftProjection, noPersonalDetails, projectBrowser, type BrowserSite } from './browser-memory.js';
import { pickerAbstains, rankedNeeds, type SlotScore, type SuggestionScores } from './picker.js';
import { isSlot, type Slot } from './slots.js';
import { taskAbstains, taskNeeds, type TaskPick } from './task-rules.js';
import { workingRulesFor } from './working-rule-store.js';
import { workingRulesKind } from './working-rules.js';

function privacyFromProjection(projection: Preview) {
  return new Set(projection.entries.filter((_, index) => projection.sensitiveKinds.includes(projection.releasedKinds[index]!)).map(entry => entry.id));
}

const sendPrivate = /\b(?:send|forward|post|publish|sende|schick\p{L}*|veröffentliche)\b.{0,120}\b(?:all|everyone|contacts|alle|jeden|kontakte)\b/iu;
const responseTask = /\b(?:write|draft|design|format|answer|reply|respond|explain|summari[sz]e|schreib\p{L}*|antwort\p{L}*|formuliere|erklär\p{L}*|entwirf|gestalte)\b/iu;

async function chatRules(store: Store, now: number, ask: Ask, site?: BrowserSite) {
  if (!site || !ask.kinds.includes(workingRulesKind) || !responseTask.test(ask.question ?? '')) return [];
  return (await workingRulesFor(store, now, 'chat', [], 360)).picked.slice(0, 2).map(({ item, text }) => ({ entry: item, body: text }));
}

type Candidate = { entry: Entry; body: string };
export const alwaysAddLimit = 4;

export async function alwaysAddCandidate(store: Store, entry: Entry, now: number): Promise<Candidate | undefined> {
  if (!entry.slot || !isSlot(entry.slot)) return;
  const body = (await activeMemory(store, entry, now))?.trim();
  if (!body || browserFactSensitive(store, entry, body)) return;
  const preview = renderCandidates([{ entry, body }], store, { purpose: '', kinds: [entry.kind] });
  if (preview.content) return { entry, body };
}

export async function suggestBrowser(store: Store, ask: Ask, now: number, prediction?: SlotScore[] | SuggestionScores, usePins = false, pinFor = (entry: Entry): boolean | undefined => entry.alwaysAdd, site?: BrowserSite, rules = taskNeeds(ask.question ?? '', ask.language ?? 'en')) {
  const question = ask.question ?? '';
  if (pickerAbstains(question) || noPersonalDetails.test(question) || sendPrivate.test(question) || taskAbstains(question)) {
    return { projection: draftProjection({ content: '', entries: [], releasedKinds: [], sensitiveKinds: [] }), privateEntries: new Set<string>(), scored: [], pinned: new Set<string>(), tasks: new Map<string, TaskPick>() };
  }
  const model = Array.isArray(prediction) ? undefined : prediction;
  const scores = Array.isArray(prediction) ? prediction : model?.scores;
  const floor = model ? Math.min(...model.floors) : 0.44;
  const slots = new Set([...rules.map(({ slot }) => slot), ...(scores ?? []).filter(({ score }) => score >= floor).map(({ slot }) => slot)]);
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
  pins.push(...await chatRules(store, now, ask, site));
  if (!scores && !rules.length) {
    const tasks = new Map<string, TaskPick>();
    const fallback = await projectBrowser(store, ask, now, site);
    if (!pins.length) return { projection: fallback, privateEntries: privacyFromProjection(fallback), scored: [], pinned, tasks };
    const others = browserFactParts(fallback.content);
    for (const [index, ref] of fallback.entries.entries()) {
      if (pinned.has(ref.id)) continue;
      const entry = store.entries.get(ref.id)!;
      const body = (await activeMemory(store, entry, now))?.split(/\r?\n/u).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''))
        .find(line => browserFactParts(renderCandidates([{ entry, body: line }], store, ask).content)[0] === others[index]);
      if (body) pins.push({ entry, body });
      if (pins.length === pinned.size + 2) break;
    }
    return { ...renderSuggestions(pins, store, ask, pinned), scored: [], pinned, tasks };
  }
  const eligible = new Set([...available].flatMap(([slot, item]) => item ? [slot] : []));
  const modelPicks = rankedNeeds(scores ?? [], eligible, model?.floors);
  const matchedRules = rules.filter(({ slot }) => eligible.has(slot));
  const picks = new Set([...matchedRules, ...modelPicks].map(({ slot }) => slot));
  const candidates = [...pins, ...[...picks].map(slot => available.get(slot)!)];
  const tasks = new Map(matchedRules.map(rule => [available.get(rule.slot)!.entry.id, rule]));
  const result = renderSuggestions(candidates, store, ask, pinned, tasks);
  const released = new Set(result.projection.entries.map(ref => ref.id));
  for (const id of tasks.keys()) if (!released.has(id)) tasks.delete(id);
  return { ...result, pinned, tasks, scored: model ? [] : modelPicks.filter(({ slot }) => released.has(available.get(slot)!.entry.id)) };
}

function renderSuggestions(candidates: Candidate[], store: Store, ask: Ask, pinned: Set<string>, tasks?: ReadonlyMap<string, TaskPick>) {
  const projection = renderCandidates(candidates, store, ask, pinned, tasks);
  const privateEntries = new Set(candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.id));
  return { projection, privateEntries };
}

function renderCandidates(candidates: Candidate[], store: Store, ask: Ask, pinned?: Set<string>, tasks?: ReadonlyMap<string, TaskPick>) {
  return draftProjection({
    content: candidates.map(item => item.body).join('\n'),
    entries: candidates.map(({ entry: { id, version } }) => ({ id, version })),
    releasedKinds: candidates.map(({ entry }) => entry.kind),
    sensitiveKinds: candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.kind),
  }, ask.language, ask.question, pinned, tasks);
}

export async function revalidateSuggestion(store: Store, ask: Ask, expected: Preview, now: number, pinned?: Set<string>, site?: BrowserSite, tasks?: ReadonlyMap<string, TaskPick>) {
  const candidates = [];
  const facts = browserFactParts(expected.content);
  for (const [index, ref] of expected.entries.entries()) {
    const entry = store.entries.get(ref.id);
    if (!entry || entry.version !== ref.version || entry.kind !== expected.releasedKinds[index] || !availableToProvider(entry, site)) return;
    if (entry.kind === workingRulesKind && !(await chatRules(store, now, ask, site)).some(rule => rule.entry.id === ref.id)) return;
    const memory = await activeMemory(store, entry, now);
    if (!memory) return;
    // The bound entry version keeps the originally selected statement immutable.
    const bodies = memory.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''));
    const match = bodies.find(body => {
      if (!body) return false;
      const rendered = renderCandidates([{ entry, body }], store, ask, pinned, tasks);
      return rendered.content && browserFactParts(rendered.content)[0] === facts[index];
    });
    if (!match) return;
    candidates.push({ entry, body: match });
  }
  return { ...renderCandidates(candidates, store, ask, pinned, tasks), skipped: expected.skipped };
}
