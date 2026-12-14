import { asksEveryTime, automaticSafe } from './browser-automatic.js';
import { activeMemory, activeMemoryNote, availableToProvider, keptFromAIs } from './memory.js';
import type { Ask, Entry, Kind, Preview } from './domain.js';
import { memoryCategory, type MemoryCategory } from './memory-assistance.js';
import type { JournalStore as Store } from './journal.js';
import { importMetadata } from './import-metadata.js';
import { aboutDetail, aboutLine } from './about-line.js';
import { browserFacts, browserFactsFit, browserFactSensitive, draftProjection, noPersonalDetails, projectBrowser, type BrowserSite } from './browser-memory.js';
import { pickerAbstains, rankedNeeds, type SlotScore, type SuggestionScores } from './picker.js';
import { isSlot, type Slot } from './slots.js';
import { editOnlyRequest, taskAbstains, taskNeeds, type TaskPick } from './task-rules.js';
import { workingRulesFor } from './working-rule-store.js';
import { asksAboutHome, lexicalAbstains, lexicalFloor, lexicalRelevance } from './lexical-relevance.js';
import { pickWorkingRules, ruleFitsTask, workingRulesKind } from './working-rules.js';

function privacyFromProjection(projection: Preview) {
  return new Set(projection.entries.filter((_, index) => projection.sensitiveKinds.includes(projection.releasedKinds[index]!)).map(entry => entry.id));
}

const sendPrivate = /\b(?:send|forward|post|publish|sende|schick\p{L}*|veröffentliche)\b.{0,120}\b(?:all|everyone|contacts|alle|jeden|kontakte)\b/iu;
const responseTask = /\b(?:write|draft|design|format|answer|reply|respond|explain|summari[sz]e|schreib\p{L}*|antwort\p{L}*|formuliere|erklär\p{L}*|entwirf|gestalte)\b/iu;

// At most two rules that fit the task, in 360 bytes (a code rule never rides on a cover letter, journey loop 4 P2-15).
async function chatRules(store: Store, now: number, ask: Ask, site?: BrowserSite) {
  const question = ask.question ?? '';
  if (!site || !ask.kinds.includes(workingRulesKind) || !responseTask.test(question)) return [];
  const fitting = (await workingRulesFor(store, now, 'chat', [], Number.MAX_SAFE_INTEGER)).picked.filter(({ text }) => ruleFitsTask(text, question));
  const { picked } = pickWorkingRules(fitting, 'chat', [], 360);
  return picked.slice(0, 2).map(({ item, text }) => ({ entry: item, body: text }));
}

const flight = /\b(?:flights?|fligths?|fly|flying|planes|(?:a|the|by|on) plane|plane (?:travel|tickets?|seats?)|airline|fl[uü]g\p{L}*|flieg\p{L}*)\b/iu;
const flightOnly = /(?: on (?:flights|planes)| when i fly)[.!]?$/iu;

// Explicit constraints take precedence over a category match. A specified output unit
// needs no preference, and a meal for somebody else doesn't need the owner's diet.
function irrelevantSlots(question: string) {
  const skip = new Set<string>();
  if (/\b(?:in|to|into) (?:degrees? |grad )?(?:celsius|fahrenheit|km|mi|miles?|kilomet(?:er|re)s?|grams?|gramm|pounds?|kg|lbs?|meilen|metric|imperial)\b/iu.test(question)) {
    skip.add('format.units');
  }
  if (/\b(?:for (?:my|our) (?:neighbou?rs?|friends?|co-?workers?|colleagues?|guests?|clients?)|für (?:meine|unsere)\p{L}* (?:nachbar|freund|kolleg|gast|gäste|kund)\p{L}*)\b/iu.test(question) &&
      !/\b(?:and me|and (?:myself|us)|including me|und (?:mich|uns)|auch für mich)\b/iu.test(question)) {
    skip.add('food.diet');
  }
  return skip;
}

type Candidate = { entry: Entry; body: string; hints?: string[] };
export const alwaysAddLimit = 4;
// The ask shows at most three details: what the task needs most, never a list to read.
const askOfferLimit = 3;

