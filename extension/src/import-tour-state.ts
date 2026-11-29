import { reply, type Reply } from './messages';
import { destination, loginUrl, providers, sites, type Site } from './providers';
import { exportGuides } from './export-guide-data';
import { downloadQuery, matchesExport } from './export-download';
import { grantSite, providerTextAccess } from './provider-consent';
import { memorySettingsUrl, isMemorySettings } from './memory-guide';
import { importGroups, importLimit } from '../../wallet/src/provider-reply';
import { answerObject } from './import-answer';
import { emptyMemoryKey } from './import-checklist';

const tourKey = 'importTourV1';
const waitingKey = 'waitingExportsV1';
const choicesKey = 'importTourChoicesV1';
const duration = 40 * 60_000;
type Stage = 'draft' | 'sent' | 'review' | 'settings' | 'checking' | 'example' | 'practice' | 'export';
// `queue` holds the AIs the person chose at Start that come after this one, so the tour goes straight on to the next AI
// (journey loop 4 P1-1); `answer` is the bleib-import block read from the AI's page, handed to the owner window once.
type Tour = { site: Site; stage: Stage; tab: number; owner: number; language: 'en' | 'de'; expires: number; example?: string;
  checklist?: boolean; retried?: boolean; queue?: Site[]; position?: number; total?: number; answer?: string };
type Waiting = Partial<Record<Site, { requestedAt: number; arrived?: true }>>;

const store = chrome.storage.local;
const session = chrome.storage.session;
const ownerUrl = (route: string) => chrome.runtime.getURL(`owner.html${route ? '#' + route : ''}`);
const origin = (site: Site) => FIXTURE_ORIGIN ? `${FIXTURE_ORIGIN}/${site}` : providers[site].origin;
const chat = (site: Site) => origin(site) + providers[site].chat;
const validSite = (value: unknown): value is Site => sites.includes(value as Site);

async function getTour() {
  const { [tourKey]: candidate } = await session.get(tourKey) as { [tourKey]?: Tour };
  return candidate && candidate.expires > Date.now() ? candidate : undefined;
}

async function writeTour(tour: Tour, stage: Stage) {
  await session.set({ [tourKey]: { ...tour, stage, expires: Date.now() + duration } });
}

// The open tab of this AI, the person's window first, brought forward; nothing when none is open.
export async function openAiTab(site: Site, windowId?: number) {
  const origin = FIXTURE_ORIGIN ? new URL(FIXTURE_ORIGIN) : new URL(providers[site].origin);
  const pattern = `${origin.protocol}//${origin.hostname}/${FIXTURE_ORIGIN ? `${site}/` : ''}*`;
  const open = (await chrome.tabs.query({ url: pattern }).catch(() => [])).filter(tab => !tab.incognito && tab.id !== undefined);
  const tab = open.find(item => item.windowId === windowId) ?? open[0];
  if (!tab?.id) return undefined;
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  return tab.id;
}

function emptyAnswer(text: string) {
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    return importGroups.every(group => Array.isArray(value[group]) && !(value[group] as unknown[]).some(item => typeof item === 'string' && item.trim()));
  } catch { return false; }
}

async function tourMove(tour: Tour, stage: Stage, url: string) {
  await writeTour(tour, stage);
  const same = (await chrome.tabs.get(tour.tab)).url === url;
  await chrome.tabs.update(tour.tab, { url, active: true });
  if (same) await chrome.tabs.reload(tour.tab);
  return reply('opened');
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

// The AI's tab was closed before its answer came: the bleib window opens Bring your memories on that AI, where
// Continue opens it again; never a tour waiting on a tab that is gone (founder, loop 5 fail states).
export async function tourTabClosed(tab: number) {
  const tour = await getTour();
  if (!tour || tour.tab !== tab || !['draft', 'sent'].includes(tour.stage)) return;
  await session.remove(tourKey);
  await chrome.tabs.update(tour.owner, { url: ownerUrl('import-paused'), active: true }).catch(() => {});
  const { windowId } = await chrome.tabs.get(tour.owner).catch(() => ({ windowId: undefined }));
  if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true }).catch(() => {});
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

