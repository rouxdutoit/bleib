import { kinds } from '../../wallet/src/domain';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import type { Reply, SuggestedPill } from './messages';
import { providers, sites, type Site } from './providers';
import { policyArea } from './policy-mirror';

// L4: the ask's "Not on this site" and "Don't suggest this kind" stick until the person undoes them in Settings.
// Both only quiet bleib's suggestions; the before-you-send check keeps protecting every site.

export const askPreferencesKey = 'askPreferencesV1';
const askCategories: readonly string[] = [...kinds.filter(kind => kind !== 'working-rules'), 'food', 'travel'];
type SiteExclusion = { host: string; site: Site; at: number };
type KindExclusion = { kind: string; at: number };
export type AskPreferences = { hosts: SiteExclusion[]; kinds: KindExclusion[]; tabAdds: boolean; askBeforeAdding: boolean };
export type AskPreferenceChange =
  | { type: 'not-on-site'; site: Site } | { type: 'restore-site'; host: string }
  | { type: 'not-this-kind'; kind: string } | { type: 'restore-kind'; kind: string }
  | { type: 'tab-adds' | 'ask-before-adding'; enabled: boolean };
type Area = { get(key: string): Promise<Record<string, unknown>>; set(values: Record<string, unknown>): Promise<void> };

const providerHost = (site: Site) => new URL(providers[site].origin).host;
const time = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : 0;

// Stored values are checked, so a damaged entry can only fall back to the defaults.
export function readAskPreferences(value: unknown): AskPreferences {
  const stored = value && typeof value === 'object' ? value as Partial<Record<keyof AskPreferences, unknown>> : {};
  const list = (items: unknown) => Array.isArray(items) ? items.filter(item => item && typeof item === 'object') as Record<string, unknown>[] : [];
  const hosts = list(stored.hosts).flatMap(item => sites.includes(item.site as Site) && item.host === providerHost(item.site as Site)
    ? [{ host: item.host as string, site: item.site as Site, at: time(item.at) }] : []);
  const excluded = list(stored.kinds).flatMap(item => askCategories.includes(item.kind as string) ? [{ kind: item.kind as string, at: time(item.at) }] : []);
  return { hosts: unique(hosts, item => item.host), kinds: unique(excluded, item => item.kind), tabAdds: stored.tabAdds !== false, askBeforeAdding: stored.askBeforeAdding === true };
}

function unique<T>(items: T[], key: (item: T) => string) {
  return [...new Map(items.map(item => [key(item), item])).values()];
}

function applyAskPreference(current: AskPreferences, change: AskPreferenceChange, now: number): AskPreferences | undefined {
  switch (change.type) {
    case 'not-on-site':
      if (!sites.includes(change.site)) return;
      return { ...current, hosts: unique([...current.hosts, { host: providerHost(change.site), site: change.site, at: now }], item => item.host) };
    case 'restore-site': return { ...current, hosts: current.hosts.filter(item => item.host !== change.host) };
    case 'not-this-kind':
      if (!askCategories.includes(change.kind)) return;
      return { ...current, kinds: unique([...current.kinds, { kind: change.kind, at: now }], item => item.kind) };
    case 'restore-kind': return { ...current, kinds: current.kinds.filter(item => item.kind !== change.kind) };
    case 'tab-adds': return { ...current, tabAdds: change.enabled };
    case 'ask-before-adding': return { ...current, askBeforeAdding: change.enabled };
  }
}

// The extension's own copy decides (policy-mirror.ts); open AI tabs read the storage.local mirror.
export async function loadAskPreferences(area: Area = policyArea) {
  return readAskPreferences((await area.get(askPreferencesKey))[askPreferencesKey]);
}

let changes: Promise<unknown> = Promise.resolve();
export function changeAskPreferences(change: AskPreferenceChange, area: Area = policyArea, now = Date.now()) {
  const operation = changes.then(async () => {
    const next = applyAskPreference(await loadAskPreferences(area), change, now);
    if (next) await area.set({ [askPreferencesKey]: next });
    return next;
  });
  changes = operation.catch(() => {});
  return operation;
}

export const quietOnSite = (preferences: AskPreferences, site: Site) => preferences.hosts.some(item => item.host === providerHost(site));