export async function alwaysAddCandidate(store: Store, entry: Entry, now: number, safeOnly = false): Promise<Candidate | undefined> {
  if (!entry.slot || !isSlot(entry.slot)) return;
  const body = (await activeMemory(store, entry, now))?.trim();
  if (!body || asksEveryTime(entry.kind, entry.slot, body) || browserFactSensitive(store, entry, body) || safeOnly && !automaticSafe(entry, body)) return;
  const preview = renderCandidates([{ entry, body }], store, { purpose: '', kinds: [entry.kind] });
  if (preview.content) return { entry, body };
}

// How a pinned memory joins a draft: `true` in every new chat (Always add to new chats), `'task'` only when the draft's
// task needs its category (Always Add for one AI account, promise audit P61), so the receipt can name that task.
export type PinScope = boolean | 'task' | undefined;

export async function suggestBrowser(store: Store, ask: Ask, now: number, prediction?: SlotScore[] | SuggestionScores, usePins = false, pinFor = (entry: Entry): PinScope => entry.alwaysAdd, site?: BrowserSite, rules = taskNeeds(ask.question ?? '', ask.language ?? 'en'), lexicalTier = true) {
  const question = ask.question ?? '';
  if (pickerAbstains(question) || noPersonalDetails.test(question) || sendPrivate.test(question) || taskAbstains(question)) {
    return { projection: draftProjection({ content: '', entries: [], releasedKinds: [], sensitiveKinds: [] }), privateEntries: new Set<string>(), hinted: undefined, scored: [], pinned: new Set<string>(), tasks: new Map<string, TaskPick>() };
  }
  const model = Array.isArray(prediction) ? undefined : prediction;
  const scores = Array.isArray(prediction) ? prediction : model?.scores;
  const floor = model ? Math.min(...model.floors) : 0.44;
  const slots = new Set([...rules.map(({ slot }) => slot), ...(scores ?? []).filter(({ score }) => score >= floor).map(({ slot }) => slot)]);
  const pins: Candidate[] = [];
  const pinTasks = new Map<string, TaskPick>();
  // Two memories in one slot are the normal case (two health conditions, two languages): the ask offers them all,
  // never none.
  const available = new Map<Slot, Candidate[]>();
  // Every memory this AI may see, slot or not, for the lexical tier.
  const pool: Candidate[] = [];
  const outOfScope = irrelevantSlots(question);
  for (const entry of store.entries.values()) {
    if (keptFromAIs(entry) || entry.supersededBy || !ask.kinds.includes(entry.kind) || !availableToProvider(entry, site)) continue;
    const scope = usePins && pins.length < alwaysAddLimit ? pinFor(entry) : undefined;
    const task = scope === 'task' ? rules.find(rule => rule.slot === entry.slot) : undefined;
    if (scope === true || task) {
      const candidate = await alwaysAddCandidate(store, entry, now);
      if (candidate) {
        pins.push(candidate);
        if (task) pinTasks.set(entry.id, task);
        continue;
      }
    }
    if (entry.kind === workingRulesKind || entry.workingRule) continue;
    const note = await activeMemoryNote(store, entry, now);
    const body = note?.body.trim();
    if (!body || /[\r\n]/u.test(body) || body.length > 240) continue;
    if (outOfScope.has(entry.slot ?? '') ||
        entry.slot === 'travel.seat' && !flight.test(question) && flightOnly.test(body)) continue;
    const hints = importMetadata(note?.imported.details, now)?.hints;
    pool.push({ entry, body, hints });
    if (!entry.slot || !isSlot(entry.slot) || !slots.has(entry.slot)) continue;
    available.set(entry.slot, [...available.get(entry.slot) ?? [], { entry, body }]);
  }
  const pinned = new Set(pins.map(({ entry }) => entry.id));
  pins.push(...await chatRules(store, now, ask, site));
  // The lexical tier: every memory whose own words fit the draft, slot or not.
  const byId = new Map(pool.map(item => [item.entry.id, item]));
  const words = lexicalRelevance(lexicalTier ? question : '', pool.filter(({ entry }) => !pinned.has(entry.id))
    .map(({ entry, body, hints }) => ({ id: entry.id, text: body, hints })), ask.language);
  const hinted = [...words.hinted].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => byId.get(id)!).filter(({ entry }) => entry.kind !== 'location' || asksAboutHome(question));
  const addHints = (base: { projection: Preview; privateEntries: Set<string> }) => appendHintOffers(base, hinted, store, ask);
  const lexical = words.relevant.map(hit => byId.get(hit.id)!).filter(({ entry }) => entry.kind !== 'location' || asksAboutHome(question));
  const open = new Set(lexical.map(({ entry }) => entry.id));
  // Code, a plain question or a long paste with no task rule gets nothing but what the person always adds.
  if (!scores && !rules.length && lexicalAbstains(question) && !pins.length) return { ...renderSuggestions([], store, ask, pinned), scored: [], pinned, tasks: new Map<string, TaskPick>(), hinted: undefined };
  if (!scores && !rules.length && !lexical.length) {
    const tasks = new Map<string, TaskPick>();
    const fallback = await projectBrowser(store, ask, now, site);
    if (!pins.length) return { ...addHints({ projection: fallback, privateEntries: privacyFromProjection(fallback) }), scored: [], pinned, tasks };
    const others = browserFacts(fallback);
    for (const [index, ref] of fallback.entries.entries()) {
      if (pinned.has(ref.id)) continue;
      const entry = store.entries.get(ref.id)!;
      const body = (await activeMemory(store, entry, now))?.split(/\r?\n/u).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''))
        .find(line => browserFacts(renderCandidates([{ entry, body: line }], store, ask))[0] === others[index]);
      if (body) pins.push({ entry, body });
      if (pins.length === pinned.size + 2) break;
    }
    return { ...addHints(renderSuggestions(pins, store, ask, pinned)), scored: [], pinned, tasks };
  }
  // A slot the task needs by an authored rule offers every memory in it; a slot only the model guessed still needs one
  // clear memory, so a large import doesn't flood a guess with near misses.
  const matchedRules = rules.filter(({ slot }) => available.has(slot));
  const needed = new Set(matchedRules.map(({ slot }) => slot));
  const eligible = new Set([...available].flatMap(([slot, items]) => needed.has(slot) || items.length === 1 ? [slot] : []));
  const modelPicks = rankedNeeds(scores ?? [], eligible, model?.floors);
  const picks = new Set([...matchedRules, ...modelPicks].map(({ slot }) => slot));
  // What a task rule or the model asked for comes first; then the memories whose words fit the draft best.
  const slotted = [...picks].flatMap(slot => available.get(slot)!);
  const ruled = new Set(slotted.map(({ entry }) => entry.id));
  // A memory a task rule asked for counts as relevant on its own; its words, or a lexical match alone, rank the rest.
  // The best fits make the cut; they then show in the task's own order, rule picks first, as before.
  const ordered = [...slotted, ...lexical.filter(({ entry }) => !ruled.has(entry.id))];
  // A health detail a task rule asked for (asthma for a hike, a knee for a training plan) is the one that matters most.
  const safety = (item: Candidate) => item.entry.slot?.startsWith('health.') ? 0.5 : 0;
  const fit = (item: Candidate) => words.scores.get(item.entry.id) ?? 0;
  // The rule's own weight goes to the best memory of each slot it asked for; a second one in the same slot competes on
  // its words, so two diet lines never crowd out the portions. Of equal fits, the fuller line
  // says more ("I eat fish once a week, otherwise vegetarian." over "I am vegetarian.").
  const fuller = (a: Candidate, b: Candidate) => fit(b) - fit(a) || b.body.length - a.body.length || a.entry.id.localeCompare(b.entry.id);
  const leads = new Set([...picks].flatMap(slot => [...available.get(slot)!].sort(fuller).slice(0, 1).map(({ entry }) => entry.id)));
  const score = (item: Candidate) => (leads.has(item.entry.id) ? lexicalFloor + safety(item) : 0) + fit(item);
  const kept = new Set([...ordered].sort((a, b) => score(b) - score(a) || fuller(a, b)).slice(0, Math.max(0, askOfferLimit - pins.length)));
  const candidates = [...pins, ...ordered.filter(item => kept.has(item))].slice(0, Math.max(pins.length, askOfferLimit));
  const chosen = new Set(candidates.map(({ entry }) => entry.id));
  const tasks = new Map([...pinTasks, ...matchedRules.flatMap(rule => available.get(rule.slot)!
    .filter(({ entry }) => chosen.has(entry.id)).map(({ entry }) => [entry.id, rule] as const))]);
  // A memory an authored task rule asked for may go in as the person's own sentence too; a model guess may not.
  const authored = matchedRules.flatMap(rule => available.get(rule.slot)!.map(({ entry }) => entry.id));
  const result = renderSuggestions(candidates, store, ask, pinned, tasks, open, new Set([...open, ...authored]));
  const released = new Set(result.projection.entries.map(ref => ref.id));
  // Only the pinned local model supplies rank floors. Apply its high floor to both ranks,
  // after rendering, so a score can never admit free text or bypass a fact's relevance check.
  if (model && !editOnlyRequest(question)) {
    for (const pick of modelPicks) {
      if (!(pick.score >= Math.max(0.94, model.floors[1])) || needed.has(pick.slot)) continue;
      const { entry, body } = available.get(pick.slot)![0]!;
      if (!released.has(entry.id) || result.privateEntries.has(entry.id) || !automaticSafe(entry, body)) continue;
      tasks.set(entry.id, { ...pick, label: ask.language === 'de' ? 'Passender Vorschlag' : 'Smarter suggestion' });
    }
  }
  for (const id of tasks.keys()) if (!released.has(id)) tasks.delete(id);
  return { ...addHints(result), pinned, tasks, scored: model ? [] : modelPicks.filter(({ slot }) => available.get(slot)!.some(({ entry }) => released.has(entry.id))) };
}

