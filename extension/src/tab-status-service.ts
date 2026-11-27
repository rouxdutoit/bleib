import { loadAskPreferences, quietOnSite } from './ask-preferences';
import { providerTextAccess } from './provider-consent';
import { destination, type Site } from './providers';
import { pageReportKey, recognitionKey, tabStatus, type PageReport, type Recognition, type TabStatus } from './tab-status';

// L3, worker side: keeps each AI tab's last page report and works out its status on request.
const session = () => chrome.storage.session;

export async function recordPage(tab: number, site: Site, href: string, recognised: boolean) {
  const recognition = ((await chrome.storage.local.get(recognitionKey))[recognitionKey] ?? {}) as Recognition;
  await Promise.all([
    session().set({ [pageReportKey(tab)]: { site, href, recognised, at: Date.now() } satisfies PageReport }),
    chrome.storage.local.set({ [recognitionKey]: { ...recognition, [site]: { recognised, at: Date.now() } } }),
  ]);
}

export async function statusFor(tab: number, href: string, unlocked: boolean): Promise<{ site: Site; status: TabStatus } | undefined> {
  const site = destination(href)?.site;
  if (!site) return;
  const key = pageReportKey(tab);
  const [access, preferences, stored] = await Promise.all([providerTextAccess(site), loadAskPreferences(), session().get(key)]);
  const report = stored[key] as PageReport | undefined;
  const recognised = report?.site === site && report.href === href ? report.recognised : undefined;
  return { site, status: tabStatus({ access, notOnSite: quietOnSite(preferences, site), recognised, unlocked }) };
}

export async function forgetTab(tab: number) {
  await session().remove(pageReportKey(tab));
}

// Tells every reporting AI tab its status after a change it cannot see itself (lock, access, preferences).
export async function pushStatuses(unlocked: boolean) {
  const reports = Object.entries(await session().get()).filter(([key]) => key.startsWith('tab-page:'));
  await Promise.all(reports.map(async ([key]) => {
    const tab = Number(key.slice('tab-page:'.length));
    const current = await chrome.tabs.get(tab).catch(() => undefined);
    if (!current?.url || current.incognito) return forgetTab(tab);
    const result = await statusFor(tab, current.url, unlocked);
    if (result) await chrome.tabs.sendMessage(tab, { action: 'tab-status', status: result.status }, { frameId: 0 }).catch(() => {});
  }));
}