// The category a suggested detail is filed under, as the wallet's library shows it. Private details carry no kind
// to the page, so they keep asking every time.
export function pillCategory(pill: SuggestedPill) {
  if (pill.privateDetail || !pill.kind || !(kinds as readonly string[]).includes(pill.kind)) return;
  return memoryCategory({ kind: pill.kind as (typeof kinds)[number], title: pill.detail ?? '', slot: pill.slot });
}

// The ask's "Don't Suggest {Kind}" names the category each detail is filed under, worked out here so the page
// never needs the wallet's classifier.
export function withCategories(result: Reply): Reply {
  if (result.state !== 'suggested' || !result.pills) return result;
  return { ...result, pills: result.pills.map(pill => {
    const category = pillCategory(pill);
    return category && !pill.privateDetail ? { ...pill, category } : pill;
  }) };
}

// Removes suggestions of excluded kinds, automatic ones included. An ask left empty becomes no match.
export function withoutExcludedKinds(result: Reply, preferences: AskPreferences): Reply {
  if (result.state !== 'suggested' || !result.pills || !preferences.kinds.length) return result;
  const excluded = new Set(preferences.kinds.map(item => item.kind));
  const pills = result.pills.filter(pill => !excluded.has(pillCategory(pill) ?? ''));
  if (pills.length === result.pills.length) return result;
  if (!pills.length) return { state: 'no_match' };
  const kept = new Set(pills.map(pill => pill.index));
  const automaticIndices = result.automaticIndices?.filter(index => kept.has(index));
  return { ...result, pills, automaticIndices, automatic: Boolean(automaticIndices?.length) };
}

// Settings lists both kinds of exclusion, newest first, each with the change that undoes it.
export function askExclusions(preferences: AskPreferences) {
  return [
    ...preferences.hosts.map(item => ({ type: 'site' as const, id: item.host, site: item.site, at: item.at,
      undo: { type: 'restore-site', host: item.host } satisfies AskPreferenceChange })),
    ...preferences.kinds.map(item => ({ type: 'kind' as const, id: item.kind, at: item.at,
      undo: { type: 'restore-kind', kind: item.kind } satisfies AskPreferenceChange })),
  ].sort((a, b) => b.at - a.at);
}

export function parseAskPreferenceChange(value: unknown): AskPreferenceChange | undefined {
  if (!value || typeof value !== 'object') return;
  const change = value as Record<string, unknown>;
  switch (change.type) {
    case 'not-on-site': return sites.includes(change.site as Site) ? { type: 'not-on-site', site: change.site as Site } : undefined;
    case 'restore-site':
      return sites.some(site => providerHost(site) === change.host) ? { type: 'restore-site', host: change.host as string } : undefined;
    case 'not-this-kind':
    case 'restore-kind':
      return askCategories.includes(change.kind as string) ? { type: change.type, kind: change.kind as string } : undefined;
    case 'ask-before-adding':
    case 'tab-adds': return typeof change.enabled === 'boolean' ? { type: change.type, enabled: change.enabled } : undefined;
  }
}

// Settings (owner window and options page) read the list and undo or change one preference at a time.
export async function askPreferenceReply(message: Record<string, unknown>, ownerWindow = true): Promise<Reply> {
  if (message.action === 'ask-preference-change') {
    const change = parseAskPreferenceChange(message.change);
    if (!change || change.type === 'ask-before-adding' && !change.enabled && !ownerWindow ||
        !await changeAskPreferences(change)) return { state: 'invalid' };
  }
  const preferences = await loadAskPreferences();
  return { state: 'ready', value: { exclusions: askExclusions(preferences), tabAdds: preferences.tabAdds, askBeforeAdding: preferences.askBeforeAdding } };
}

// The ask itself may add or undo an exclusion only for its own site, and any kind.
export async function askExclusionFromChat(site: Site, value: unknown): Promise<Reply> {
  const change = parseAskPreferenceChange(value);
  const own = change?.type === 'not-on-site' ? change.site === site : change?.type === 'restore-site' ? change.host === providerHost(site)
    : change?.type === 'not-this-kind' || change?.type === 'restore-kind' || change?.type === 'ask-before-adding' && change.enabled;
  if (!change || !own || !await changeAskPreferences(change)) return { state: 'invalid' };
  const undo: AskPreferenceChange | undefined = change.type === 'not-on-site' ? { type: 'restore-site', host: providerHost(site) }
    : change.type === 'not-this-kind' ? { type: 'restore-kind', kind: change.kind } : undefined;
  return { state: 'updated', value: { undo } };
}
