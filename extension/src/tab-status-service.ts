import { loadAskPreferences, quietOnSite } from './ask-preferences';
import { providerTextAccess } from './provider-consent';
import { destination, type Site } from './providers';
import { pageReportKey, recognitionKey, tabStatus, type PageReport, type Recognition, type TabStatus } from './tab-status';
import { tabMessage } from './serial-queue';

// L3, worker side: keeps each AI tab's last page report and works out its status on request.
const session = () => chrome.storage.session;

export async function recordPage(tab: number, site: Site, href: string, recognised: boolean) {
  const recognition = ((await chrome.storage.local.get(recognitionKey))[recognitionKey] ?? {}) as Recognition;
  await Promise.all([
    session().set({ [pageReportKey(tab)]: { site, href, recognised, at: Date.now() } satisfies PageReport }),
    chrome.storage.local.set({ [recognitionKey]: { ...recognition, [site]: { recognised, at: Date.now() } } }),
  ]);
}

const disconnectedKey = (tab: number) => `tab-disconnected:${tab}`;

// Only a request from the tab knows its account, so `check` runs there and is remembered for the tab; the popup
// and pushes read what the tab last found.
export async function statusFor(tab: number, href: string, unlocked: boolean,
  check?: (site: Site) => Promise<boolean>): Promise<{ site: Site; status: TabStatus } | undefined> {
  const site = destination(href)?.site;
  if (!site) return;
  const key = pageReportKey(tab);
  const [access, preferences, stored] = await Promise.all([providerTextAccess(site), loadAskPreferences(),
    session().get([key, disconnectedKey(tab)])]);
  let disconnected = stored[disconnectedKey(tab)] === site;
  if (unlocked && check) {
    disconnected = await check(site);
    await (disconnected ? session().set({ [disconnectedKey(tab)]: site }) : session().remove(disconnectedKey(tab)));
  }
  const report = stored[key] as PageReport | undefined;
  const recognised = report?.site === site && report.href === href ? report.recognised : undefined;
  return { site, status: tabStatus({ access, notOnSite: quietOnSite(preferences, site), recognised, unlocked, disconnected }) };
}

// The tab's own state on the toolbar badge. With nothing to show, null (not '') hands the tab back to the global badge,
// so the pending-approval dot (mcp-bridge.ts) stays on AI tabs too; Chrome and Firefox both take null for a tab.
export const tabBadgeText = (status: TabStatus | undefined) => status === 'page-changed' ? '!' : status === 'paused-on-site' ? 'Ⅱ' : null;

export async function paintTabBadge(tab: number, href: string, unlocked: boolean) {
  const result = await statusFor(tab, href, unlocked);
  // @types/chrome leaves null out of action.BadgeTextDetails although the API documents it for a tab.
  const details = { tabId: tab, text: tabBadgeText(result?.status) } as unknown as chrome.action.BadgeTextDetails;
  await chrome.action?.setBadgeText(details).catch(() => {});
}

export async function forgetTab(tab: number) {
  await session().remove([pageReportKey(tab), disconnectedKey(tab)]);
}

// Tells every reporting AI tab its status after a change it cannot see itself (lock, access, preferences).
export async function pushStatuses(unlocked: boolean) {
  const reports = Object.entries(await session().get()).filter(([key]) => key.startsWith('tab-page:'));
  await Promise.all(reports.map(async ([key]) => {
    const tab = Number(key.slice('tab-page:'.length));
    const current = await chrome.tabs.get(tab).catch(() => undefined);
    if (!current?.url || current.incognito) return forgetTab(tab);
    const result = await statusFor(tab, current.url, unlocked);
    // Disconnecting or reconnecting in bleib changes the tab's account, which only the tab can check: it asks again.
    const status = result?.status === 'active' || result?.status === 'disconnected' ? undefined : result?.status;
    void paintTabBadge(tab, current.url, unlocked);
    if (result) await tabMessage(tab, { action: 'tab-status', status }, { frameId: 0 }).catch(() => {});
  }));
}