// Keep the full local result ahead of hint-only offers. A provider cue never displaces a local pick.
function appendHintOffers(base: { projection: Preview; privateEntries: Set<string> }, items: Candidate[], store: Store, ask: Ask) {
  const { projection, privateEntries } = base;
  const hinted = new Set<string>();
  if (!items.length) return { ...base, hinted };
  const open = new Set(items.map(({ entry }) => entry.id));
  const language = ask.language ?? 'en';
  const facts = [...browserFacts(projection)];
  for (const item of items) {
    if (projection.entries.length >= askOfferLimit) break;
    if (projection.entries.some(ref => ref.id === item.entry.id)) continue;
    const candidate = renderCandidates([item], store, ask, undefined, undefined, open);
    const [fact] = browserFacts(candidate);
    if (!fact || !browserFactsFit(language, [...facts, fact])) continue;
    facts.push(fact);
    projection.entries.push(...candidate.entries);
    projection.releasedKinds.push(...candidate.releasedKinds);
    projection.sensitiveKinds.push(...candidate.sensitiveKinds);
    if (candidate.sensitiveKinds.length) privateEntries.add(item.entry.id);
    hinted.add(item.entry.id);
  }
  if (hinted.size) {
    projection.facts = facts;
    projection.content = aboutLine(language, facts);
    projection.skipped = projection.skipped?.filter(item => !hinted.has(item.entry.id));
  }
  return { ...base, hinted };
}

