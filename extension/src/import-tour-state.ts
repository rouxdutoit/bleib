import { saveArrival } from './import-arrival';
import { reply, type Reply } from './messages';
import type { BrowserVault } from './vault-session';
import { autoReadReply, destination, loginUrl, providers, sites, type Site } from './providers';
import { exportGuides } from './export-guide-data';
import { downloadQuery, matchesExport } from './export-download';
import { providerTextAccess } from './provider-consent';
import { importGroups, importLimit, parseProviderReply } from '../../wallet/src/provider-reply';
import { answerJson, answerObject } from './import-answer';
import { releaseImportClipboard } from './import-clipboard';
import { isMemorySettings } from './memory-guide';
import { arrivalKey, tourKey } from './import-checklist';
import { continueImport, importInterruption, interruptImport, type ImportInterruption } from './import-interruption';
import { tabMessage } from './serial-queue';

import { occupiedKey } from './import-progress';

const waitingKey = 'waitingExportsV1';
const choicesKey = 'importTourChoicesV1';
const stepDuration = 5 * 60_000;
const otherDuration = 40 * 60_000;
const asking = ['draft', 'occupied', 'waiting', 'sent'];
type Stage = 'draft' | 'occupied' | 'waiting' | 'sent' | 'unread' | 'example' | 'practice' | 'export';
type TourStep = { site: Site; tab?: number; promptId?: string; conversation?: string; fresh?: boolean };
type Tour = { site: Site; stage: Stage; tab: number; owner: number; language: 'en' | 'de'; expires: number; example?: string;
  interruption?: ImportInterruption; steps?: TourStep[]; restore?: { tab: number; url: string }[]; opened?: number[] };
type Waiting = Partial<Record<Site, { requestedAt: number; arrived?: true }>>;

const store = chrome.storage.local;
const session = chrome.storage.session;
const ownerUrl = (route: string) => chrome.runtime.getURL(`owner.html${route ? '#' + route : ''}`);
const origin = (site: Site) => FIXTURE_ORIGIN ? `${FIXTURE_ORIGIN}/${site}` : providers[site].origin;
const chat = (site: Site) => origin(site) + providers[site].chat;
const validSite = (value: unknown): value is Site => sites.includes(value as Site);
async function storedTour() {
  const { [tourKey]: candidate } = await session.get(tourKey) as { [tourKey]?: Tour };
  return candidate;
}

async function getTour() {
  const tour = await storedTour();
  return tour && (tour.expires > Date.now() || importInterruption(tour, Date.now())) ? tour : undefined;
}

// Waiting for an answer is bounded by the vault lock and the lifetime of the tab, never by model speed.
const deadline = (stage: Stage) => stage === 'sent' ? Number.MAX_SAFE_INTEGER : Date.now() + (asking.includes(stage) ? stepDuration : otherDuration);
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

// Reuse a regular chat only when its isolated script can check the draft before navigating.
async function stepTab(tour: Pick<Tour, 'restore' | 'opened'>, site: Site, owner: chrome.tabs.Tab | undefined, active: boolean) {
  const open = await findAiTab(site, owner?.windowId);
  const at = open?.url && destination(open.url);
  if (open?.id !== undefined && at && !at.hash && providers[site].route.test(at.path)) {
    const known = tour.restore?.some(item => item.tab === open.id) || tour.opened?.includes(open.id);
    return { tab: open.id, restore: known || !open.url ? tour.restore : [...tour.restore ?? [], { tab: open.id, url: open.url }], opened: tour.opened };
  }
  return newChatTab(tour, owner, active);
}

