import { reply, type Reply } from './messages';
import { loadAskPreferences } from './ask-preferences';
import { autoReadReply, destination, loginUrl, providers, sites, type Site } from './providers';
import { exportGuides } from './export-guide-data';
import { downloadQuery, matchesExport } from './export-download';
import { grantSite, providerTextAccess } from './provider-consent';
import { memorySettingsUrl, isMemorySettings } from './memory-guide';
import { importGroups, importLimit } from '../../wallet/src/provider-reply';
import { answerItemText, answerObject } from './import-answer';
import { releaseImportClipboard } from './import-clipboard';
import { emptyMemoryKey, tourKey } from './import-checklist';
import { continueImport, importInterruption, interruptImport, type ImportInterruption } from './import-interruption';

const waitingKey = 'waitingExportsV1';
const choicesKey = 'importTourChoicesV1';
const stepDuration = 5 * 60_000;
const otherDuration = 40 * 60_000;
const asking = ['draft', 'occupied', 'waiting', 'sent', 'checking'];
// The run (LOOPFIX 6, findings 1–6, 9–11, 24): bleib asks every AI chosen, one after the other ('draft', 'waiting', 'sent', and
// 'checking' an empty answer's memory switch), then shows each reveal in the bleib window ('review', and 'settings' while
// that AI's own settings page is in front and its memory goes off), and only then offers practice in the last AI.
// A copy-only provider opens its paste step as soon as the prompt leaves and continues the queue after review.
// 'done' keeps what the run found for the summary until the person says Done.
type Stage = 'draft' | 'occupied' | 'waiting' | 'sent' | 'review' | 'settings' | 'checking' | 'example' | 'practice' | 'export' | 'done';
// One AI of the run: its tab, and what bleib read there: the answer (handed to the bleib window once), how many lines it
// holds, or that it was empty, couldn't be read, or skipped; `revealed` once the person decided in its reveal.
type TourStep = { site: Site; tab?: number; promptId?: string; conversation?: string; answer?: string; count?: number; empty?: boolean; unread?: boolean; skipped?: boolean; revealed?: boolean };
type SwitchOutcome = 'off' | 'stuck' | 'unsafe' | 'unknown';
// `queue` holds the AIs still to ask; `steps` every AI of the run in order. `since` is when the current step began and
// `heard` that the AI's page answered for it, so the bleib window can say a step didn't start. `restore` lists the
// person's own tabs bleib used, with the address to give back, and `opened` the tabs bleib opened, closed at the end.
type Tour = { site: Site; stage: Stage; tab: number; owner: number; language: 'en' | 'de'; expires: number; example?: string;
  checklist?: boolean; queue?: Site[]; position?: number; total?: number; answer?: string;
  interruption?: ImportInterruption; steps?: TourStep[]; since?: number; heard?: boolean; switched?: { site: Site; outcome: SwitchOutcome };
  restore?: { tab: number; url: string }[]; opened?: number[] };
type Waiting = Partial<Record<Site, { requestedAt: number; arrived?: true }>>;

const store = chrome.storage.local;
const session = chrome.storage.session;
const ownerUrl = (route: string) => chrome.runtime.getURL(`owner.html${route ? '#' + route : ''}`);
const origin = (site: Site) => FIXTURE_ORIGIN ? `${FIXTURE_ORIGIN}/${site}` : providers[site].origin;
const chat = (site: Site) => origin(site) + providers[site].chat;
const validSite = (value: unknown): value is Site => sites.includes(value as Site);
// A practice task the bleib window chose from the person's own memories: one short line, drafted as it is.
const validExample = (value: unknown): value is string => typeof value === 'string' && value.trim().length >= 3 && value.length <= 120 && !/[\r\n]/u.test(value);

async function storedTour() {
  const { [tourKey]: candidate } = await session.get(tourKey) as { [tourKey]?: Tour };
  return candidate;
}

async function getTour() {
  const tour = await storedTour();
  return tour && (tour.expires > Date.now() || importInterruption(tour, Date.now())) ? tour : undefined;
}

const deadline = (stage: Stage) => Date.now() + (asking.includes(stage) ? stepDuration : otherDuration);
const promptOf = (tour: Tour) => tour.steps?.find(step => step.site === tour.site)?.promptId;

async function writeTour(tour: Tour, stage: Stage) {
  const expires = deadline(stage);
  await session.set({ [tourKey]: { ...tour, stage, expires } });
  return expires;
}

export async function pauseImportTour() {
  const tour = await storedTour();
  if (!tour) return;
  await releaseImportClipboard();
  await session.set({ [tourKey]: interruptImport(tour, Date.now()) }).catch(() => session.remove(tourKey));
  const tabs = new Set([tour.tab, ...tour.steps?.flatMap(step => step.tab === undefined ? [] : [step.tab]) ?? []]);
  for (const tab of tabs) void chrome.tabs.sendMessage(tab, { action: 'tour-suspended' }, { frameId: 0 }).catch(() => {});
}