function renderSuggestions(candidates: Candidate[], store: Store, ask: Ask, pinned: Set<string>, tasks?: ReadonlyMap<string, TaskPick>, open?: ReadonlySet<string>, freeText?: ReadonlySet<string>) {
  const projection = renderCandidates(candidates, store, ask, pinned, tasks, open, freeText);
  const privateEntries = new Set(candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.id));
  return { projection, privateEntries };
}

function renderCandidates(candidates: Candidate[], store: Store, ask: Ask, pinned?: Set<string>, tasks?: ReadonlyMap<string, TaskPick>, open?: ReadonlySet<string>, freeText?: ReadonlySet<string>) {
  return draftProjection({
    content: candidates.map(item => item.body).join('\n'),
    entries: candidates.map(({ entry: { id, version } }) => ({ id, version })),
    releasedKinds: candidates.map(({ entry }) => entry.kind),
    sensitiveKinds: candidates.filter(({ entry, body }) => browserFactSensitive(store, entry, body)).map(({ entry }) => entry.kind),
  }, ask.language, ask.question, pinned, tasks, open, freeText ?? open);
}

export async function revalidateSuggestion(store: Store, ask: Ask, expected: Preview, now: number, pinned?: Set<string>, site?: BrowserSite, tasks?: ReadonlyMap<string, TaskPick>) {
  const candidates = [];
  const open = new Set<string>();
  const facts = browserFacts(expected);
  for (const [index, ref] of expected.entries.entries()) {
    const entry = store.entries.get(ref.id);
    if (!entry || entry.version !== ref.version || entry.kind !== expected.releasedKinds[index] || !availableToProvider(entry, site)) return;
    if (entry.kind === workingRulesKind && !(await chatRules(store, now, ask, site)).some(rule => rule.entry.id === ref.id)) return;
    const memory = await activeMemory(store, entry, now);
    if (!memory) return;
    // The bound entry version keeps the originally selected statement immutable.
    const bodies = memory.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*+] |\d+\. )/u, ''));
    // A detail the lexical tier offered renders as the person stored it; the bound version keeps it the same statement.
    const renders = (body: string, open?: ReadonlySet<string>) => {
      const rendered = renderCandidates([{ entry, body }], store, ask, pinned, tasks, open, open);
      return Boolean(rendered.content) && browserFacts(rendered)[0] === facts[index];
    };
    let match = bodies.find(body => body && renders(body));
    if (!match) {
      match = bodies.find(body => body && renders(body, new Set([entry.id])));
      if (match) open.add(entry.id);
    }
    if (!match) return;
    candidates.push({ entry, body: match });
  }
  return { ...renderCandidates(candidates, store, ask, pinned, tasks, open), skipped: expected.skipped };
}