async function newChatTab(tour: Pick<Tour, 'restore' | 'opened'>, owner: chrome.tabs.Tab | undefined, active: boolean) {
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

async function tourMove(tour: Tour, stage: Stage, url: string, active = true) {
  await writeTour(stage === 'draft' ? withStep(tour, { promptId: crypto.randomUUID() }) : tour, stage);
  const same = (await chrome.tabs.get(tour.tab)).url === url;
  await chrome.tabs.update(tour.tab, { url, ...(active && { active: true }) });
  if (same) await chrome.tabs.reload(tour.tab);
  return reply('opened');
}

// A provider may keep a draft only in the open document, so let its content script check before navigating.
async function askInTab(tour: Tour) {
  const tab = await chrome.tabs.get(tour.tab);
  const at = tab.url && destination(tab.url);
  if (!at || at.site !== tour.site || at.hash || !providers[tour.site].route.test(at.path)) return tourMove(tour, 'draft', chat(tour.site));
  await writeTour(withStep(tour, { promptId: crypto.randomUUID() }), 'draft');
  await chrome.tabs.update(tour.tab, { active: true });
  const reached = await tabMessage<{ ok?: boolean }>(tour.tab, { action: 'tour-refresh' }, { frameId: 0 }).catch(() => undefined);
  if (reached?.ok) return reply('opened');
  return freshChat(tour, tab);
}

// Never navigate, restore or close a tab containing the person's own message. A provider may
// mirror the same draft across tabs, so one fresh tab is the limit.
async function freshChat(tour: Tour, tab: chrome.tabs.Tab) {
  if (tour.steps?.find(step => step.site === tour.site)?.fresh) {
    // The AI mirrors the person's unsent message into every new chat. bleib never clears it; the row says why it stopped.
    await chrome.storage.session.set({ [occupiedKey]: tour.site });
    return skipRead({ ...tour, stage: 'occupied' });
  }
  const fresh = await chrome.tabs.create({ url: 'about:blank', windowId: tab.windowId, index: tab.index + 1 });
  if (fresh.id === undefined) return reply('unavailable');
  return tourMove({ ...withStep(tour, { tab: fresh.id, fresh: true }), tab: fresh.id,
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

export async function tourTabClosed(tab: number) {
  const tour = await storedTour();
  if (tour?.owner === tab) { await releaseImportClipboard(); return; }
  if (!tour || tour.tab !== tab || ![...asking, 'unread'].includes(tour.stage)) return;
  await session.remove(tourKey);
  await releaseImportClipboard();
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

async function startRun(sender: chrome.runtime.MessageSender, site: Site, language: Tour['language']) {
  if (await providerTextAccess(site) !== 'allowed') return reply('unavailable');
  await chrome.storage.session.remove(occupiedKey);
  const previous = await getTour();
  if (previous && asking.includes(previous.stage) && !importInterruption(previous, Date.now())) return reply('denied');
  const tabs = await stepTab({}, site, sender.tab, true);
  if (tabs.tab === undefined || sender.tab?.id === undefined) return reply('unavailable');
  await chrome.windows.update(sender.tab.windowId, { focused: true }).catch(() => {});
  if (previous && previous.tab !== tabs.tab) void chrome.tabs.sendMessage(previous.tab, { action: 'tour-suspended' }, { frameId: 0 }).catch(() => {});
  return askInTab({ site, stage: 'draft', tab: tabs.tab, owner: sender.tab.id, language, expires: 0,
    steps: [{ site, tab: tabs.tab }], restore: tabs.restore, opened: tabs.opened });
}

// Serialize starts and terminal actions so two owner tabs cannot send concurrently or commit a late answer after Stop.
let transition = Promise.resolve();
export function handleTour(...args: Parameters<typeof transitionTour>) {
  const run = transition.then(() => transitionTour(...args));
  transition = run.then(() => {}, () => {});
  return run;
}

async function transitionTour(message: Record<string, unknown>, sender: chrome.runtime.MessageSender,
  owner: boolean, panel: boolean, vault: BrowserVault): Promise<Reply> {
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
    await chrome.tabs.create({ url: ownerUrl('download-' + message.site) });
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
    if (action === 'tour-manual' && typeof message.text === 'string') {
      const current = await getTour();
      // A person can paste even when the provider never brings Send back. Don't interrupt a different AI.
      const result = await saveAnswer(message.site, message.text, language, vault, true);
      if (result.state === 'opened' && current?.site === message.site && ['sent', 'unread'].includes(current.stage)) {
        await session.remove(tourKey);
        void chrome.tabs.sendMessage(current.tab, { action: 'tour-refresh' }, { frameId: 0 }).catch(() => {});
      }
      return result;
    }
    if (action === 'tour-start') return startRun(sender, message.site, language);
  }
  // Only a verified switch or a manual confirmation updates the provider's status.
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
    if (here === tour.owner) return ownerStep(tour, message, vault);
    if (!['tour-owner', 'tour-resume', 'tour-retry'].includes(String(action)) || !importInterruption(tour, Date.now())) return reply('denied');
    const previous = await chrome.tabs.get(tour.owner).catch(() => undefined);
    if (previous?.url?.split(/[?#]/u, 1)[0] === ownerUrl('')) return reply('denied');
    const adopted = { ...tour, owner: here };
    await session.set({ [tourKey]: adopted });
    return ownerStep(adopted, message, vault);
  }
  if (importInterruption(tour, Date.now()) || Date.now() >= vault.unlockDeadline()) return reply('stale');
  if (panel || here === undefined || !sender.url || await providerTextAccess(tour.site) !== 'allowed') return reply('denied');
  return pageStep(tour, message, here, sender, vault);
}

async function ownerStep(tour: Tour, message: Record<string, unknown>, vault: BrowserVault): Promise<Reply> {
  const interruption = importInterruption(tour, Date.now());
  if (message.action === 'tour-owner') return { state: 'owner_ok', value: { site: tour.site, stage: tour.stage, interruption } };
  if (message.action === 'tour-resume' && interruption === 'locked') return resumeTour(tour, vault);
  if (message.action === 'tour-retry' && interruption) return retryTour(tour);
  return reply('denied');
}

async function pageStep(tour: Tour, message: Record<string, unknown>, here: number, sender: chrome.runtime.MessageSender, vault: BrowserVault): Promise<Reply> {
  const action = message.action;
  const current = (await chrome.tabs.get(here)).url;
  const route = destination(sender.url!);
  const at = current ? destination(current) : undefined;
  if (!route || !at || route.site !== at.site) return reply('denied');
  if (here !== tour.tab || route.site !== tour.site) return reply('denied');
  const normal = !at.hash && providers[tour.site].route.test(at.path);
  const promptId = promptOf(tour);
  const signIn = /^(?:\/login|\/sign-in|\/auth\/login)\/?$/u.test(at.path);
  if (action === 'tour-status' && (normal || signIn && tour.stage === 'draft' || tour.stage === 'export')) {
    return { state: 'owner_ok', value: { stage: tour.stage, language: tour.language, example: tour.example, promptId,
      conversation: tour.steps?.find(step => step.site === tour.site)?.conversation, expires: tour.expires } };
  }
  if (action === 'tour-sent' && normal && tour.stage === 'waiting' && promptId === message.promptId) {
    return { state: 'owner_ok', value: await writeTour(tour, autoReadReply[tour.site] ? 'sent' : 'unread') };
  }
  if (action === 'tour-send-access' && normal && tour.stage === 'waiting' && promptId === message.promptId) return reply('owner_ok');
  if (action === 'tour-conversation' && autoReadReply[tour.site] && normal && tour.stage === 'sent' && promptId === message.promptId &&
      current === message.href && at.path !== providers[tour.site].chat && !tour.steps?.find(step => step.site === tour.site)?.conversation) {
    await session.set({ [tourKey]: withStep(tour, { conversation: current }) });
    return reply('owner_ok');
  }
  if (normal && promptId && promptId === message.promptId && ['sent', 'unread'].includes(tour.stage)) {
    if (action === 'tour-open-answer' && tour.stage === 'unread') {
      await chrome.tabs.update(tour.owner, { url: ownerUrl('add-answer/' + tour.site), active: true });
      await focusWindowOf(tour.owner);
      return reply('opened');
    }
    if (!autoReadReply[tour.site]) return reply('denied');
    if (action === 'tour-read-access') return reply('owner_ok');
    if (action === 'tour-answer' && validAnswer(message.text, tour.site)) return acceptAnswer(tour, message.text, vault, message.keepTab === true);
    if (action === 'tour-unreadable') return unreadable(tour);
  }
  // Return from an existing practice session to the wallet.
  if (action === 'tour-skip' && ['example', 'practice'].includes(tour.stage)) {
    await session.remove(tourKey);
    await giveBackTabs(tour);
    await chrome.tabs.update(tour.owner, { active: true }).catch(() => {});
    await focusWindowOf(tour.owner);
    return reply('opened');
  }
  if (action === 'tour-skip' && [...asking, 'unread'].includes(tour.stage) && promptId === message.promptId) return skipRead(tour);
  if (action === 'tour-skip' && tour.stage === 'export') {
    await session.remove(tourKey);
    await chrome.tabs.update(tour.owner, { url: ownerUrl(message.next === true ? 'next-ai' : 'tour-skipped'), active: true });
    return reply('opened');
  }
  if ((normal || signIn) && promptId === message.promptId && tour.stage === 'draft') {
    if (action === 'tour-signed-out') {
      await session.remove(tourKey);
      return reply('opened');
    }
    if (action === 'tour-occupied') return freshChat(tour, await chrome.tabs.get(here));
    if (action === 'tour-new-chat' && current === message.href && current !== chat(tour.site)) {
      return { state: 'owner_ok', value: chat(tour.site) };
    }
  }
  if (action === 'tour-drafted' && normal && at.path === providers[tour.site].chat && !new URL(current!).search) {
    // 'waiting': the same question written again after the AI emptied the box before any Send.
    const asking = tour.stage === 'draft' || tour.stage === 'occupied' || tour.stage === 'waiting';
    if (asking && promptId === message.promptId) return { state: 'owner_ok', value: await writeTour(tour, 'waiting') };
    if (tour.stage === 'example') return { state: 'owner_ok', value: await writeTour(tour, 'practice') };
    return reply('stale');
  }
  if (action === 'tour-full' && (normal || signIn) && ['draft', 'occupied', 'waiting', 'sent'].includes(tour.stage)) return requestExport(tour.site, tour.owner, tour.language, tour.tab);
  return reply('denied');
}

async function skipRead(tour: Tour) {
  await session.remove(tourKey);
  // Stop cancels bleib's work. Leave the AI and any draft the person started untouched.
  await chrome.tabs.update(tour.owner, { active: true }).catch(() => {});
  await focusWindowOf(tour.owner);
  return reply('opened');
}

async function unreadable(tour: Tour) {
  await writeTour(tour, 'unread');
  return reply('unreadable');
}

function validAnswer(text: unknown, site: Site): text is string {
  return typeof text === 'string' && text.length <= importLimit && answerObject(text, site);
}

async function saveAnswer(site: Site, answer: string, language: Tour['language'], vault: BrowserVault, pasted = false): Promise<Reply> {
  if (answer.length > importLimit) return reply('invalid');
  const structured = pasted ? answerJson(answer) : answer;
  if (structured && !answerObject(structured, site)) return reply('invalid');
  let parsed;
  try { parsed = parseProviderReply(structured ?? answer, language, { jsonOnly: Boolean(structured) }); }
  catch { return reply('invalid'); }
  // An unsupported object in a nonempty array is not a declaration that the AI knows nothing.
  const data = structured && JSON.parse(structured);
  const empty = data && !parsed.facts.length && data.source === site && (data.version === 1 || data.version === 2) &&
    importGroups.every(group => data[group].length === 0);
  if (!parsed.facts.length && !empty) return reply('invalid');
  const arrival = empty ? { saved: 0, review: 0, known: 0 } : await saveArrival(vault, providers[site].name, parsed);
  if (!arrival) return reply('owner_locked');
  if (!empty && !arrival.saved && !arrival.review && !arrival.known) return reply('invalid');
  const key = arrivalKey(site);
  const previous = (await store.get(key))[key] as { last?: { count: number; at: number } } | undefined;
  const result = { ...arrival, empty: Boolean(empty), at: Date.now() };
  // Preserve the last actual addition across repeated, duplicate-only answers.
  await store.set({ [key]: { ...result, last: arrival.saved ? { count: arrival.saved, at: result.at } : previous?.last } });
  return { state: 'opened', value: result };
}

async function acceptAnswer(tour: Tour, answer: string, vault: BrowserVault, keepTab = true) {
  const result = await saveAnswer(tour.site, answer, tour.language, vault);
  if (result.state === 'invalid') return unreadable(tour);
  if (result.state !== 'opened') return result;
  await session.remove(tourKey);
  const owner = await chrome.tabs.get(tour.owner).catch(() => undefined);
  if (owner?.url?.split(/[?#]/u, 1)[0] === ownerUrl('')) {
    await chrome.tabs.update(tour.owner, { url: ownerUrl('import-done'), active: true });
    await focusWindowOf(tour.owner);
  }
  if (!keepTab) await giveBackTabs(tour);
  return result;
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
        .catch(() => undefined) as Promise<{ answer?: unknown; waiting?: boolean; working?: boolean } | undefined>,
      new Promise<undefined>(resolve => { timer = setTimeout(resolve, 4500); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function resumeTour(tour: Tour, vault: BrowserVault) {
  const until = vault.unlockDeadline();
  const step = tour.steps?.find(item => item.site === tour.site);
  const result = await probeStep(step, until, tour.language);
  if (Date.now() >= vault.unlockDeadline()) return reply('owner_locked');
  const resumed = continueImport(tour, deadline(tour.stage));
  if (validAnswer(result?.answer, tour.site)) return acceptAnswer(resumed, result.answer, vault);
  if (result?.working || tour.stage === 'waiting' && result?.waiting) {
    await writeTour(resumed, result.working ? 'sent' : 'waiting');
    void chrome.tabs.sendMessage(tour.tab, { action: 'tour-refresh' }, { frameId: 0 }).catch(() => {});
    return reply('opened');
  }
  await session.set({ [tourKey]: { ...tour, interruption: 'ask-again' } });
  return reply('owner_ok');
}

async function retryTour(tour: Tour) {
  if (await providerTextAccess(tour.site) !== 'allowed') return reply('unavailable');
  const current = await chrome.tabs.get(tour.tab).catch(() => undefined);
  const tabSite = current?.url ? destination(current.url)?.site : undefined;
  const tabs = tabSite === tour.site ? { tab: tour.tab, restore: tour.restore, opened: tour.opened }
    : await stepTab(tour, tour.site, await chrome.tabs.get(tour.owner).catch(() => undefined), true);
  if (tabs.tab === undefined) return reply('unavailable');
  const next = withStep(continueImport(tour, deadline('draft')), { tab: tabs.tab, conversation: undefined });
  return askInTab({ ...next, ...tabs, tab: tabs.tab });
}

const withStep = (tour: Tour, change: Partial<TourStep>): Tour =>
  ({ ...tour, steps: tour.steps?.map(item => item.site === tour.site ? { ...item, ...change } : item) });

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