const aiPattern = (site: Site) => {
  const address = FIXTURE_ORIGIN ? new URL(FIXTURE_ORIGIN) : new URL(providers[site].origin);
  return `${address.protocol}//${address.hostname}/${FIXTURE_ORIGIN ? `${site}/` : ''}*`;
};
async function findAiTab(site: Site, windowId?: number) {
  const open = (await chrome.tabs.query({ url: aiPattern(site) }).catch(() => [])).filter(tab => !tab.incognito && tab.id !== undefined);
  return open.find(item => item.windowId === windowId) ?? open[0];
}

// The open tab of this AI, the person's window first, brought forward; nothing when none is open.
export async function openAiTab(site: Site, windowId?: number) {
  const tab = await findAiTab(site, windowId);
  if (!tab?.id) return undefined;
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  return tab.id;
}

// The tab an AI is asked in: the person's own when one is open (its address is given back at the end), never a second
// one beside it; otherwise a new tab next to the bleib window, which bleib closes at the end.
async function stepTab(tour: Pick<Tour, 'restore' | 'opened'>, site: Site, owner: chrome.tabs.Tab | undefined, active: boolean) {
  const open = await findAiTab(site, owner?.windowId);
  if (open?.id !== undefined) {
    const known = tour.restore?.some(item => item.tab === open.id) || tour.opened?.includes(open.id);
    return { tab: open.id, restore: known || !open.url ? tour.restore : [...tour.restore ?? [], { tab: open.id, url: open.url }], opened: tour.opened };
  }
  const created = await chrome.tabs.create({ url: 'about:blank', active, ...(!FIREFOX && owner?.id !== undefined && { openerTabId: owner.id }),
    windowId: owner?.windowId, index: owner ? owner.index + 1 : undefined });
  return { tab: created.id, restore: tour.restore, opened: created.id === undefined ? tour.opened : [...tour.opened ?? [], created.id] };
}

// The person's tabs as they were: each of their own AI tabs back at its address, each tab bleib opened closed. `keep` is
// the practice tab, given back once practice ends.
async function giveBackTabs(tour: Tour, keep?: number) {
  for (const { tab, url } of tour.restore ?? []) {
    if (tab === keep) continue;
    const current = await chrome.tabs.get(tab).catch(() => undefined);
    if (current && current.url !== url) await chrome.tabs.update(tab, { url }).catch(() => {});
  }
  // One at a time: a tab the person already closed must not keep the others open.
  for (const tab of tour.opened ?? []) if (tab !== keep) await chrome.tabs.remove(tab).catch(() => {});
}

function answerLists(text: string) {
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    return importGroups.map(group => Array.isArray(value[group]) ? (value[group] as unknown[]).filter(item => answerItemText(item, value.version)).length : -1);
  } catch { return []; }
}
// Every list is there and empty: the AI remembers nothing about the person.
const emptyAnswer = (text: string) => { const lists = answerLists(text); return lists.length > 0 && lists.every(count => count === 0); };
// How many lines the answer holds, for the bleib window's progress ("214 found").
const answerCount = (text: string) => answerLists(text).reduce((sum, count) => sum + Math.max(count, 0), 0);

async function tourMove(tour: Tour, stage: Stage, url: string, active = true) {
  await writeTour(stage === 'draft' ? withStep(tour, { promptId: crypto.randomUUID() }) : tour, stage);
  const same = (await chrome.tabs.get(tour.tab)).url === url;
  await chrome.tabs.update(tour.tab, { url, ...(active && { active: true }) });
  if (same) await chrome.tabs.reload(tour.tab);
  return reply('opened');
}

// A provider may keep a draft only in the open document, so let its content script check before navigating.
async function askInTab(tour: Tour, retry = false) {
  const tab = await chrome.tabs.get(tour.tab);
  const at = tab.url && destination(tab.url);
  if (!at || at.site !== tour.site || at.hash || !providers[tour.site].route.test(at.path)) return tourMove(tour, 'draft', chat(tour.site));
  await writeTour(withStep(tour, { promptId: crypto.randomUUID() }), 'draft');
  await chrome.tabs.update(tour.tab, { active: true });
  const reached = await chrome.tabs.sendMessage(tour.tab, { action: 'tour-refresh' }, { frameId: 0 }).catch(() => undefined);
  // On first use the newly injected script still has to check chat access once this worker call finishes.
  if (reached?.ok || !retry) return reply('opened');
  // If the open document has no content script, ask in a new tab without reloading the person's tab.
  const fresh = await chrome.tabs.create({ url: 'about:blank', windowId: tab.windowId, index: tab.index + 1 });
  if (fresh.id === undefined) return reply('unavailable');
  return tourMove({ ...withStep(tour, { tab: fresh.id }), tab: fresh.id,
    restore: tour.restore?.filter(item => item.tab !== tour.tab), opened: [...(tour.opened ?? []).filter(id => id !== tour.tab), fresh.id] },
    'draft', chat(tour.site));
}