// Use from bleib at an empty composer: the memories this AI is most likely to need, as AutoFill lists
// what it can fill. Always Add first, then what was shared with this AI most recently, then the newest. A private
// memory is listed by its category only.
export type BrowserPick = { id: string; kind: Kind; category: MemoryCategory; detail?: string; private: boolean };
export async function browserPicks(store: Store, now: number, agentId: string, pinFor: (entry: Entry) => boolean, site?: BrowserSite) {
  const used = new Map<string, number>();
  for (const receipt of store.receipts.values()) {
    if (receipt.agent_id !== agentId) continue;
    for (const ref of receipt.entries) used.set(ref.id, Math.max(used.get(ref.id) ?? 0, Date.parse(receipt.time) || 0));
  }
  const ask: Ask = { purpose: '', kinds: [] };
  const picks: (BrowserPick & { rank: number })[] = [];
  for (const entry of store.entries.values()) {
    if (keptFromAIs(entry) || entry.supersededBy || entry.workingRule || entry.kind === workingRulesKind || !availableToProvider(entry, site)) continue;
    const body = (await activeMemory(store, entry, now))?.trim();
    if (!body || /[\r\n]/u.test(body) || body.length > 240) continue;
    const isPrivate = browserFactSensitive(store, entry, body);
    const fact = browserFacts(renderCandidates([{ entry, body }], store, { ...ask, kinds: [entry.kind] }, new Set([entry.id])))[0];
    if (!fact) continue;
    const detail = aboutDetail(fact);
    picks.push({ id: entry.id, kind: entry.kind, category: memoryCategory(entry), ...(!isPrivate && { detail }), private: isPrivate,
      rank: (pinFor(entry) ? 4e15 : 0) + (used.get(entry.id) ?? 0) * 2 + (entry.addedAt ?? 0) / 1e6 });
  }
  return picks.sort((a, b) => b.rank - a.rank).slice(0, 6)
    .map(({ id, kind, category, detail, private: hidden }): BrowserPick => ({ id, kind, category, ...(detail && { detail }), private: hidden }));
}

// The one memory the person chose from Use from bleib, offered exactly as an ask would offer it.
export async function chosenBrowser(store: Store, ask: Ask, now: number, id: string, site?: BrowserSite) {
  const entry = store.entries.get(id);
  const pinned = new Set<string>(entry ? [entry.id] : []);
  const body = entry && !keptFromAIs(entry) && !entry.supersededBy && !entry.workingRule && availableToProvider(entry, site)
    ? (await activeMemory(store, entry, now))?.trim() : undefined;
  if (!entry || !body || /[\r\n]/u.test(body) || body.length > 240) {
    return { projection: draftProjection({ content: '', entries: [], releasedKinds: [], sensitiveKinds: [] }), privateEntries: new Set<string>(), scored: [], pinned, tasks: new Map<string, TaskPick>(), hinted: undefined };
  }
  return { ...renderSuggestions([{ entry, body }], store, ask, pinned), scored: [], pinned, tasks: new Map<string, TaskPick>(), hinted: undefined };
}