export async function handleTour(message: Record<string, unknown>, sender: chrome.runtime.MessageSender,
  owner: boolean, panel: boolean): Promise<Reply> {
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
    if (tour?.owner === here) await session.remove(tourKey);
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
    if (action === 'tour-start') {
      const site = message.site;
      if (message.allow === true && !await grantSite(site)) return reply('consent_required');
      if (await providerTextAccess(site) !== 'allowed') return reply('consent_required');
      // An AI tab that is already open is reused and brought forward; a second one is never opened (founder, loop 5).
      const tab = await openAiTab(site, sender.tab?.windowId) ?? (await chrome.tabs.create({ url: 'about:blank', active: true,
        ...(!FIREFOX && { openerTabId: here }), windowId: sender.tab?.windowId, index: sender.tab ? sender.tab.index + 1 : undefined })).id;
      if (tab === undefined) return reply('unavailable');
      const queue = Array.isArray(message.queue) ? [...new Set(message.queue.filter(validSite))].filter(item => item !== site) : [];
      return tourMove({ site, stage: 'draft', tab, owner: here, language, expires: 0, checklist: message.checklist === true,
        queue, position: 1, total: queue.length + 1 }, 'draft', chat(site));
    }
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
  if (owner) {
    if (here !== tour.owner) return reply('denied');
    if (action === 'tour-owner') {
      // The answer read from the page goes to the owner window once; a reload falls back to the paste step.
      if (tour.answer) await session.set({ [tourKey]: { ...tour, answer: undefined } });
      return { state: 'owner_ok', value: { site: tour.site, stage: tour.stage, answer: tour.answer, queue: tour.queue ?? [] } };
    }
    // The reveal's Switch Off {AI}'s Memory goes straight to that AI's Memory settings, where the guide waits; Not Now carries on.
    if (action === 'tour-memory' && tour.stage === 'review') {
      if (message.later !== true) return tourMove(tour, 'settings', memorySettingsUrl(tour.site));
      await recordMemoryChoice(tour.site, 'later');
      // Not Now is pressed in the owner window itself, so the window opens the checklist when its sheet has closed
      // instead of being sent to #next-ai while the sheet is still up (loop 3 P2-8).
      return beginExample(tour, tour.example, true);
    }
    // An AI that remembers nothing: no reveal and no Switch Off step. bleib reads its memory switch in the same tab, with
    // no click, and goes on to the next AI (founder, loop 5).
    if (action === 'tour-check-empty' && tour.stage === 'review') {
      await chrome.tabs.update(tour.tab, { active: true }).catch(() => {});
      return tourMove(tour, 'checking', memorySettingsUrl(tour.site));
    }
    if (action === 'tour-example-type' && tour.stage === 'review') {
      const example = exampleType(message.example);
      await session.set({ [tourKey]: { ...tour, example } });
      return reply('owner_ok');
    }
    return reply('denied');
  }
  if (panel || here !== tour.tab || !sender.url || await providerTextAccess(tour.site) !== 'allowed') return reply('denied');
  const current = (await chrome.tabs.get(here)).url;
  const route = destination(sender.url);
  const at = current ? destination(current) : undefined;
  if ((sender.frameId ?? 0) !== 0 || !route || !at || route.site !== tour.site || at.site !== tour.site) return reply('denied');
  const normal = !at.hash && providers[tour.site].route.test(at.path);
  const signIn = /^(?:\/login|\/sign-in|\/auth\/login)\/?$/u.test(at.path);
  if (action === 'tour-status' && (normal || signIn && tour.stage === 'draft' || (tour.stage === 'settings' || tour.stage === 'checking') && isMemorySettings(at) || tour.stage === 'export')) {
    return { state: 'owner_ok', value: { stage: tour.stage, language: tour.language, example: tour.example,
      position: tour.position, total: tour.total } };
  }
  // The AI's answer, read by bleib from its own conversation: only the bleib-import JSON object, nothing around it, only
  // after the prompt was sent (loop 5 security P1-2).
  if (action === 'tour-answer' && normal && tour.stage === 'sent' && typeof message.text === 'string' &&
      message.text.length <= importLimit && answerObject(message.text, tour.site)) {
    await writeTour({ ...tour, answer: message.text }, 'review');
    // An empty answer has nothing to review: the bleib window notes it behind the scenes, and the person stays here
    // while bleib checks this AI's memory switch (founder, loop 5).
    const empty = emptyAnswer(message.text);
    await chrome.tabs.update(tour.owner, { url: ownerUrl('import-reply'), ...(!empty && { active: true }) });
    if (!empty) await focusWindowOf(tour.owner);
    return reply('opened');
  }
  // The AI's memory switch as its settings page shows it, read with no click after an empty answer; then the next AI.
  if (action === 'tour-memory-checked' && tour.stage === 'checking' && isMemorySettings(at)) {
    const state = message.state === 'on' || message.state === 'off' ? message.state : 'unknown';
    const stored = (await store.get(emptyMemoryKey))[emptyMemoryKey] ?? {};
    await store.set({ [emptyMemoryKey]: { ...stored, [tour.site]: state } });
    return nextAi(tour);
  }
  // After the try-it Add the tour goes straight on to the next AI the person chose (journey loop 4 P1-1).
  if (action === 'tour-skip' && message.next === true && tour.stage === 'practice') return nextAi(tour);
  if (action === 'tour-skip' && tour.stage !== 'review') {
    await session.remove(tourKey);
    const pendingImport = tour.stage === 'draft' || tour.stage === 'sent';
    const route = tour.checklist ? 'next-ai' : message.next === true ? pendingImport ? 'bring' : 'next-ai' : 'tour-skipped';
    await chrome.tabs.update(tour.owner, { url: ownerUrl(route), active: true });
    return reply('opened');
  }
  if (action === 'tour-review' && normal && tour.stage === 'sent') {
    await writeTour(tour, 'review');
    await chrome.tabs.update(tour.owner, { url: ownerUrl('import-reply'), active: true });
    return reply('opened');
  }
  if (action === 'tour-fresh-chat' && normal && tour.stage === 'draft' && !tour.retried && sender.tab) {
    const tab = (await chrome.tabs.create({ url: 'about:blank', active: true, ...(!FIREFOX && { openerTabId: here }),
      windowId: sender.tab.windowId, index: sender.tab.index + 1 })).id;
    if (tab === undefined) return reply('unavailable');
    return tourMove({ ...tour, tab, retried: true }, 'draft', chat(tour.site));
  }
  if (action === 'tour-drafted' && normal && at.path === providers[tour.site].chat && !new URL(current!).search) {
    if (tour.stage === 'draft') await writeTour(tour, 'sent');
    else if (tour.stage === 'example') await writeTour(tour, 'practice');
    else return reply('stale');
    return reply('owner_ok');
  }
  if (action === 'tour-full' && (normal || signIn) && ['draft', 'sent'].includes(tour.stage)) return requestExport(tour.site, tour.owner, tour.language, tour.tab);
  if (action === 'tour-continue' && isMemorySettings(at) && tour.stage === 'settings') {
    await recordMemoryChoice(tour.site, message.off === true ? 'off' : message.off === false ? 'done' : 'later');
    return beginExample(tour, tour.example);
  }
  return reply('denied');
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

function exampleType(value: unknown) {
  return value === 'flight' || value === 'dinner' || value === 'work' ? value : 'weekend';
}

// After an AI's Memory step (or Not Now) the first import teaches the Add once; then the tour goes on to the next AI.
async function beginExample(tour: Tour, type: unknown, inOwner = false) {
  const { importCoachSeenV1 } = await store.get('importCoachSeenV1');
  if (importCoachSeenV1 === true) return nextAi(tour, inOwner);
  await store.set({ importCoachSeenV1: true });
  return tourMove({ ...tour, example: exampleType(type) }, 'example', chat(tour.site));
}

async function focusWindowOf(tab: number) {
  const { windowId } = await chrome.tabs.get(tab).catch(() => ({ windowId: undefined }));
  if (windowId !== undefined) await chrome.windows.update(windowId, { focused: true }).catch(() => {});
}

// The next AI chosen at Start opens in the same tab with its prompt written, so no checklist stop sits between AIs and no
// tab is left behind. With none left, the tab returns to a fresh chat and the bleib window says the import is done.
async function nextAi(tour: Tour, inOwner = false): Promise<Reply> {
  const [site, ...queue] = tour.queue ?? [];
  if (site && await providerTextAccess(site) === 'allowed') {
    return tourMove({ ...tour, site, queue, position: (tour.position ?? 1) + 1, answer: undefined, example: undefined,
      retried: false }, 'draft', chat(site));
  }
  await session.remove(tourKey);
  const route = site ? 'next-ai' : 'import-done';
  if (!site) await chrome.tabs.update(tour.tab, { url: chat(tour.site) }).catch(() => {});
  if (inOwner) return { state: 'opened', value: route };
  await chrome.tabs.update(tour.owner, { url: ownerUrl(route), active: true });
  await focusWindowOf(tour.owner);
  return reply('opened');
}