async function readWaiting() {
  return ((await store.get(waitingKey))[waitingKey] ?? {}) as Waiting;
}

let exportQueue = Promise.resolve();
function updateWaiting(change: (waiting: Waiting) => void) {
  const run = exportQueue.then(async () => {
    const waiting = await readWaiting();
    change(waiting);
    await store.set({ [waitingKey]: waiting });
  });
  exportQueue = run.catch(() => {});
  return run;
}

// The AI's tab was closed before its answer came. With other AIs read or still to ask, that AI is left out and the run
// goes on; otherwise the bleib window opens Bring your memories on that AI, where Continue opens it again. Never a run
// waiting on a tab that is gone (founder, loop 5 fail states).
export async function tourTabClosed(tab: number) {
  const tour = await storedTour();
  if (tour?.owner === tab) { await releaseImportClipboard(); return; }
  if (!tour || importInterruption(tour, Date.now()) || tour.tab !== tab || !asking.includes(tour.stage)) return;
  const without = { ...withStep(tour, { skipped: true, tab: undefined }), opened: tour.opened?.filter(item => item !== tab),
    restore: tour.restore?.filter(item => item.tab !== tab) };
  if (tour.queue?.length || tour.steps?.some(revealable)) { await nextRead(without); return; }
  await session.remove(tourKey);
  await releaseImportClipboard();
  await giveBackTabs(tour, tab);
  await chrome.tabs.update(tour.owner, { url: ownerUrl('import-paused'), active: true }).catch(() => {});
  await focusWindowOf(tour.owner);
}

export function watchExport(delta: chrome.downloads.DownloadDelta) {
  if (delta.state?.current !== 'complete') return;
  return (async () => {
    const waiting = await readWaiting();
    for (const site of sites) {
      const item = waiting[site];
      if (!item || item.arrived) continue;
      const [download] = await chrome.downloads.search(downloadQuery(site, delta.id));
      if (!download || !matchesExport(site, download, item.requestedAt)) continue;
      await updateWaiting(current => {
        if (current[site]?.requestedAt === item.requestedAt) current[site] = { ...item, arrived: true };
      });
    }
  })();
}

async function requestExport(site: Site, owner: number, language: Tour['language'], tab?: number) {
  await releaseImportClipboard();
  await updateWaiting(waiting => { waiting[site] = { requestedAt: Date.now() }; });
  const target = new URL(exportGuides[site].url);
  const url = FIXTURE_ORIGIN ? origin(site) + target.pathname + target.hash : target.href;
  if (site === 'gemini' && !FIXTURE_ORIGIN) {
    const tour = tab !== undefined ? await getTour() : undefined;
    if (tour) await writeTour(tour, 'export');
    await chrome.tabs.create({ url });
    return reply('opened');
  }
  const id = tab ?? (await chrome.tabs.create({ url: 'about:blank' })).id;
  if (id === undefined) return reply('unavailable');
  return tourMove({ site, stage: 'export', tab: id, owner, language, expires: 0 }, 'export', url);
}

// Continue on Bring your memories: the tap is the consent for every AI chosen, so bleib turns Chat Access on for each,
// even where the browser already allows the site, and asks the first one in its own tab.
async function startRun(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, site: Site, language: Tour['language']) {
  const queue = Array.isArray(message.queue) ? [...new Set(message.queue.filter(validSite))].filter(item => item !== site) : [];
  if (!await grantSite(site) || await providerTextAccess(site) !== 'allowed') return reply('consent_required');
  for (const next of queue) await grantSite(next);
  const previous = await getTour();
  const tabs = await stepTab({ restore: previous?.restore, opened: previous?.opened }, site, sender.tab, true);
  if (tabs.tab === undefined || sender.tab?.id === undefined) return reply('unavailable');
  await chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {});
  return askInTab({ site, stage: 'draft', tab: tabs.tab, owner: sender.tab.id, language, expires: 0, checklist: message.checklist === true,
    queue, position: 1, total: queue.length + 1, steps: [{ site, tab: tabs.tab }, ...queue.map(item => ({ site: item }))],
    since: Date.now(), restore: tabs.restore, opened: tabs.opened });
}

