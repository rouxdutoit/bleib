import type { Reply } from './messages';
import { chatSessionPresent, destination, type Site } from './providers';

// L3: what bleib is doing on one AI tab, for the quiet status mark at the composer and for the popup.
export const tabStatuses = ['active', 'paused-on-site', 'needs-access', 'disconnected', 'page-changed', 'locked'] as const;
export type TabStatus = (typeof tabStatuses)[number];

export type TabStatusInput = {
  // providerTextAccess for the tab's site: 'allowed', 'quiet' (paused in Settings) or 'consent_required'.
  access: string;
  // The person chose "Not on this site" from the ask.
  notOnSite: boolean;
  // The content script found exactly one composer on a chat route; undefined until it has looked.
  recognised?: boolean;
  unlocked: boolean;
  // The person disconnected this AI for the tab's account in Settings → AIs and Tools. Known only while unlocked.
  disconnected?: boolean;
};

// One status at a time, in the order the person can act on it: access first (nothing works without it), then a
// disconnected account (Turn On reconnects it), their own pause, then a page bleib no longer recognises (unlocking
// would not help), then the lock.
export function tabStatus({ access, notOnSite, recognised, unlocked, disconnected }: TabStatusInput): TabStatus {
  if (access !== 'allowed' && access !== 'quiet') return 'needs-access';
  if (unlocked && disconnected) return 'disconnected';
  if (access === 'quiet' || notOnSite) return 'paused-on-site';
  if (recognised === false) return 'page-changed';
  return unlocked ? 'active' : 'locked';
}

// The page report a tab's content script last sent, kept for the life of the tab in session storage.
export type PageReport = { site: Site; href: string; recognised: boolean; at: number };
export const pageReportKey = (tab: number) => `tab-page:${tab}`;
// The latest recognition per AI, kept across sessions for the setup check.
export const recognitionKey = 'pageRecognitionV1';
export type Recognition = Partial<Record<Site, { recognised: boolean; at: number }>>;

// A composer can vanish for a moment while a provider re-renders or opens a dialog. Only a page that stays
// unrecognised this long counts as changed.
const pageChangedAfter = 3000;

// Content-side reporter: one message when recognition settles or changes, never one per mutation or keystroke.
export function pageReporter(send: (recognised: boolean) => void, delay = pageChangedAfter,
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'> = globalThis) {
  let reported: boolean | undefined;
  let pending: ReturnType<typeof setTimeout> | undefined;
  return {
    observe(recognised: boolean) {
      if (recognised) {
        timers.clearTimeout(pending);
        pending = undefined;
        if (reported !== true) { reported = true; send(true); }
      } else if (reported !== false && pending === undefined) {
        pending = timers.setTimeout(() => { pending = undefined; reported = false; send(false); }, delay);
      }
    },
    stop() { timers.clearTimeout(pending); },
  };
}

const isTabStatus = (value: unknown): value is TabStatus => tabStatuses.includes(value as TabStatus);

// Content side: reports recognition through `request`, and hears the worker's pushes when lock, access or the
// person's preferences change. `changed` receives each new status.
export function watchTabStatus(signal: AbortSignal, request: (action: string, values?: Record<string, unknown>) => Promise<Reply>,
  changed: (status: TabStatus) => void) {
  let current: TabStatus | undefined;
  const take = (value: unknown) => {
    if (signal.aborted || !isTabStatus(value) || value === current) return;
    current = value;
    changed(value);
  };
  // Whether the page shows its own account control goes with each report, for Bring your memories' Signed In.
  const account = () => { const site = destination(location.href)?.site; return Boolean(site && chatSessionPresent(site)); };
  const reporter = pageReporter(recognised => { void request('page-state', { recognised, account: account() }).then(result => take(result.value)); });
  const refresh = () => request('tab-status').then(result => take(result.value));
  // A push without a status asks the tab to look again with its own account, which only the tab knows.
  const listener = (message: { action?: unknown; status?: unknown }, sender: chrome.runtime.MessageSender) => {
    if (sender.id !== chrome.runtime.id || sender.tab || message?.action !== 'tab-status') return;
    if (message.status === undefined) void refresh();
    else take(message.status);
  };
  chrome.runtime.onMessage.addListener(listener);
  signal.addEventListener('abort', () => { reporter.stop(); chrome.runtime.onMessage.removeListener(listener); }, { once: true });
  // The account control can appear a moment after the chat box: a recognised page reports again when it does.
  let reportedAccount: boolean | undefined;
  const observe = (recognised: boolean) => {
    reporter.observe(recognised);
    if (!recognised) return;
    const now = account();
    if (reportedAccount !== undefined && now !== reportedAccount) void request('page-state', { recognised: true, account: now }).then(result => take(result.value));
    reportedAccount = now;
  };
  return { observe, current: () => current, refresh };
}