export async function handleTour(message: Record<string, unknown>, sender: chrome.runtime.MessageSender,
  owner: boolean, panel: boolean, unlockedUntil: () => number): Promise<Reply> {
  const here = sender.tab?.id;
  const action = message.action;
  if ((sender.frameId ?? 0) !== 0) return reply('denied');
  if (action === 'tour-exports' && (owner || panel)) return { state: 'owner_ok', value: await readWaiting() };
  if (action === 'tour-export-dismiss' && (owner || panel) && validSite(message.site)) {
    const site = message.site;
    await updateWaiting(waiting => { delete waiting[site]; });
    return reply('owner_ok');
  }
  if (action === 'tour-open-export' && panel && validSite(message.site) && (await readWaiting())[message.site]) {
    await chrome.tabs.create({ url: ownerUrl('export-' + message.site) });
    return reply('opened');
  }
  if (action === 'tour-clear' && owner) {
    const tour = await getTour();
    if (tour?.owner === here) {
      await session.remove(tourKey);
      await releaseImportClipboard();
    }
    return reply('owner_ok');
  }
  const language = message.language === 'de' ? 'de' : 'en';
  if (owner && here !== undefined && validSite(message.site)) {
    if (action === 'tour-official') return requestExport(message.site, here, language);
    // Sign In… on Bring your memories opens that AI's own sign-in page, in its open tab when there is one.
    if (action === 'tour-sign-in') {
      const url = loginUrl(message.site);
      const tab = await openAiTab(message.site, sender.tab?.windowId);
      if (tab !== undefined) await chrome.tabs.update(tab, { url, active: true });
      else await chrome.tabs.create({ url, active: true, windowId: sender.tab?.windowId, index: sender.tab ? sender.tab.index + 1 : undefined });
      return reply('opened');
    }
    if (action === 'tour-start') return startRun(message, sender, message.site, language);
  }
  // The import checklist offers to switch off each AI's Memory until bleib has seen it off.
  if (action === 'tour-memory-choices' && (owner || panel)) return { state: 'owner_ok', value: (await store.get(choicesKey))[choicesKey] ?? {} };
  if (action === 'tour-memory-off' && !owner && !panel && sender.url) {
    const at = destination(sender.url);
    if (!at || !isMemorySettings(at) || await providerTextAccess(at.site) !== 'allowed') return reply('denied');
    await recordMemoryChoice(at.site, 'off');
    return reply('owner_ok');
  }
  const tour = await getTour();
  if (!tour) return reply('stale');
  if (owner && here !== undefined) {
    if (here === tour.owner) return ownerStep(tour, message, unlockedUntil);
    if (action !== 'tour-owner' || !importInterruption(tour, Date.now())) return reply('denied');
    const previous = await chrome.tabs.get(tour.owner).catch(() => undefined);
    if (previous?.url?.split(/[?#]/u, 1)[0] === ownerUrl('')) return reply('denied');
    const adopted = { ...tour, owner: here };
    await session.set({ [tourKey]: adopted });
    return ownerStep(adopted, message, unlockedUntil);
  }
  if (importInterruption(tour, Date.now()) || Date.now() >= unlockedUntil()) return reply('stale');
  if (panel || here === undefined || !sender.url || await providerTextAccess(tour.site) !== 'allowed') return reply('denied');
  return pageStep(tour, message, here, sender);
}

// What the bleib window asks of the run: the reveal it shows, its two choices, the step after a verified switch-off,
// Try Again for a step that didn't start, and Try It or Done at the end.
async function ownerStep(tour: Tour, message: Record<string, unknown>, unlockedUntil: () => number): Promise<Reply> {
  const action = message.action;
  const step = tour.steps?.find(item => item.site === tour.site);
  const interruption = importInterruption(tour, Date.now());
  if (action === 'tour-owner') {
    // The answer read from the page stays in the run until the person decides in its reveal (Switch Off or Not Now), so
    // a redraw or reload of the bleib window shows the same reveal again, never the paste step (real-site P0, 0.9.11).
    const answer = !interruption && tour.stage === 'review' && autoReadReply[tour.site] ? step?.answer : undefined;
    return { state: 'owner_ok', value: { site: tour.site, stage: tour.stage, answer, interruption } };
  }
  if (action === 'tour-resume' && interruption === 'locked') return resumeTour(tour, unlockedUntil);
  if (action === 'tour-retry' && (interruption === 'timeout' || interruption === 'ask-again')) return retryTour(tour);
  if (interruption) return reply('stale');
  if (action === 'tour-memory' && tour.stage === 'review') {
    const decided = withStep(tour, { answer: undefined });
    if (message.later === true) {
      await recordMemoryChoice(tour.site, 'later');
      return nextReveal(decided, true);
    }
    return switchOff(decided);
  }
  if (action === 'tour-skip' && asking.includes(tour.stage)) return skipRead(tour);
  if (action === 'tour-skip' && tour.stage === 'review') {
    return nextReveal(withStep(tour, { answer: undefined, count: undefined, unread: undefined, skipped: true }), true);
  }
  // Switch Off was verified on the AI's page: the bleib window said so, and the run goes on to the next reveal.
  if (action === 'tour-next' && tour.stage === 'settings' && tour.switched?.site === tour.site && tour.switched.outcome === 'off') return nextReveal(tour, true);
  if (action === 'tour-continue' && tour.stage === 'settings' && tour.switched && tour.switched.outcome !== 'off') {
    await recordMemoryChoice(tour.site, 'later');
    return nextReveal(tour, true);
  }
  if (action === 'tour-retry' && tour.stage === 'draft') {
    return retryTour(tour);
  }
  if (action === 'tour-example-type' && tour.stage === 'review') {
    await session.set({ [tourKey]: { ...tour, example: validExample(message.example) ? message.example.trim() : undefined } });
    return reply('owner_ok');
  }
  // Try It on the summary brings the last AI forward, where the practice draft waits.
  if (action === 'tour-practice' && ['example', 'practice'].includes(tour.stage)) {
    await chrome.tabs.update(tour.tab, { active: true }).catch(() => {});
    await focusWindowOf(tour.tab);
    return reply('opened');
  }
  if (action === 'tour-finish' && ['example', 'practice', 'done'].includes(tour.stage)) {
    await session.remove(tourKey);
    await giveBackTabs(tour);
    return reply('owner_ok');
  }
  return reply('denied');
}

// What the AI's own page reports: where the run stands for it, its answer, an answer bleib couldn't read, the memory
// switch as its settings page shows it, and the person's way out.
async function pageStep(tour: Tour, message: Record<string, unknown>, here: number, sender: chrome.runtime.MessageSender): Promise<Reply> {
  const action = message.action;
  const current = (await chrome.tabs.get(here)).url;
  const route = destination(sender.url!);
  const at = current ? destination(current) : undefined;
  if (!route || !at || route.site !== at.site) return reply('denied');
  if (here !== tour.tab || route.site !== tour.site) return earlierStep(tour, action, here, route.site);
  const normal = !at.hash && providers[tour.site].route.test(at.path);
  const promptId = promptOf(tour);
  const signIn = /^(?:\/login|\/sign-in|\/auth\/login)\/?$/u.test(at.path);
  if (action === 'tour-status' && (normal || signIn && tour.stage === 'draft' || (tour.stage === 'settings' || tour.stage === 'checking') && isMemorySettings(at) || tour.stage === 'export')) {
    if (!tour.heard) await session.set({ [tourKey]: { ...tour, heard: true } });
    return { state: 'owner_ok', value: { stage: tour.stage === 'review' && !autoReadReply[tour.site] ? 'unread' : tour.stage,
      language: tour.language, example: tour.example, promptId, expires: tour.expires } };
  }
  // The AI's answer, read by bleib from its own conversation: only the bleib-import JSON object, nothing around it, only
  // after the prompt was sent. It waits in the run until every AI has been asked.
  if (action === 'tour-sent' && normal && tour.stage === 'waiting' && promptId === message.promptId) {
    if (!autoReadReply[tour.site]) {
      await openCopyReview(tour);
      return { state: 'owner_ok', value: deadline('review') };
    }
    await writeTour(tour, 'sent');
    return { state: 'owner_ok', value: deadline('sent') };
  }
  if (action === 'tour-send-access' && normal && tour.stage === 'waiting' && promptId === message.promptId) return reply('owner_ok');
  if (action === 'tour-conversation' && autoReadReply[tour.site] && normal && tour.stage === 'sent' && promptId === message.promptId &&
      current === message.href && at.path !== providers[tour.site].chat && !tour.steps?.find(step => step.site === tour.site)?.conversation) {
    await session.set({ [tourKey]: withStep(tour, { conversation: current }) });
    return reply('owner_ok');
  }
  if (action === 'tour-read-access' && autoReadReply[tour.site] && normal && tour.stage === 'sent' && promptId === message.promptId) return reply('owner_ok');
  if (action === 'tour-answer' && autoReadReply[tour.site] && normal && tour.stage === 'sent' && promptId === message.promptId && validAnswer(message.text, tour.site)) {
    return acceptAnswer(tour, message.text);
  }
  // A finished reply without the list: the bleib window asks for it to be pasted when its turn comes; the run goes on.
  if (action === 'tour-unreadable' && autoReadReply[tour.site] && normal && tour.stage === 'sent' && promptId === message.promptId) return nextRead(withStep(tour, { unread: true }));
  // The AI's memory switch as its settings page shows it, read with no click after an empty answer; then the next AI.
  if (action === 'tour-memory-checked' && tour.stage === 'checking' && isMemorySettings(at)) {
    const state = message.state === 'on' || message.state === 'off' ? message.state : 'unknown';
    const stored = (await store.get(emptyMemoryKey))[emptyMemoryKey] ?? {};
    await store.set({ [emptyMemoryKey]: { ...stored, [tour.site]: state } });
    return nextRead(tour);
  }
  // Switch Off, as the AI's settings page did it in view: off brings the bleib window back, which says so; anything else
  // keeps this tab in front, where the guide points at the switch for the person's own tap.
  if (action === 'tour-switched' && tour.stage === 'settings' && isMemorySettings(at)) {
    const outcome = (['off', 'stuck', 'unsafe'] as const).find(item => item === message.outcome) ?? 'unknown';
    if (outcome === 'off') await recordMemoryChoice(tour.site, 'off');
    await session.set({ [tourKey]: { ...tour, switched: { site: tour.site, outcome } } });
    const front = outcome === 'off' ? tour.owner : tour.tab;
    await chrome.tabs.update(front, { active: true }).catch(() => {});
    await focusWindowOf(front);
    return reply('owner_ok');
  }
  // The guide's Not Now or Done, where bleib couldn't switch it off itself: the next reveal, in the bleib window.
  if (action === 'tour-continue' && isMemorySettings(at) && tour.stage === 'settings') {
    await recordMemoryChoice(tour.site, message.off === true ? 'off' : message.off === false ? 'done' : 'later');
    return nextReveal(tour);
  }
  // Practice is done: the person's tabs come back and the bleib window, where the summary waits, comes forward.
  if (action === 'tour-skip' && ['example', 'practice'].includes(tour.stage)) {
    await session.remove(tourKey);
    await giveBackTabs(tour);
    await chrome.tabs.update(tour.owner, { active: true }).catch(() => {});
    await focusWindowOf(tour.owner);
    return reply('opened');
  }
  if (action === 'tour-skip' && asking.includes(tour.stage)) return skipRead(tour);
  if (action === 'tour-skip' && tour.stage === 'export') {
    await session.remove(tourKey);
    await chrome.tabs.update(tour.owner, { url: ownerUrl(message.next === true ? 'next-ai' : 'tour-skipped'), active: true });
    return reply('opened');
  }
  if (normal && promptId === message.promptId && (tour.stage === 'draft' || tour.stage === 'occupied')) {
    if (action === 'tour-occupied' && tour.stage === 'draft') {
      await session.set({ [tourKey]: { ...tour, stage: 'occupied' } });
      return reply('owner_ok');
    }
    if (action === 'tour-new-chat' && current === message.href && current !== chat(tour.site)) {
      // Only save a return address that the content script and browser agree is still open.
      if (tour.stage === 'occupied' && tour.restore?.some(item => item.tab === here && item.url !== current)) {
        const restore = tour.restore.map(item => item.tab === here ? { tab: here, url: current! } : item);
        await session.set({ [tourKey]: { ...tour, restore } });
      }
      return { state: 'owner_ok', value: chat(tour.site) };
    }
  }
  if (action === 'tour-drafted' && normal && at.path === providers[tour.site].chat && !new URL(current!).search) {
    const asking = tour.stage === 'draft' || tour.stage === 'occupied';
    if (asking && promptId === message.promptId) return { state: 'owner_ok', value: await writeTour(tour, 'waiting') };
    if (tour.stage === 'example') return { state: 'owner_ok', value: await writeTour(tour, 'practice') };
    return reply('stale');
  }
  if (action === 'tour-full' && (normal || signIn) && ['draft', 'occupied', 'waiting', 'sent'].includes(tour.stage)) return requestExport(tour.site, tour.owner, tour.language, tour.tab);
  return reply('denied');
}

function skipRead(tour: Tour) {
  const skipped = withStep(tour, { skipped: true });
  if (tour.stage === 'occupied') {
    // This tab belongs to the person's own message and must survive an import skip.
    skipped.opened = skipped.opened?.filter(tab => tab !== tour.tab);
    skipped.restore = skipped.restore?.filter(item => item.tab !== tour.tab);
  }
  return nextRead(skipped);
}

async function openCopyReview(tour: Tour, inOwner = false): Promise<Reply> {
  await writeTour(withStep(tour, { unread: true, answer: undefined, count: undefined, empty: undefined }), 'review');
  // Leave the provider tab in front so the person can use its own Copy control.
  if (!inOwner) await chrome.tabs.update(tour.owner, { url: ownerUrl('import-reply') });
  return { state: 'opened', value: 'next-reveal' };
}

function validAnswer(text: unknown, site: Site): text is string {
  return typeof text === 'string' && text.length <= importLimit && answerObject(text, site);
}

async function acceptAnswer(tour: Tour, answer: string) {
  const empty = emptyAnswer(answer);
  const read = withStep(tour, { answer, count: answerCount(answer), empty });
  if (empty) return tourMove(read, 'checking', memorySettingsUrl(tour.site));
  return nextRead(read);
}

async function probeStep(step: TourStep | undefined, until: number, language: Tour['language']) {
  if (!step?.promptId || !autoReadReply[step.site] || step.tab === undefined || await providerTextAccess(step.site) !== 'allowed') return;
  const tab = await chrome.tabs.get(step.tab).catch(() => undefined);
  const at = tab?.url ? destination(tab.url) : undefined;
  if (!at || at.site !== step.site || at.hash || !providers[step.site].route.test(at.path) || Date.now() >= until) return;
  let timer: number | undefined;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(step.tab, { action: 'tour-recover-answer', promptId: step.promptId, until, href: step.conversation, language }, { frameId: 0 })
        .catch(() => undefined) as Promise<{ answer?: unknown; waiting?: boolean } | undefined>,
      new Promise<undefined>(resolve => { timer = setTimeout(resolve, 4500); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function resumeTour(tour: Tour, unlockedUntil: () => number) {
  const until = unlockedUntil();
  const step = tour.steps?.find(item => item.site === tour.site);
  const autoRead = autoReadReply[tour.site];
  const reread = autoRead && ['waiting', 'sent', 'review'].includes(tour.stage);
  const [result, steps] = await Promise.all([
    reread ? probeStep(step, until, tour.language) : undefined,
    Promise.all(tour.steps?.map(async item => {
      if (item === step || !revealable(item) || item.unread) return item;
      const restored = await probeStep(item, until, tour.language);
      return validAnswer(restored?.answer, item.site) ? { ...item, answer: restored.answer } : { ...item, unread: true };
    }) ?? []),
  ]);
  if (Date.now() >= unlockedUntil()) return reply('owner_locked');
  const resumed = continueImport({ ...tour, steps }, deadline(tour.stage));
  if (!autoRead && ['sent', 'review'].includes(tour.stage)) return openCopyReview(resumed, true);
  if (!reread) return resumeStage(resumed);
  if (validAnswer(result?.answer, tour.site)) {
    if (tour.stage === 'review') {
      await writeTour(withStep(resumed, { answer: result.answer }), 'review');
      return { state: 'opened', value: 'next-reveal' };
    }
    return acceptAnswer(resumed, result.answer);
  }
  if (tour.stage === 'waiting' && result?.waiting) return resumeStage(resumed);
  await session.set({ [tourKey]: { ...tour, interruption: 'ask-again' } });
  return reply('owner_ok');
}

async function resumeStage(tour: Tour) {
  if (tour.stage === 'draft') return retryTour(tour);
  if (tour.stage === 'settings') return tour.switched?.outcome === 'off' ? nextReveal(tour, true) : switchOff(tour);
  if (tour.stage === 'checking' && !await chrome.tabs.get(tour.tab).catch(() => undefined)) return nextRead(tour);
  await writeTour(tour, tour.stage);
  void chrome.tabs.sendMessage(tour.tab, { action: 'tour-refresh' }, { frameId: 0 }).catch(() => {});
  return reply('opened');
}

async function retryTour(tour: Tour) {
  if (!await grantSite(tour.site)) return reply('consent_required');
  const current = await chrome.tabs.get(tour.tab).catch(() => undefined);
  const tabSite = current?.url ? destination(current.url)?.site : undefined;
  const tabs = tabSite === tour.site ? { tab: tour.tab, restore: tour.restore, opened: tour.opened }
    : await stepTab(tour, tour.site, await chrome.tabs.get(tour.owner).catch(() => undefined), true);
  if (tabs.tab === undefined) return reply('unavailable');
  const next = withStep(continueImport(tour, deadline('draft')),
    { tab: tabs.tab, conversation: undefined, answer: undefined, count: undefined, unread: undefined, empty: undefined });
  return askInTab({ ...next, ...tabs, tab: tabs.tab, since: Date.now(), heard: false }, true);
}

// An AI asked earlier in this run, in its own tab: its card says where its answer went, never "Reading…" while the run
// is elsewhere.
function earlierStep(tour: Tour, action: unknown, here: number, site: Site): Reply {
  const step = tour.steps?.find(item => item.site === site && item.tab === here);
  if (action !== 'tour-status' || !step || !(step.count !== undefined || step.unread)) return reply('denied');
  return { state: 'owner_ok', value: { stage: step.unread ? 'unread' : step.empty ? 'empty' : 'read', language: tour.language } };
}

const withStep = (tour: Tour, change: Partial<TourStep>): Tour =>
  ({ ...tour, steps: tour.steps?.map(item => item.site === tour.site ? { ...item, ...change } : item) });

// The next AI chosen at Start, asked in its own tab (the person's open one, or a new one), so no stop sits between AIs.
// With every AI asked, the reveals follow in the bleib window.
async function nextRead(tour: Tour, inOwner = false): Promise<Reply> {
  const [site, ...queue] = tour.queue ?? [];
  if (!site) return nextReveal(tour, inOwner);
  const tabs = await providerTextAccess(site) === 'allowed' ? await stepTab(tour, site, await chrome.tabs.get(tour.owner).catch(() => undefined), true) : undefined;
  if (tabs?.tab === undefined) return nextRead({ ...tour, queue, steps: tour.steps?.map(item => item.site === site ? { ...item, skipped: true } : item) }, inOwner);
  const result = await askInTab({ ...tour, site, queue, tab: tabs.tab, restore: tabs.restore, opened: tabs.opened, position: (tour.position ?? 1) + 1,
    since: Date.now(), heard: false, steps: tour.steps?.map(item => item.site === site ? { ...item, tab: tabs.tab } : item) });
  return inOwner ? { ...result, value: 'import-run' } : result;
}

const revealable = (step: TourStep) => !step.revealed && !step.skipped && (step.unread || step.count !== undefined && !step.empty);

// The next reveal in the bleib window, in the order the AIs were asked; with none left, the end of the run.
async function nextReveal(tour: Tour, inOwner = false): Promise<Reply> {
  const steps = ['review', 'settings'].includes(tour.stage) ? withStep(tour, { revealed: true }).steps : tour.steps;
  if (!autoReadReply[tour.site] && tour.queue?.length) return nextRead({ ...tour, steps }, inOwner);
  const next = steps?.find(revealable);
  if (!next) return finishRun({ ...tour, steps }, inOwner);
  await writeTour({ ...tour, steps, site: next.site, tab: next.tab ?? tour.tab, switched: undefined }, 'review');
  return toOwner(tour, 'import-reply', inOwner, 'next-reveal');
}

async function toOwner(tour: Tour, route: string, inOwner: boolean, value: string): Promise<Reply> {
  if (inOwner) return { state: 'opened', value };
  await chrome.tabs.update(tour.owner, { url: ownerUrl(route), active: true });
  await focusWindowOf(tour.owner);
  return reply('opened');
}

// Switch Off in the reveal is the person's tap (founder, 30 Nov: visible, one tap). bleib brings that AI's own memory
// settings to the front, in its tab and window, where the page flips the switch in plain view and says so; the bleib
// window comes back once the page has read it off. Nothing about the AI's settings ever changes out of sight.
async function switchOff(tour: Tour): Promise<Reply> {
  let next: Tour = { ...tour, switched: undefined };
  if (!await chrome.tabs.get(tour.tab).catch(() => undefined)) {
    const tabs = await stepTab(tour, tour.site, await chrome.tabs.get(tour.owner).catch(() => undefined), true);
    if (tabs.tab === undefined) return reply('unavailable');
    next = { ...next, tab: tabs.tab, restore: tabs.restore, opened: tabs.opened };
  }
  await tourMove(next, 'settings', memorySettingsUrl(tour.site));
  await focusWindowOf(next.tab);
  return { state: 'opened', value: 'switching' };
}

// Finish at the import summary. Manual adding can still offer its one practice draft in the last AI.
async function finishRun(tour: Tour, inOwner: boolean): Promise<Reply> {
  await releaseImportClipboard();
  const last = [...tour.steps ?? []].reverse().find(item => item.tab !== undefined && !item.skipped);
  const { importCoachSeenV1 } = await store.get('importCoachSeenV1');
  const open = last?.tab !== undefined && await chrome.tabs.get(last.tab).then(() => true, () => false);
  // Practice needs something the person kept; a run where every AI remembered nothing ends with the summary alone.
  const kept = tour.steps?.some(item => !item.skipped && (item.unread || item.count && !item.empty));
  const { askBeforeAdding } = await loadAskPreferences();
  const practice = askBeforeAdding && importCoachSeenV1 !== true && open && kept ? last : undefined;
  if (practice?.tab !== undefined) {
    await store.set({ importCoachSeenV1: true });
    await tourMove({ ...tour, site: practice.site, tab: practice.tab, switched: undefined, queue: [],
      restore: tour.restore?.filter(item => item.tab === practice.tab), opened: tour.opened?.filter(tab => tab === practice.tab) }, 'example', chat(practice.site), false);
  } else await writeTour({ ...tour, switched: undefined, queue: [], restore: [], opened: [] }, 'done');
  // Publish the next stage before closing our tabs, so onRemoved does not treat Skip as an unexpected tab close.
  await giveBackTabs(tour, practice?.tab);
  return toOwner(tour, 'import-done', inOwner, 'import-done');
}

let choiceQueue = Promise.resolve();
function recordMemoryChoice(site: Site, selection: 'off' | 'done' | 'later') {
  const run = choiceQueue.then(async () => {
    const choices = (await store.get(choicesKey))[choicesKey] ?? {};
    await store.set({ [choicesKey]: { ...choices, [site]: selection } });
  });
  choiceQueue = run.catch(() => {});
  return run;
}

async function focusWindowOf(tab: number) {
  const { windowId } = await chrome.tabs.get(tab).catch(() => ({ windowId: undefined }));
  if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true }).catch(() => {});
}
