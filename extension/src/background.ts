import { erasePending, erasePendingKey } from './erase-state';
import { secretLine } from '../../wallet/src/draft-secrets';
import { vaultWriter } from './vault-store';
import { installationReply } from './site-installation';
import { ComposerReleases } from './composer-release';
import { appConnectionsKey } from './mcp-command';
import { McpBridge } from './mcp-bridge';
import { clearRestoredDraft, dismissRestoredDraft, restoredDraftKey, restoredOffer } from './restored-draft';
import { draftExceptions, draftExceptionsKey } from './draft-exceptions';
import { learningDraftLimit } from '../../wallet/src/rule-learning';
import { isBackupAlarm, scheduledBackup, startBackupAlarm } from './folder-backup';
import { browserCommand } from '../../wallet/src/browser-memory';
import { runBrowserCore } from '../../wallet/src/browser-route';
import { browserSearchQuery } from '../../wallet/src/browser-search';
import { UserError } from '../../wallet/src/domain';
import { relevance } from '../../wallet/src/local-memory';
import { sha256 } from '../../wallet/src/primitives';
import type { ChatScope } from './chat-scope';
import { fromExtension, reply, type Binding, type Reply } from './messages';
import { grantSite, injectAfterUpdate, providerPermissionsChanged, providerTextAccess, sitePattern, syncProviderScripts } from './provider-consent';
import { passkeyOriginPermission } from './passkey-rp';
import { syncSiteMarker } from './site-marker-registration';
import { destination, providers, sites, sites as sitesList, type Site } from './providers';
import { withProofDerivation } from './vault-crypto';
import { VaultOwner } from './vault-owner';
import { deriveInWorker, proofChannel, type DeriveKey } from './vault-proof';
import { serveProof } from './vault-proof-port';
import { isMemorySettings, memorySettingsUrl } from './memory-guide';
import { releaseImportClipboard } from './import-clipboard';
import { handleTour, openAiTab, pauseImportTour, watchExport, tourTabClosed } from './import-tour-state';
import { askExclusionFromChat, askPreferenceReply, askPreferencesKey, loadAskPreferences, quietOnSite, withCategories, withoutExcludedKinds } from './ask-preferences';
import { ownerUndo, recentChatSaves } from './recent-chat-saves';
import { forgetTab, pushStatuses, recordPage, statusFor, paintTabBadge } from './tab-status-service';
import { setupCheck } from './setup-check-service';
import { skillReply } from './skill-service';
import { runSetupFix } from './setup-check';
import { recordInstall, whatsNewReply } from './whats-new';
import { BrowserVault, memoryStorage, renewProviderScope } from './vault-session';
import { lockAlarm, scheduleLock } from './lock-alarm';
import { placeRoute } from './bleib-places';
import { sentFact } from './detect';
import { adoptMirrored, policyArea, restoreMirror } from './policy-mirror';
import { privateAsks, type AskWords } from './private-ask-service';
import { languageKey as chatLanguageKey } from './copy';

const life = 10 * 60_000;
const receiptLife = 3 * 60 * 60_000;
const identifier = /^[0-9a-f-]{36}$/u;
const token = /^[A-Za-z0-9_-]{43}$/u;
const storage = chrome.storage.local;
const vault = new BrowserVault(() => invalidateReleases(), pauseImportTour, resumeChatSaves);
const owner = new VaultOwner(vault);
type Target = ChatScope & { tab: number; site: Site; container?: string; documentId?: string };
// `pending`: the profile control may arrive after load. `before` is the tab's earlier account.
type TabAccount = { document: string; marker?: string; blocked: boolean; pending?: boolean; before?: string };
type Ticket = { key: string; expires: number; draft?: string; afterAutomatic?: string[]; approval?: string; privateSave?: string; receipt?: true; defaultAutomatic?: true };
const tickets = new Map<string, Ticket>();
let releaseGeneration = 0;
const composerReleases = new ComposerReleases();
const mcp = new McpBridge(vault, serialize, () => releaseGeneration);

const targetKey = ({ tab, href, document, recipient, documentId, container }: Target) =>
  JSON.stringify([tab, href, document, recipient, documentId, container]);

// One record per tab and AI: going to another AI in the same tab and back keeps that AI's account
// judged on its own, so Always Add isn't lost for the life of the tab; a switch of account on one AI still blocks it.
const tabAccountKey = (tab: number, site: Site) => `tab-account:${tab}:${site}`;
const accountMarker = ({ site, recipient, container }: Target) => recipient && sha256(JSON.stringify([site, recipient, container]));

async function tabAccount(target: Target) {
  const key = tabAccountKey(target.tab, target.site);
  return (await memoryStorage.get(key))[key] as TabAccount | undefined;
}

async function trackTabAccount(target: Target, message: Record<string, unknown>) {
  const key = tabAccountKey(target.tab, target.site);
  const prior = await tabAccount(target);
  if (message.action === 'account-changed') {
    if (prior?.document === target.document && (!prior.blocked || prior.pending)) await memoryStorage.set({ [key]: { ...prior, blocked: true, pending: false } });
    return reply('ready');
  }
  const marker = accountMarker(target);
  // Settling only ever binds the page's first account: never one the page changed to, never a second answer.
  if (message.action === 'account-settled') {
    if (prior?.document !== target.document || !prior.pending || !marker || message.eligible !== true ||
        prior.before !== undefined && prior.before !== marker) return reply('ask_account');
    await memoryStorage.set({ [key]: { document: target.document, marker, blocked: false } satisfies TabAccount });
    return reply('stable_account');
  }
  if (prior?.document === target.document) return reply(prior.pending ? 'pending_account' : prior.blocked ? 'ask_account' : 'stable_account');
  const same = marker !== undefined && marker === prior?.marker;
  const blocked = !marker || message.eligible !== true || Boolean(prior && (!same || prior.blocked && message.reload !== true));
  const pending = !marker && message.watching === true && target.site === 'chatgpt' && !prior?.blocked;
  await memoryStorage.set({ [key]: { document: target.document, marker, blocked,
    ...(pending && { pending, before: prior?.marker }) } satisfies TabAccount });
  return reply(pending ? 'pending_account' : blocked ? 'ask_account' : 'stable_account');
}

async function stableTabAccount(target: Target) {
  const saved = await tabAccount(target);
  return saved?.document === target.document && !saved.blocked && saved.marker === accountMarker(target);
}

async function walletRequest(request: Record<string, unknown>, target: Pick<Target, 'site' | 'recipient' | 'container'>): Promise<Reply> {
  const access = await providerTextAccess(target.site);
  if (access !== 'allowed') return reply(access);
  const result = await vault.credential(target.site, target.recipient, target.container);
  if (!('wallet' in result) || !result.wallet) return reply(result.state);
  const { wallet, credential, generation } = result;
  const requestScope = typeof request.requestScope === 'string' ? sha256(generation + request.requestScope) : undefined;
  const parsed = browserCommand.safeParse({ ...request, ...(requestScope && { requestScope }), site: target.site, credential });
  if (!parsed.success || !('site' in parsed.data)) return reply('invalid');
  return runBrowserCore(wallet, parsed.data);
}

async function walletSearch(query: string, target: Target): Promise<Reply> {
  const access = await providerTextAccess(target.site);
  if (access !== 'allowed') return reply(access);
  const result = await vault.credential(target.site, target.recipient, target.container);
  if (!('wallet' in result) || !result.wallet) return reply(result.state);
  return result.wallet.searchBrowser(result.credential, target.site, query);
}

// One bleib window, as with Passwords: bring an open owner tab forward instead of adding another.
async function ownerTab() {
  if (!chrome.runtime.getContexts) return;
  const contexts = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB] }).catch(() => []);
  return contexts.find(context => context.tabId >= 0 && context.documentUrl?.split('#')[0] === chrome.runtime.getURL('owner.html') &&
    !context.incognito);
}

async function openWallet(section = '', id?: string) {
  if (id && (!identifier.test(id) || !['approvals', 'receipt'].includes(section))) return reply('invalid');
  const url = chrome.runtime.getURL('owner.html' + (section ? `#${section}${id ? '/' + id : ''}` : ''));
  const open = await ownerTab();
  if (!open) {
    await chrome.tabs.create({ url });
    return reply('opened');
  }
  await chrome.tabs.update(open.tabId, { active: true, ...(open.documentUrl !== url && { url }) });
  await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
  return reply('opened');
}

// A tip or status line takes the person to the exact place it names, in one click.
function openPlace(place: unknown) {
  const route = placeRoute(place);
  return route ? openWallet(route) : reply('invalid');
}

// Unlock from chat opens a small unlock window, then returns to the chat so its ask runs again.
const unlockReturnKey = 'unlockReturn';
type UnlockReturn = { tab: number; window?: number; owner?: number; request?: string };

async function unlockFromChat(target: Target) {
  if (await vault.ready()) return reply('ready');
  const saved = (await memoryStorage.get(unlockReturnKey))[unlockReturnKey] as UnlockReturn | undefined;
  const existing = saved?.window !== undefined && await chrome.windows.get(saved.window).catch(() => undefined);
  if (existing && existing.id !== undefined) {
    await memoryStorage.set({ [unlockReturnKey]: { tab: target.tab, window: existing.id } satisfies UnlockReturn });
    await chrome.windows.update(existing.id, { focused: true });
    return reply('opened');
  }
  // One bleib window, as with Passwords (0.9.11 P2): a bleib window already open shows its own lock screen, and bleib
  // returns to the chat from there, leaving that window open.
  const open = await ownerTab();
  if (open) {
    await chrome.tabs.update(open.tabId, { active: true });
    await chrome.windows.update(open.windowId, { focused: true }).catch(() => {});
    // Wake just this lock card without changing its destination. A retry in the same chat needs a fresh event.
    await memoryStorage.set({ [unlockReturnKey]: { tab: target.tab, owner: open.tabId, request: crypto.randomUUID() } satisfies UnlockReturn });
    return reply('opened');
  }
  const created = await chrome.windows.create({ url: chrome.runtime.getURL(`owner.html#unlock/${target.site}`), type: 'popup',
    ...await centredOnChat(target.tab, unlockWindow) });
  await memoryStorage.set({ [unlockReturnKey]: { tab: target.tab, window: created?.id } satisfies UnlockReturn });
  return reply('opened');
}

// The unlock window is only the lock panel, as small as AutoFill's Touch ID prompt, centred on the chat it came from.
// Chrome and Firefox both size popup windows from their outer frame.
const unlockWindow = { width: 400, height: 340 };
async function centredOnChat(tab: number, size: { width: number; height: number }) {
  const chat = await chrome.tabs.get(tab).then(({ windowId }) => chrome.windows.get(windowId)).catch(() => undefined);
  if (chat?.left === undefined || chat.top === undefined || !chat.width || !chat.height) return size;
  return { ...size, left: Math.round(chat.left + (chat.width - size.width) / 2), top: Math.round(chat.top + (chat.height - size.height) / 2) };
}

async function returnAfterUnlock() {
  const saved = (await memoryStorage.get(unlockReturnKey))[unlockReturnKey] as UnlockReturn | undefined;
  if (!saved || !await vault.ready()) return;
  await memoryStorage.remove(unlockReturnKey);
  if (saved.window !== undefined) await chrome.windows.remove(saved.window).catch(() => {});
  const tab = await chrome.tabs.get(saved.tab).catch(() => undefined);
  if (!tab?.id) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  void chrome.tabs.sendMessage(tab.id, { action: 'vault-unlocked' }, { frameId: 0 }).catch(() => {});
}

// Review in Your bleib from a chat: once the person decides, bleib returns to that chat, which adds the detail by itself.
const approvalReturnKey = 'approvalReturn';
type Waiting = { tab: number; id: string };
// `queue`: requests from other chats that came while this window was open. They wait their turn instead of replacing it,
// so no chat is left waiting with no window.
type ApprovalReturn = Waiting & { window?: number; queue?: Waiting[] };
// A Private detail is approved in place: Add opens a small window, centred on the chat, with the
// exact text and the device's own verification (the passkey starts at once), and it closes back to the chat.
const approveWindow = { width: 440, height: 460 };
async function approveFromChat(target: Target, id: string) {
  const saved = (await memoryStorage.get(approvalReturnKey))[approvalReturnKey] as ApprovalReturn | undefined;
  const open = saved?.window !== undefined && await chrome.windows.get(saved.window).catch(() => undefined);
  if (open && open.id !== undefined && saved) {
    if (saved.id !== id) {
      const queue = [...(saved.queue ?? []).filter(item => item.id !== id), { tab: target.tab, id }];
      await memoryStorage.set({ [approvalReturnKey]: { ...saved, queue } satisfies ApprovalReturn });
    }
    await chrome.windows.update(open.id, { focused: true });
    return reply('opened');
  }
  await openApproval({ tab: target.tab, id }, saved?.queue?.filter(item => item.id !== id) ?? [], false);
  return reply('opened');
}

// A window that opens after another was decided starts nothing by itself: the person sees whose request it is first.
async function openApproval(next: Waiting, queue: Waiting[], waited: boolean) {
  const created = await chrome.windows.create({ url: chrome.runtime.getURL(`owner.html#approve/${next.id}${waited ? '/next' : ''}`), type: 'popup',
    ...await centredOnChat(next.tab, approveWindow) });
  await memoryStorage.set({ [approvalReturnKey]: { ...next, window: created?.id, queue } satisfies ApprovalReturn });
}

// The next request still waiting, once the window before it is gone.
async function nextApproval(queue: Waiting[]) {
  const wallet = await vault.ready();
  const pending = wallet ? new Set((await wallet.approvals()).map(item => item.id)) : new Set<string>();
  const [next, ...rest] = queue.filter(item => pending.has(item.id));
  if (next) await openApproval(next, rest, true);
}

// Report a Page Change opens bleib's own small window (founder): what happened, the details, Copy. It never
// fails and sends nothing anywhere.
const reportWindow = { width: 460, height: 560 };
async function openReport(sites: unknown, step: unknown, tab?: number) {
  const chosen = Array.isArray(sites) ? sites.filter((site): site is Site => (sitesList as readonly string[]).includes(site)) : [];
  if (!chosen.length) return reply('invalid');
  const route = `owner.html#report/${chosen.join(',')}/${step === 'import' ? 'import' : 'chat'}`;
  await chrome.windows.create({ url: chrome.runtime.getURL(route), type: 'popup', ...(tab !== undefined ? await centredOnChat(tab, reportWindow) : reportWindow) });
  return reply('opened');
}

// Switch It Off in bleib (an AI that remembers nothing yet but has memory on): the person's tap is the consent. bleib
// opens that AI's memory setting in its tab and the page there switches it off and confirms it (founder).
const autoSwitchKey = 'autoSwitchOffV1';
async function switchOffFromOwner(site: Site, windowId?: number) {
  const url = memorySettingsUrl(site);
  const tab = await openAiTab(site, windowId) ?? (await chrome.tabs.create({ url: 'about:blank', active: true, windowId })).id;
  if (tab === undefined) return reply('unavailable');
  const accountKey = tabAccountKey(tab, site);
  // Only an identical URL can reload while an old request still has the target address. A hash-only navigation can
  // stay in the same document, so that document must be allowed to take the flag after the route changes.
  const previous = (await chrome.tabs.get(tab)).url === url
    ? (await memoryStorage.get(accountKey))[accountKey] as TabAccount | undefined : undefined;
  await chrome.storage.session.set({ [autoSwitchKey]: { site, tab, expires: Date.now() + 60_000,
    ...(previous?.document ? { previousDocument: previous.document } : {}) } });
  await chrome.tabs.update(tab, { url, active: true });
  return reply('opened');
}

async function returnAfterApproval(id: unknown, choice: unknown) {
  if (typeof id !== 'string') return;
  const saved = (await memoryStorage.get(approvalReturnKey))[approvalReturnKey] as ApprovalReturn | undefined;
  const returning = saved?.id === id ? saved.tab : undefined;
  if (returning !== undefined) await memoryStorage.remove(approvalReturnKey);
  if (returning !== undefined && saved?.window !== undefined) await chrome.windows.remove(saved.window).catch(() => {});
  // Every chat waiting on this request hears the decision, wherever it was made (the chat it came from, Review, the popup).
  const waiting = new Set([...tickets.values()].filter(item => item.approval === id).map(item => JSON.parse(item.key)[0] as number));
  if (returning !== undefined) waiting.add(returning);
  for (const tabId of waiting) {
    const tab = await chrome.tabs.get(tabId).catch(() => undefined);
    if (!tab?.id) continue;
    if (tab.id === returning) {
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    }
    void chrome.tabs.sendMessage(tab.id, { action: 'approval-decided', id, allowed: choice !== 'no' }, { frameId: 0 }).catch(() => {});
  }
  if (returning !== undefined && saved?.queue?.length) await nextApproval(saved.queue);
  else if (saved && returning === undefined && saved.queue?.some(item => item.id === id)) {
    await memoryStorage.set({ [approvalReturnKey]: { ...saved, queue: saved.queue.filter(item => item.id !== id) } satisfies ApprovalReturn });
  }
}

// Turn On in a chat is confirmed in bleib's own small window: the page can't undo a Disconnect
// by itself, so the chat only asks, and the window (an extension page) reconnects this tab's own account.
const reconnectReturnKey = 'reconnectReturn';
type ReconnectReturn = { tab: number; site: Site; recipient?: string; container?: string; window?: number };
const reconnectWindow = { width: 400, height: 300 };
async function reconnectFromChat(target: Target) {
  const saved = (await memoryStorage.get(reconnectReturnKey))[reconnectReturnKey] as ReconnectReturn | undefined;
  const open = saved?.window !== undefined && await chrome.windows.get(saved.window).catch(() => undefined);
  const next = { tab: target.tab, site: target.site, recipient: target.recipient, container: target.container };
  if (open && open.id !== undefined && saved?.site === target.site) {
    await memoryStorage.set({ [reconnectReturnKey]: { ...next, window: open.id } satisfies ReconnectReturn });
    await chrome.windows.update(open.id, { focused: true });
    return reply('opened');
  }
  if (open && open.id !== undefined) await chrome.windows.remove(open.id).catch(() => {});
  const created = await chrome.windows.create({ url: chrome.runtime.getURL(`owner.html#reconnect/${target.site}`), type: 'popup',
    ...await centredOnChat(target.tab, reconnectWindow) });
  await memoryStorage.set({ [reconnectReturnKey]: { ...next, window: created?.id } satisfies ReconnectReturn });
  return reply('opened');
}

async function confirmReconnect(site: unknown) {
  const saved = (await memoryStorage.get(reconnectReturnKey))[reconnectReturnKey] as ReconnectReturn | undefined;
  if (!saved || saved.site !== site) return reply('changed');
  const result = await vault.reconnect(saved.site, saved.recipient, saved.container);
  if (result.state === 'locked') return reply('locked');
  await memoryStorage.remove(reconnectReturnKey);
  await pushStatuses(true);
  if (saved.window !== undefined) await chrome.windows.remove(saved.window).catch(() => {});
  const tab = await chrome.tabs.get(saved.tab).catch(() => undefined);
  if (tab?.id !== undefined) {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    void chrome.tabs.sendMessage(tab.id, { action: 'site-reconnected' }, { frameId: 0 }).catch(() => {});
  }
  return reply('updated');
}

async function lockNow() {
  invalidateReleases();
  await owner.handle({ action: 'owner', command: { action: 'lock' } }, 'system');
}

// Lock bleib in the toolbar icon's own menu (right-click), next to Chrome's Pin and Manage Extension. It is greyed out
// while bleib is locked, as a Mac menu item that does not apply is.
const lockMenu = 'lock';
let lockMenuEnabled = false;
// The menu item follows bleib's Language setting (LOOPFIX 8), or the browser's language without one.
const lockTitles = { en: 'Lock bleib', de: 'bleib sperren' } as const;
async function lockMenuTitle() {
  const chosen = (await chrome.storage.local.get(chatLanguageKey).catch(() => ({})) as Record<string, unknown>)[chatLanguageKey];
  return chosen === 'de' || chosen === 'en' ? lockTitles[chosen] : chrome.i18n.getMessage('lockBleib');
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[chatLanguageKey]) {
    void lockMenuTitle().then(title => chrome.contextMenus.update(lockMenu, { title }, () => { void chrome.runtime.lastError; }));
  }
});
async function showLockMenu() {
  const title = await lockMenuTitle();
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: lockMenu, title, contexts: ['action'], enabled: false },
      () => { void chrome.runtime.lastError; void serialize(async () => updateLockMenu(Boolean(await vault.ready().catch(() => undefined)))); });
  });
}
function updateLockMenu(enabled: boolean) {
  lockMenuEnabled = enabled;
  chrome.contextMenus.update(lockMenu, { enabled }, () => { void chrome.runtime.lastError; });
}
function lockMenuClicked({ menuItemId }: { menuItemId: string | number }) {
  if (menuItemId === lockMenu) void serialize(lockNow).catch(() => {});
}

async function createBinding(target: Target, editor: string) {
  const current = await memoryStorage.get();
  const old = Object.entries(current).filter(([key, value]) => key.startsWith('fill:') && (value as Binding).expires <= Date.now());
  if (old.length) await memoryStorage.remove(old.map(([key]) => key));
  if (Object.keys(current).filter(key => key.startsWith('fill:')).length - old.length >= 40) return reply('unavailable');
  const key = crypto.randomUUID();
  await memoryStorage.set({ [`fill:${key}`]: { ...target, target: editor, expires: Date.now() + life } satisfies Binding });
  await chrome.tabs.create({ url: chrome.runtime.getURL(`fill.html#${key}`), openerTabId: target.tab });
  return reply('opened');
}

async function privacyHint() {
  const { privacyHints } = await storage.get({ privacyHints: 0 });
  const count = typeof privacyHints === 'number' ? privacyHints : 0;
  if (count >= 3) return false;
  await storage.set({ privacyHints: count + 1 });
  return true;
}

async function chatCheck(target: Target, action: string, fields: Record<string, unknown>, generation?: number) {
  try {
    if (await providerTextAccess(target.site) !== 'allowed' || (await chrome.tabs.get(target.tab)).url !== target.href) return;
    if (generation !== undefined && (generation !== releaseGeneration || !vault.activeNow())) return;
    const { href, document, recipient, documentId } = target;
    const response = await chrome.tabs.sendMessage(target.tab, { action, href, document, recipient, ...fields },
      { frameId: 0, ...(documentId ? { documentId } : {}) });
    if (response?.ok === true) return { stableAccount: Boolean(recipient) && response.stableAccount === true && await stableTabAccount(target) };
  } catch { return; }
}

async function activeChat(target: Target, action: string, fields: Record<string, unknown> = {}, generation?: number) {
  const check = await chatCheck(target, action, fields, generation);
  return Boolean(check && (fields.accountCheck !== true || check.stableAccount));
}

function remember(value: string, target: Target, draft?: string) {
  const now = Date.now();
  for (const [key, item] of tickets) if (item.expires <= now) tickets.delete(key);
  if (tickets.size >= 256) tickets.delete(tickets.keys().next().value!);
  tickets.set(value, { key: targetKey(target), expires: now + life, draft: draft === undefined ? undefined : sha256(draft) });
}

function scopedTicket(value: unknown, target: Target) {
  if (typeof value !== 'string' || !token.test(value) && !identifier.test(value)) return;
  const item = tickets.get(value);
  if (item?.expires && item.expires > Date.now() && item.key === targetKey(target)) return item;
}

// A receipt stays reachable from its chat for as long as a draft may wait before it is sent.
function rememberReceipt(id: string | undefined, target: Target) {
  if (!id || !identifier.test(id)) return;
  remember(id, target);
  Object.assign(tickets.get(id)!, { receipt: true, expires: Date.now() + receiptLife });
}

function scope(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, url: string): Target | undefined {
  const tab = sender.tab?.id;
  if (sender.frameId !== 0 || tab === undefined || typeof message.href !== 'string' ||
      typeof message.document !== 'string' || !identifier.test(message.document)) return;
  const route = destination(url);
  const current = destination(message.href);
  if (!route || !current || route.site !== current.site || sender.origin && sender.origin !== new URL(message.href).origin) return;
  const cookieStoreId = (sender.tab as chrome.tabs.Tab & { cookieStoreId?: string }).cookieStoreId;
  const recipient = typeof message.recipient === 'string' && /^[A-Za-z0-9_-]{1,100}$/u.test(message.recipient) ? message.recipient : undefined;
  return { tab, href: message.href, document: message.document, site: current.site, recipient,
    documentId: sender.documentId, container: cookieStoreId };
}

const privateAsk = privateAsks({
  generation: () => vault.backupGeneration(),
  async words(target, ticket) {
    const result = await walletRequest({ action: 'ask-words', ticket }, target as Target) as Reply & { words?: AskWords };
    return result.state === 'words' ? result.words : undefined;
  },
  release: (target, ticket, include, draft) => serialize(() => choice({ ticket, include, mode: 'private', draft }, target as Target)),
  async tell(target, action, fields = {}) {
    const { href, document, recipient, documentId } = target;
    try {
      return await chrome.tabs.sendMessage(target.tab, { action, href, document, recipient, ...fields }, { frameId: 0, ...(documentId ? { documentId } : {}) });
    } catch { return undefined; }
  },
  firefox: FIREFOX,
});

function matchesOfferedDraft(item: Ticket, draft: string) {
  const digest = sha256(draft);
  return item.draft === digest || item.afterAutomatic?.includes(digest) === true;
}

async function choice(message: Record<string, unknown>, target: Target) {
  const item = scopedTicket(message.ticket, target);
  if (!item) return reply('stale');
  const { mode, include, draft } = message;
  const cancel = mode === 'cancel' || mode === 'dismiss' || mode === 'remove';
  if (mode === 'automatic' && item.defaultAutomatic && (await loadAskPreferences()).askBeforeAdding) return reply('changed');
  const checkDraft = { draft, accountCheck: mode === 'automatic', typedDraft: mode === 'automatic' };
  if (!cancel && (typeof draft !== 'string' || draft.length > 4096 ||
      !matchesOfferedDraft(item, draft) || !await activeChat(target, 'chat-check', checkDraft))) return reply('changed');
  const generation = releaseGeneration;
  const result = await walletRequest({ action: 'pick', ticket: message.ticket, include, mode }, target);
  if (result.grant_request_id) item.approval = result.grant_request_id;
  if (result.state !== 'released') return result;
  if (generation !== releaseGeneration || !await vault.ready() || !await activeChat(target, 'chat-check', checkDraft, generation) || generation !== releaseGeneration || !vault.activeNow()) return reply('released_but_changed');
  if (result.undo) remember(result.undo, target);
  rememberReceipt(result.receipt_id, target);
  if (mode === 'automatic') {
    // Claude may serialize the new paragraph as two visual line breaks.
    const joins = target.site === 'claude' ? ['\n', '\n\n'] : ['\n'];
    item.afterAutomatic = joins.map(join => sha256(result.content + join + draft));
  }
  else tickets.delete(message.ticket as string);
  const { content, receipt_id, ...metadata } = result;
  if (!content || !receipt_id) return reply('released_but_changed');
  const writeTicket = composerRelease(target, generation, content, receipt_id, mode === 'automatic');
  return writeTicket ? { ...metadata, receipt_id, writeTicket } : reply('released_but_changed');
}

function composerRelease(target: Target, generation: number, content: string, receipt_id: string, automatic = false) {
  return composerReleases.issue({ key: targetKey(target), generation }, { content, receipt_id, automatic }, vault.unlockDeadline(), Date.now());
}

async function claimComposerRelease(message: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  if (typeof message.writeTicket !== 'string' || !identifier.test(message.writeTicket) || !sender.url ||
      (await chatAccessStatus(sender)).state !== 'allowed') return reply('released_but_changed');
  const target = scope(message, sender, sender.url);
  if (!target) return reply('released_but_changed');
  const stable = message.stableAccount === true && await stableTabAccount(target);
  if (!vault.activeNow()) return reply('released_but_changed');
  return composerReleases.claim(message.writeTicket, { key: targetKey(target), generation: releaseGeneration }, Date.now(), stable) ??
    reply('released_but_changed');
}

const accountOff = (target: Target) => (site: Site) => vault.disconnected(site, target.recipient, target.container);

// Yield the worker's queue between facts. A transient failure leaves the head sealed for the next unlock or resume.
function resumeChatSaves() {
  void serialize(() => vault.replayChatSave(async (source, note) => {
    if (quietOnSite(await loadAskPreferences(), source.site)) return true;
    const proposal = { action: 'propose', note };
    const offered = await walletRequest({ ...proposal, capture: 'offer' }, source);
    // A Private save or an update still needs a decision. Route it to Review, never replay a consent ticket.
    const result = offered.state === 'confirm_save' ? await walletRequest(proposal, source) : offered;
    return ['saved', 'duplicate', 'queued', 'denied', 'quiet', 'consent_required'].includes(result.state);
  })).then(more => { if (more) resumeChatSaves(); }).catch(() => {});
}

// A sent message is answered for the address it was sent from: sending the first message moves a new chat to its own
// address, and the save or receipt for that message still belongs to it.
const recentSaves = recentChatSaves(memoryStorage);
const afterSend = new Set(['capture', 'undo-save', 'composer-sent', 'restored-draft-clear']);

async function chatMessage(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, url: string) {
  const target = scope(message, sender, url);
  const sent = message.sent === true && afterSend.has(String(message.action));
  if (!target || !sent && (await chrome.tabs.get(target.tab)).url !== target.href) return reply('changed');
  const { site, href } = target;
  if (['account-document', 'account-changed', 'account-settled'].includes(String(message.action))) {
    if (sender.documentLifecycle && sender.documentLifecycle !== 'active') return reply('changed');
    const access = await providerTextAccess(site);
    if (access !== 'allowed' && access !== 'quiet') return reply(access);
    return trackTabAccount(target, message);
  }
  // Only the tab bleib opened for Switch It Off, on that AI's memory setting, once, within a minute (founder).
  if (message.action === 'memory-auto-off') {
    const flag = (await chrome.storage.session.get(autoSwitchKey))[autoSwitchKey] as
      { site: Site; tab: number; expires: number; previousDocument?: string } | undefined;
    // A request from the document being replaced may arrive after the flag is set; leave it for the new document.
    if (!flag || flag.site !== site || flag.tab !== target.tab || flag.expires < Date.now() ||
        flag.previousDocument === target.document || !isMemorySettings(destination(href))) return reply('denied');
    await chrome.storage.session.remove(autoSwitchKey);
    return reply('ready');
  }
  if (!providers[site].route.test(destination(href)!.path)) return reply('changed');
  switch (message.action) {
    case 'draft-guard-preferences':
    case 'draft-guard-exception':
      if (await providerTextAccess(site) !== 'allowed') return reply('consent_required');
      return draftExceptions(message.action, message.digest);
    case 'capture': {
      if (message.ticket && !scopedTicket(message.ticket, target)) return reply('stale');
      if (!message.ticket && quietOnSite(await loadAskPreferences(), site)) return reply('quiet');
      // Only a message that was sent is saved, never a draft still being typed: the whole message, or one
      // fact it told on the way to a task, word for word.
      if (!sent || typeof message.note !== 'string' || typeof message.draft !== 'string' || message.draft.length > 1024 ||
          !sentFact(message.note, message.draft)) return reply('changed');
      const result = await walletRequest({ action: 'propose', note: message.note, capture: 'offer', ticket: message.ticket }, target);
      if (result.state === 'locked' && !message.ticket && await vault.queueChatSave(target, message.note)) return reply('queued');
      if (result.ticket) {
        remember(result.ticket, target);
        const item = scopedTicket(result.ticket, target);
        if (item && result.state === 'confirm_save' && !result.everyday && !result.replaces) item.privateSave = sha256(message.note);
      }
      if (result.id) remember(result.id, target);
      if (result.undo) remember(result.undo, target);
      if (result.state === 'saved' && result.id) {
        const generation = vault.sessionGeneration();
        if (generation) await recentSaves.add(result.id, result.undo, target, generation).catch(() => {});
        void tellBadge(sender).catch(() => {});
      }
      return result;
    }
    case 'private-save-open': {
      const { ticket, note, kind, sentHref } = message;
      if (typeof ticket !== 'string' || typeof note !== 'string' || typeof sentHref !== 'string' ||
          scopedTicket(ticket, { ...target, href: sentHref })?.privateSave !== sha256(note) ||
          await providerTextAccess(site) !== 'allowed' || !await vault.ready()) return reply('stale');
      return privateAsk.mount(target, ticket, '', providers[site].name,
        [{ index: 0, text: note, kind: typeof kind === 'string' ? kind : 'private', private: true }], message.rtl === true, message.nonce, true);
    }
    case 'working-rule-observe': {
      if (quietOnSite(await loadAskPreferences(), site)) return reply('quiet');
      if (typeof message.draft !== 'string' || message.draft.length > learningDraftLimit ||
          !await activeChat(target, 'chat-check', { draft: message.draft })) return reply('changed');
      const { pathname } = new URL(href);
      const fresh = ['/', '/new', '/new/', '/app', '/app/'].includes(pathname);
      const session = JSON.stringify([site, target.container, target.recipient, pathname, fresh ? target.document : undefined]);
      const value = await (await vault.ready())?.observeBrowserRule(message.draft, session, targetKey(target));
      return value ? { state: 'suggested', value } : reply('quiet');
    }
    case 'working-rule-choice': {
      if (!await activeChat(target, 'chat-check')) return reply('changed');
      const result = await ruleChoice(message, targetKey(target));
      const id = (result.value as { id?: string } | undefined)?.id;
      const generation = vault.sessionGeneration();
      if (result.state === 'saved' && id && generation && typeof message.ticket === 'string') {
        await recentSaves.add(id, message.ticket, target, generation, targetKey(target)).catch(() => {});
        void tellBadge(sender).catch(() => {});
      }
      return result;
    }
    case 'undo-save':
      return scopedTicket(message.id, target) && (!message.ticket || scopedTicket(message.ticket, target)) &&
          (sent || await activeChat(target, 'chat-check'))
        ? walletRequest({ action: 'undo-save', id: message.id, ticket: message.ticket }, target) : reply('stale');
    case 'restored-draft-dismiss': {
      const { draft, kinds } = message;
      if (typeof draft !== 'string' || draft.length > 500 || !Array.isArray(kinds) || kinds.length > 20 ||
          !kinds.every(kind => typeof kind === 'string' && /^[a-z_-]{1,48}$/u.test(kind)) || !await vault.ready() ||
          !await activeChat(target, 'chat-check', { draft })) return reply('changed');
      await dismissRestoredDraft(target, draft, kinds as string[]);
      return reply('updated');
    }
    case 'restored-draft-clear':
      if (await providerTextAccess(site) !== 'allowed' || !await vault.ready()) return reply('quiet');
      await clearRestoredDraft(target);
      return reply('updated');
    case 'quiet-fill': {
      if (typeof message.request !== 'string') return reply('changed');
      const preferences = await loadAskPreferences();
      if (quietOnSite(preferences, site)) return reply('quiet');
      const check = await chatCheck(target, 'chat-check', { draft: message.request, accountCheck: true });
      if (!check) return reply('changed');
      const restored = message.restored === true;
      const defaultAutomatic = !preferences.askBeforeAdding && message.manual !== true;
      const offered = await walletRequest({ action: 'quiet', request: message.request, language: message.language, offer: true,
        ...(defaultAutomatic && { defaultAutomatic: true }),
        ...((restored || !check.stableAccount || preferences.askBeforeAdding) && { confirmedOnly: true }) }, target);
      const filtered = withCategories(withoutExcludedKinds(offered, preferences));
      const result = restored ? await restoredOffer(target, message.request, filtered) : filtered;
      // An offer left with nothing to ask about is let go at once, so its ticket never reaches the page.
      if (offered.ticket && !result.ticket) await walletRequest({ action: 'pick', ticket: offered.ticket, include: [], mode: 'cancel' }, target);
      if (result.ticket) {
        remember(result.ticket, target, message.request);
        if (defaultAutomatic) tickets.get(result.ticket)!.defaultAutomatic = true;
      }
      return result;
    }
    // Use from bleib at an empty composer lists what fits this AI, and a choice is offered as an ask would offer it,
    // so receipts and approvals stay exactly as for any add.
    case 'composer-picks': {
      if (!await chatCheck(target, 'chat-check', { draft: '' })) return reply('changed');
      return walletRequest({ action: 'picks' }, target);
    }
    // Search Your bleib at the composer searches in place; a result is then chosen as a pick is.
    case 'composer-search': {
      const query = browserSearchQuery.safeParse(message.query);
      if (!query.success) return reply('invalid');
      if (!await chatCheck(target, 'chat-check', { draft: '' })) return reply('changed');
      return walletSearch(query.data, target);
    }
    case 'composer-pick': {
      if (typeof message.entry !== 'string' || !identifier.test(message.entry)) return reply('invalid');
      const check = await chatCheck(target, 'chat-check', { draft: '', accountCheck: true });
      if (!check) return reply('changed');
      const offered = withCategories(await walletRequest({ action: 'quiet', request: 'Use from bleib', entry: message.entry,
        language: message.language, offer: true, ...(!check.stableAccount && { confirmedOnly: true }) }, target));
      if (offered.ticket) remember(offered.ticket, target, '');
      const { askBeforeAdding } = await loadAskPreferences();
      return askBeforeAdding ? offered : { ...offered, first: false };
    }
    case 'ask-exclude':
      if (await providerTextAccess(site) !== 'allowed' || !await activeChat(target, 'chat-check')) return reply('denied');
      return askExclusionFromChat(site, message.change);
    case 'whats-new':
    case 'whats-new-dismiss': return whatsNewReply(message, chrome.runtime.getManifest().version);
    case 'page-state':
      await recordPage(target.tab, site, href, message.recognised === true);
      void paintTabBadge(target.tab, href, vault.activeNow());
      await recordSignIn(site, href, message.account === true, message.recognised === true);
      return { state: 'ready', value: (await statusFor(target.tab, href, Boolean(await vault.ready()), accountOff(target)))?.status };
    case 'tab-status': return { state: 'ready', value: (await statusFor(target.tab, href, Boolean(await vault.ready()), accountOff(target)))?.status };
    // "bleib is off for ChatGPT · Turn On" asks bleib's window to reconnect this tab's own account;
    // the chat itself never can.
    case 'reconnect-site': {
      const status = (await statusFor(target.tab, href, Boolean(await vault.ready()), accountOff(target)))?.status;
      return status === 'disconnected' ? reconnectFromChat(target) : { state: 'ready', value: status };
    }
    case 'page-report': return openReport([site], message.step, target.tab);
    case 'share-hint': {
      const shortcut = (await chrome.commands.getAll()).find(command => command.name === 'add-details')?.shortcut;
      return { state: 'ready', value: { shortcut, privacy: await privacyHint() } };
    }
    case 'undo-add':
      return scopedTicket(message.ticket, target) ? walletRequest({ action: 'undo-add', ticket: message.ticket }, target) : reply('stale');
    // A Private detail is shared only from bleib's own frame (private-ask-service.ts), never by the content script.
    case 'quiet-choice':
      if (message.mode === 'private' || message.mode === 'introduce') return reply('denied');
      return choice(message, target);
    case 'private-ask-open': {
      const item = scopedTicket(message.ticket, target);
      if (!item || typeof message.draft !== 'string' || !matchesOfferedDraft(item, message.draft)) return reply('stale');
      return privateAsk.open(target, message, providers[site].name);
    }
    case 'private-ask-frame': return reply(privateAsk.registerFrame(target, message.id, message.nonce) ? 'ready' : 'stale');
    case 'private-ask-window': return reply(await privateAsk.showWindow(target, message.id) ? 'opened' : 'stale');
    case 'private-ask-key': privateAsk.armed(target); return reply('ready');
    case 'private-ask-close': privateAsk.close(target.tab, typeof message.id === 'string' ? message.id : null); return reply('ready');
    // The message holding bleib's text was seen to go. Record which details it still held.
    case 'composer-sent': {
      const items = Array.isArray(message.receipts) ? message.receipts.slice(0, 16) as { id?: unknown; kept?: unknown }[] : [];
      const wallet = sent ? await vault.ready() : undefined;
      if (!wallet) return reply(sent ? 'locked' : 'denied');
      for (const { id, kept } of items) {
        if (typeof id !== 'string' || !scopedTicket(id, target)?.receipt) continue;
        const subset = Array.isArray(kept) && kept.every(Number.isInteger) ? kept as number[] : undefined;
        await wallet.acknowledgeBrowserSend(id, subset, () => vault.activeNow());
      }
      return reply('ready');
    }
    case 'composer-removed': {
      const { id, indices, learn } = message;
      if (typeof id !== 'string' || !scopedTicket(id, target)?.receipt || typeof learn !== 'boolean' ||
          !Array.isArray(indices) || indices.length > 32 || !indices.every(Number.isInteger) ||
          await providerTextAccess(site) !== 'allowed') return reply('denied');
      const wallet = await vault.ready();
      if (!wallet) return reply('locked');
      return reply(await wallet.acknowledgeBrowserRemoval(id, indices as number[], learn, () => vault.activeNow()) ? 'ready' : 'stale');
    }
    case 'composer-inserted': {
      if (typeof message.writeTicket !== 'string' || !identifier.test(message.writeTicket)) return reply('denied');
      const generation = releaseGeneration;
      const id = composerReleases.inserted(message.writeTicket, { key: targetKey(target), generation }, Date.now());
      const wallet = id && await vault.ready();
      if (!id || !wallet) return reply('changed');
      await wallet.acknowledgeBrowserWrite(id, () => generation === releaseGeneration && vault.activeNow());
      return reply('ready');
    }
    case 'approval': {
      if (typeof message.id !== 'string' || ![...tickets.values()].some(item => item.approval === message.id && item.key === targetKey(target))) {
        return reply('invalid');
      }
      return approveFromChat(target, message.id);
    }
    case 'wallet': return openWallet();
    case 'open-place': return openPlace(message.place);
    // The import nudge for an AI not yet imported opens the import picker.
    case 'import-start': return await activeChat(target, 'chat-check') ? openWallet('bring') : reply('denied');
    case 'unlock-from-chat': return await activeChat(target, 'chat-check') ? unlockFromChat(target) : reply('changed');
    case 'vault-activity': return reply(await vault.touch() ? 'ready' : 'locked');
    case 'protect-wallet': return await activeChat(target, 'chat-check') ? openWallet('protect') : reply('denied');
    case 'activity': return openWallet('receipts');
    case 'suggestions': return openWallet('review');
    case 'fill':
      return typeof message.target === 'string' && identifier.test(message.target) && await activeChat(target, 'chat-check')
        ? createBinding(target, message.target) : reply('denied');
    default: return reply('denied');
  }
}

async function ruleChoice(message: Record<string, unknown>, scope: string): Promise<Reply> {
  if (typeof message.ticket !== 'string' || !identifier.test(message.ticket) ||
      !['save', 'dismiss', 'undo'].includes(String(message.mode)) ||
      message.mode === 'save' && (typeof message.text !== 'string' || message.text.length > 180)) return reply('invalid');
  const wallet = await vault.ready();
  if (!wallet) return reply('locked');
  const result = await wallet.decideRuleOffer(message.ticket, scope,
    message.mode === 'save' ? message.text as string : undefined, message.mode === 'undo');
  if (result.state === 'saved' || result.state === 'undone') await mcp.syncRules().catch(() => {});
  if (scope === 'popup' && ['saved', 'dismissed'].includes(result.state)) await mcp.updateBadge().catch(() => {});
  return { state: result.state, value: result };
}

async function fillMessage(message: Record<string, unknown>, senderUrl: URL) {
  const id = senderUrl.hash.slice(1);
  if (!identifier.test(id)) return reply('changed');
  const key = `fill:${id}`;
  const binding = (await memoryStorage.get(key))[key] as Binding | undefined;
  if (!binding || binding.expires <= Date.now() || !await activeChat(binding, 'check', { target: binding.target })) return reply('changed');
  const currentPreview = () => binding.ticket === message.ticket && binding.previewSession !== undefined &&
    binding.previewSession === vault.sessionGeneration() && binding.previewEpoch === releaseGeneration && vault.activeNow();
  switch (message.action) {
    case 'preview-valid': return reply(currentPreview() ? 'ready' : 'changed');
    case 'destination': return { state: 'ready', site: binding.site };
    case 'preview': {
      if (typeof message.question !== 'string' || message.question.trim().length < 3 || message.question.length > 500) return reply('invalid');
      const question = message.question.trim();
      const generation = releaseGeneration;
      const result = await walletRequest({ action: 'preview', ask: { question, language: message.language },
        requestScope: sha256(key + targetKey(binding)) }, binding);
      const exact = result.state === 'preview' && result.ticket;
      const previewSession = exact ? vault.sessionGeneration() : undefined;
      if (exact && (!previewSession || !await activeChat(binding, 'check', { target: binding.target }, generation))) {
        return reply('changed');
      }
      await memoryStorage.set({ [key]: { ...binding, question, ticket: result.ticket, approval: result.grant_request_id,
        previewSession, previewEpoch: generation } });
      if (!exact) return result;
      if (generation !== releaseGeneration || previewSession !== vault.sessionGeneration() || !vault.activeNow()) return reply('changed');
      return { ...result, previewUntil: Math.min(binding.expires, vault.unlockDeadline()) };
    }
    case 'approve':
      return typeof message.id === 'string' && message.id === binding.approval ? openWallet('approvals', message.id) : reply('invalid');
    case 'insert': return currentPreview() ? release(binding, key, message.ticket) : reply('changed');
    default: return reply('denied');
  }
}

async function release(binding: Binding, key: string, ticket: unknown) {
  if (typeof ticket !== 'string' || ticket !== binding.ticket || !binding.question || !token.test(ticket)) return reply('invalid');
  const generation = releaseGeneration;
  const result = await walletRequest({ action: 'release', ticket }, binding);
  if (result.state !== 'released' || typeof result.content !== 'string') return result;
  await memoryStorage.remove(key);
  if (!result.receipt_id || generation !== releaseGeneration || !await vault.ready() || generation !== releaseGeneration) {
    return reply('released_but_changed');
  }
  const writeTicket = composerRelease(binding, generation, result.content + '\n' + binding.question, result.receipt_id);
  if (!writeTicket || !await activeChat(binding, 'insert', { target: binding.target, writeTicket, original: binding.question }, generation)) {
    return reply('released_but_changed');
  }
  rememberReceipt(result.receipt_id, binding);
  await chrome.tabs.update(binding.tab, { active: true }).catch(() => undefined);
  return reply('inserted');
}

// Rules told from the popup in this worker's life, so the popup's Undo deletes only a rule it saved itself.
const popupToldRules = new Set<string>();

async function popupMemory(message: Record<string, unknown>): Promise<Reply> {
  const wallet = await vault.ready();
  if (!wallet) return reply('locked');
  const allowed = () => vault.activeNow();
  if (message.action === 'popup-memory' && typeof message.id === 'string' && identifier.test(message.id)) {
    const { body } = await wallet.memoryDetail(message.id, allowed);
    return { state: 'owner_ok', value: body };
  }
  // Telling bleib from the popup's search is Tell bleib's own save, with its classification.
  if (message.action === 'popup-tell' && typeof message.note === 'string' && message.note.length <= 240) {
    // The same check as the import's: a likely password or key waits for Save Anyway.
    if (message.anyway !== true && secretLine(message.note)) return { state: 'owner_ok', value: { state: 'secret' } };
    const told = await wallet.captureOwner(message.note, undefined, allowed);
    if (told.state === 'saved' && 'rule' in told) {
      popupToldRules.add(told.id);
      await mcp.syncRules().catch(() => {});
    }
    return { state: 'owner_ok', value: told };
  }
  if (message.action === 'popup-untell' && typeof message.id === 'string' && identifier.test(message.id)) {
    if (!popupToldRules.delete(message.id)) return { state: 'owner_ok', value: await wallet.undoOwnerCapture(message.id, allowed) };
    await wallet.deleteEntry(message.id, 1, allowed);
    await mcp.syncRules().catch(() => {});
    return { state: 'owner_ok', value: { state: 'undone' } };
  }
  if (message.action !== 'popup-search' || typeof message.query !== 'string' || message.query.length > 120) return reply('invalid');
  const query = message.query.trim().toLocaleLowerCase();
  const lang = message.language === 'de' ? 'de' : 'en';
  const [entries, found] = await Promise.all([wallet.memoryIndex(allowed), query ? wallet.memorySearch(query, lang, allowed) : []]);
  const byMeaning = new Set(found);
  const matches = entries.filter(entry => !query || entry.title.toLocaleLowerCase(lang).includes(query) ||
    byMeaning.has(entry.id) || relevance(query, entry.title, entry.kind));
  // A private memory is listed by its category until the person reveals it.
  return { state: 'owner_ok', value: matches.slice(0, 5).map(({ id, title, kind, sensitive, ownerOnly }) =>
    sensitive || ownerOnly ? { id, kind, private: true } : { id, title }) };
}

const popupSiteKey = 'popupSiteRequest';
type PendingSiteRequest = { site: Site; expires: number };
async function openRequestedSite(site: Site) {
  const pending = (await memoryStorage.get(popupSiteKey))[popupSiteKey] as PendingSiteRequest | undefined;
  if (pending?.site !== site || pending.expires <= Date.now()) return reply('changed');
  if (!await grantSite(site)) return reply('consent_required');
  await memoryStorage.remove(popupSiteKey);
  await chrome.tabs.create({ url: providers[site].origin + providers[site].chat });
  return reply('opened');
}

async function settings(message: Record<string, unknown>, options: boolean): Promise<Reply> {
  switch (message.action) {
    case 'setup-status': {
      if (await vault.recovery()) return { state: 'ready', value: { unlocked: Boolean(await vault.ready()) } };
      const status = await vault.status();
      return status.phase === 'new' ? reply('setup_required') : { state: 'ready', value: { unlocked: status.unlocked } };
    }
    case 'review-status': return (await vault.ready())?.browserOverview() ?? reply('locked');
    case 'import-start': return openWallet('bring');
    case 'status': return reply((await vault.ready()) ? 'ready' : 'locked');
    case 'wallet': return openWallet();
    case 'access': return openWallet('ais');
    case 'open-place': return openPlace(message.place);
    case 'owner-settings': return openWallet('settings');
    case 'owner-backup': return openWallet('protect');
    // L3: the active tab's status for the popup.
    case 'popup-tab-status': {
      if (options) return reply('denied');
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const result = active?.id !== undefined && !active.incognito && active.url ? await statusFor(active.id, active.url, Boolean(await vault.ready())) : undefined;
      return result ? { state: 'ready', site: result.site, value: result.status } : reply('quiet');
    }
    case 'popup-reconnect': {
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const site = active?.url && destination(active.url)?.site;
      return !options && site && await reconnectSite(site) ? reply('updated') : reply('denied');
    }
    case 'popup-site': {
      if (options) return reply('denied');
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const site = active?.url && destination(active.url)?.site;
      return site ? { state: 'ready', site } : reply('quiet');
    }
    // Use from bleib in this chat: the popup's route to manual fill in the active chat.
    case 'draft-undo-status':
    case 'draft-undo':
    case 'popup-chat-fill': {
      if (options) return reply('denied');
      const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      const site = active?.url && destination(active.url)?.site;
      if (!site || active.id === undefined || active.incognito) return reply('quiet');
      if (await providerTextAccess(site) !== 'allowed') return reply('consent_required');
      const fill = message.action === 'popup-chat-fill';
      if (!fill && !await vault.ready()) return reply('locked');
      const response = await chrome.tabs.sendMessage(active.id, { action: fill ? 'manual-fill' : message.action, href: active.url },
        { frameId: 0 }).catch(() => undefined) as { ok?: boolean } | undefined;
      return reply(response?.ok ? (fill ? 'opened' : 'undone') : 'changed');
    }
    case 'provider-prepare': {
      const site = message.site as Site;
      if (options || !sites.includes(site)) return reply('denied');
      await memoryStorage.set({ [popupSiteKey]: { site, expires: Date.now() + 2 * 60_000 } });
      return reply('ready');
    }
    case 'provider-finish':
      return !options && sites.includes(message.site as Site) ? openRequestedSite(message.site as Site) : reply('denied');
    case 'provider-open': {
      const site = message.site as Site;
      if (!sites.includes(site) || await providerTextAccess(site) !== 'allowed') return reply('consent_required');
      await chrome.tabs.create({ url: providers[site].origin + providers[site].chat });
      return reply('opened');
    }
    case 'enable':
      if (!options || !sites.includes(message.site as Site)) return reply('invalid');
      await policyArea.set({ [`muted:${message.site}`]: message.enabled !== true });
      return reply('updated');
    default: return reply('denied');
  }
}

async function routeMessage(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, derive?: DeriveKey): Promise<Reply> {
  if (!message || typeof message !== 'object' || !sender.url || !fromExtension(sender) || sender.tab?.incognito) return reply('denied');
  const url = new URL(sender.url);
  const base = new URL(chrome.runtime.getURL('/'));
  const owned = url.protocol === base.protocol && url.host === base.host && (sender.frameId ?? 0) === 0;
  const optionsEntry = owned && url.pathname === '/options.html';
  const options = owned && Boolean(FIXTURE_ORIGIN) && url.pathname === '/fixture-options.html';
  const panel = options || owned && url.pathname === '/popup.html';
  const ownerTab = owned && url.pathname === '/owner.html' && sender.tab?.id !== undefined;
  const startOver = ownerTab && message.action === 'vault-start-over' && message.confirmed === true;
  const erasing = await erasePending();
  if (startOver) {
    if (!erasing && await vault.ready().catch(error => {
      if (error instanceof UserError && error.message === 'wallet_format') return;
      throw error;
    })) return reply('denied');
    await eraseEverything().catch(() => { throw new UserError('erase_pending'); });
    return reply('owner_ok');
  }
  if (erasing) {
    return ownerTab && message.action === 'vault-status' ? { state: 'owner_ok', value: { phase: 'erasing', unlocked: false } }
      : reply('erase_pending');
  }
  if (optionsEntry) return message.action === 'open-place' && message.place === 'settings' ? openPlace('settings') : reply('denied');
  if (ownerTab && message.action === 'protection-defer') {
    await vault.deferProtection();
    return reply('owner_ok');
  }
  if (ownerTab && message.action === 'protection-after-import') {
    return reply(await vault.protectionAfterImport() ? 'tip' : 'quiet');
  }
  // The window asks whether Protect is due without using it up, and says when its tip actually showed.
  if (message.action === 'needs-protection' && (ownerTab || panel && !options)) {
    const value = await vault.protectionNotice(ownerTab ? 'owner' : 'popup', false);
    return value ? { state: 'tip', value } : reply('quiet');
  }
  // The window and the popup each use up the offer only once its tip is on screen.
  if (message.action === 'protection-shown' && (ownerTab || panel && !options)) {
    return await vault.protectionNotice(ownerTab ? 'owner' : 'popup') ? reply('updated') : reply('quiet');
  }
  if (typeof message.action === 'string' && message.action.startsWith('tour-')) {
    if (!['tour-exports', 'tour-export-dismiss', 'tour-clear', 'tour-open-export'].includes(message.action) &&
        !await vault.ready()) return reply('owner_locked');
    return handleTour(message, sender, ownerTab, panel, () => vault.unlockDeadline());
  }
  if (ownerTab && message.action === 'provider-settings') return openWallet('settings/chatAccess');
  if (ownerTab && message.action === 'reconnect-confirm') return confirmReconnect(message.site);
  if (ownerTab && message.action === 'memory-switch-off' && sites.includes(message.site as Site)) return switchOffFromOwner(message.site as Site, sender.tab?.windowId);
  if ((ownerTab || panel && !options) && message.action === 'open-report') return openReport(message.sites, 'chat');
  if ((panel || ownerTab) && message.action === 'consent-accept') {
    const site = message.site as Site;
    // Switching an AI's chat access on also reconnects it where the person had disconnected it.
    if (sites.includes(site)) return reply(await grantSite(site) && await reconnectSite(site) ? 'consent_granted' : 'consent_required');
    // Settings → Chat Access's main switch turns chat access back on for the sites that keep their permission.
    if ((FIXTURE_ORIGIN && panel) || (ownerTab && site === undefined)) {
      await syncProviderScripts(true);
      return reply('consent_granted');
    }
    return reply('invalid');
  }
  if ((options || ownerTab) && message.action === 'provider-remove' && sites.includes(message.site as Site)) {
    // Off gives the site back to the browser. A host the browser keeps granted (a policy or a test build) is muted, so
    // switching a site off always takes bleib out of it; switching it on again clears both.
    const origins = [sitePattern(message.site as Site)];
    await chrome.permissions.remove({ origins }).catch(() => false);
    await policyArea.set({ [`muted:${message.site}`]: true });
    await syncProviderScripts();
    return reply('updated');
  }
  if ((options || ownerTab) && message.action === 'consent-withdraw') {
    tickets.clear();
    const draftKeys = Object.keys(await memoryStorage.get()).filter(key => key.startsWith('restored-draft:'));
    await chrome.storage.session.remove(['importTourV1', popupSiteKey, draftExceptionsKey, ...draftKeys]);
    await syncProviderScripts(false);
    await vault.renewConsent();
    return reply('consent_required');
  }
  if ((panel || ownerTab) && message.action === 'consent-status') {
    return reply(await syncProviderScripts() ? 'consent_granted' : 'consent_required');
  }
  if ((ownerTab || panel && !options) && message.action === 'vault-activity') return reply(await vault.touch() ? 'ready' : 'locked');
  if (panel && !options && message.action === 'lock-now') {
    await lockNow();
    return reply('locked');
  }
  // The popup unlocks in place, as the Passwords menu-bar window does: it reads the lock state and sends the lock's own
  // requests (passkey or passphrase), nothing else of the bleib window's. Recovery needs a file, so it opens the window.
  if (panel && !options && popupUnlockRequest(message)) {
    return withProofDerivation(FIREFOX ? deriveInWorker : derive, () => owner.handle(message, `popup:${sender.documentId ?? ''}`));
  }
  if (panel && !options && message.action === 'unlock-recovery') return openWallet('recover');
  if ((panel || ownerTab) && message.action === 'mcp-pending') return { state: 'ready', value: await mcp.pending() };
  if (panel && !options && message.action === 'working-rule-pending') {
    return { state: 'ready', value: await (await vault.ready())?.pendingRuleOffer() };
  }
  if (panel && !options && message.action === 'working-rule-choice') return ruleChoice(message, 'popup');
  if ((panel || ownerTab) && message.action === 'mcp-open') {
    const item = (await mcp.pending()).find(request => request.id === message.id);
    return item ? openWallet('approvals', item.id) : reply('invalid');
  }
  if (ownerTab && (message.action === 'automatic-pause' || message.action === 'automatic-resume')) {
    const wallet = await vault.ready();
    if (!wallet) return reply('locked');
    if (message.action === 'automatic-resume') await wallet.resumeBrowserAutomatic();
    return { state: 'ready', value: await wallet.browserAutomaticPause() };
  }
  if (ownerTab && ['suggestion-exclusions', 'restore-suggestion'].includes(String(message.action))) {
    const wallet = await vault.ready();
    if (!wallet) return reply('locked');
    if (message.action === 'restore-suggestion') {
      const { site, entry } = message;
      if (typeof site !== 'string' || !sites.includes(site as Site) ||
          typeof entry !== 'string' || !identifier.test(entry)) return reply('invalid');
      await wallet.restoreBrowserSuggestion(site as Site, entry);
    }
    return { state: 'ready', value: await wallet.browserSuggestionExclusions() };
  }
  if ((ownerTab || panel) && ['ask-preferences', 'ask-preference-change'].includes(String(message.action))) {
    return askPreferenceReply(message, ownerTab);
  }
  if ((ownerTab || panel) && message.action === 'setup-check') return setupCheck(vault);
  if ((ownerTab || panel) && message.action === 'disconnected-sites') return { state: 'ready', value: await (await vault.ready())?.disconnectedSites() ?? [] };
  if (ownerTab && ['skill-zip-preview', 'skill-zip-export', 'skill-instructions'].includes(String(message.action))) return skillReply(message);
  if ((ownerTab || panel) && ['whats-new', 'whats-new-dismiss', 'whats-new-list'].includes(String(message.action))) {
    return whatsNewReply(message, chrome.runtime.getManifest().version);
  }
  if (panel && !options && message.action === 'setup-fix') return runSetupFix(message.fix, section => openWallet(section));
  if (ownerTab && message.action === 'mcp-connections') return { state: 'ready', value: await mcp.connections() };
  if (ownerTab && message.action === 'mcp-connect') {
    const result = await mcp.pair(message.code, message.learn === true, message.sync === true);
    await mcp.refresh().catch(() => {});
    return result;
  }
  if (ownerTab && message.action === 'mcp-rule-settings') return mcp.settings(message.id, message.learn === true, message.sync === true);
  if ((ownerTab || panel && !options) && ['recent-chat-saves', 'undo-recent-chat-save'].includes(String(message.action))) {
    const wallet = await vault.ready();
    const generation = vault.sessionGeneration();
    if (!wallet || !generation) return reply('locked');
    const guard = () => vault.activeNow();
    return message.action === 'recent-chat-saves'
      ? recentSaves.read(generation, async id => (await wallet.memoryDetail(id, guard)).body)
      : recentSaves.undo(message.id, generation, async save => {
        const result = save.ruleScope ? await ruleChoice({ ticket: save.ticket, mode: 'undo' }, save.ruleScope)
          : await walletRequest({ action: 'undo-save', id: save.id, ticket: save.ticket }, save.scope);
        if (result.state !== 'stale') return result;
        // The worker stopped while idle and the wallet's one-time ticket went with it (recent-chat-saves.ts).
        const owned = await ownerUndo(save, { entry: id => wallet.entry(id, guard), changes: () => wallet.memoryChanges(guard),
          remove: id => wallet.deleteEntry(id, 1, guard) });
        if (owned.state === 'undone' && save.ruleScope) await mcp.syncRules().catch(() => {});
        return owned;
      });
  }
  if (ownerTab) {
    const result = await withProofDerivation(FIREFOX ? deriveInWorker : derive,
      () => owner.handle(message, `${sender.tab!.id}:${sender.documentId ?? ''}`));
    const command = message.command as { action?: string; id?: unknown; choice?: unknown } | undefined;
    if (result.state === 'owner_ok' && message.action === 'owner' &&
        ['approve', 'revoke', 'lock', 'delete-all'].includes(command?.action ?? '')) await mcp.refresh().catch(() => {});
    if (result.state === 'owner_ok' && message.action === 'owner' && ['revoke', 'reconnect'].includes(command?.action ?? '')) await pushStatuses(true);
    if (result.state === 'owner_ok' && message.action === 'owner' && command?.action === 'approve') {
      await returnAfterApproval(command.id, command.choice).catch(() => {});
    }
    if (result.state === 'owner_ok' && message.action === 'owner' && ['working-rule-save', 'working-rule-enabled', 'working-rules-import',
      'delete', 'delete-many', 'undo-delete', 'undo-import', 'mark-private', 'save-rule', 'remove-rule', 'revoke', 'remove-working-pack', 'capture-memory'].includes(command?.action ?? '')) {
      await mcp.syncRules().catch(() => {});
    }
    return result;
  }
  if (panel && !options && ['popup-search', 'popup-memory', 'popup-tell', 'popup-untell'].includes(String(message.action))) return popupMemory(message);
  if (panel && FIXTURE_ORIGIN && !['wallet', 'access', 'open-place', 'import-start', 'setup-status'].includes(String(message.action)) &&
      await providerTextAccess() !== 'allowed') return reply('consent_required');
  if (panel) return settings(message, options);
  if (await providerTextAccess() !== 'allowed') return reply('consent_required');
  if (!owned) return chatMessage(message, sender, url.href);
  if (url.pathname === '/fill.html') return fillMessage(message, url);
  return reply('denied');
}

function popupUnlockRequest(message: Record<string, unknown>) {
  const command = message.command as { action?: unknown } | undefined;
  return message.action === 'vault-status' || message.action === 'vault-passkey-unlock' ||
    message.action === 'vault-passkey-challenge' && message.unlock === true || message.action === 'owner' && command?.action === 'unlock';
}

function invalidateReleases() {
  releaseGeneration++;
  composerReleases.invalidate();
  privateAsk.closeAll();
}

function interruptRelease(message: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  if (!message || !fromExtension(sender) || sender.tab?.incognito || (sender.frameId ?? 0) !== 0 || !sender.url) return;
  const page = sender.url.split('#')[0]?.split('?')[0];
  const owns = page === chrome.runtime.getURL('owner.html') && sender.tab?.id !== undefined;
  const options = Boolean(FIXTURE_ORIGIN) && page === chrome.runtime.getURL('fixture-options.html');
  if ((owns || options) && message.action === 'provider-remove') invalidateReleases();
  if ((owns || options) && message.action === 'consent-withdraw') {
    invalidateReleases();
    return policyArea.remove('providerTextConsentV1');
  }
  if (options && message.action === 'enable' && message.enabled !== true && sites.includes(message.site as Site)) {
    invalidateReleases();
    return policyArea.set({ [`muted:${message.site}`]: true });
  }
  const command = message.command as { action?: string } | undefined;
  if (owns && (['vault-delete-all', 'mcp-connect'].includes(String(message.action)) ||
      message.action === 'owner' && ['lock', 'delete-all', 'revoke'].includes(command?.action ?? ''))) invalidateReleases();
}

// Whether this browser was last seen signed in to each AI, for Bring your memories (founder): the page's own
// account control on a recognised chat page is signed in; its sign-in page, or a chat without it, is signed out.
// Session only.
const signedInKey = 'aiSignedInV1';
async function recordSignIn(site: Site, href: string, account: boolean, recognised: boolean) {
  const signInPage = /\/(?:login|sign-in|auth)\b/iu.test(destination(href)?.path ?? '');
  if (!account && !signInPage && !recognised) return;
  const seen = ((await chrome.storage.session.get(signedInKey))[signedInKey] ?? {}) as Partial<Record<Site, boolean>>;
  const now = account && recognised;
  if (seen[site] !== now) await chrome.storage.session.set({ [signedInKey]: { ...seen, [site]: now } });
}

// Revoke optional provider access and verify erasure before the owner window returns to Create.
async function eraseEverything() {
  await storage.set({ [erasePendingKey]: true });
  tickets.clear();
  invalidateReleases();
  await vault.lock();
  mcp.stop();
  await syncProviderScripts(false);
  const optionalOrigins = chrome.runtime.getManifest().optional_host_permissions ?? [];
  const origins = [...new Set(sites.map(sitePattern))].filter(origin => optionalOrigins.includes(origin));
  if (origins.length) {
    await chrome.permissions.remove({ origins });
    const granted = (await chrome.permissions.getAll()).origins ?? [];
    if (origins.some(origin => granted.includes(origin))) throw new Error('Chat access remains.');
  }
  await chrome.alarms?.clearAll();
  await chrome.storage.session.clear();
  const keys = Object.keys(await storage.get()).filter(key => key !== erasePendingKey);
  await storage.remove(keys);
  await eraseDatabases();
  if (typeof caches !== 'undefined') {
    for (const name of await caches.keys()) await caches.delete(name);
    if ((await caches.keys()).length) throw new Error('Cache data remains.');
  }
  if (Object.keys(await chrome.storage.session.get()).length ||
      Object.keys(await storage.get()).some(key => key !== erasePendingKey)) throw new Error('Browser data remains.');
  vault.forgetSettings();
  await storage.remove(erasePendingKey);
}

async function eraseDatabases() {
  const names = (await indexedDB.databases?.() ?? []).flatMap(database => database.name ? [database.name] : []);
  for (const name of new Set([...names, 'bleib-vault', 'bleib-lock', 'bleib-backup-folder'])) {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Database deletion is blocked.'));
    });
  }
}

// Serialize lifecycle changes with routed wallet actions. Content messages never refresh unlock.
let queue = Promise.resolve();
function serialize<T>(task: () => Promise<T>) {
  const run = queue.then(task);
  queue = run.then(() => {}, () => {});
  return run;
}

function dispatch(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, derive?: DeriveKey) {
  const interrupted = interruptRelease(message, sender);
  return serialize(async () => {
    await interrupted;
    // The window's name only marks whose write this is; it is not part of the request (passkey proofs digest it).
    const { client, ...request } = message;
    vaultWriter(typeof client === 'string' ? client : undefined);
    try { return await routeMessage(request, sender, derive); } finally { vaultWriter(); }
  }).catch(error => {
    const known = error instanceof UserError && /^[a-z_]+$/.test(error.message);
    return reply(known ? error.message : error instanceof UserError ? 'request_failed' : 'unavailable');
  });
}

async function reconnectSite(site: Site) {
  const wallet = await vault.ready();
  if (wallet && (await wallet.reconnectBrowser(site)).state === 'reconnected') await pushStatuses(true);
  return true;
}

async function chatAccessStatus(sender: chrome.runtime.MessageSender) {
  if (!fromExtension(sender) || sender.frameId !== 0 || !sender.url || sender.tab?.id === undefined || sender.tab.incognito) return reply('denied');
  const route = destination(sender.url);
  // Chrome keeps a content script's sender URL from its last full load, while a chat's own navigation (a new chat
  // moving to its own address after the first message) changes the tab's: the tab must still show the same AI.
  const tab = (await chrome.tabs.get(sender.tab.id)).url;
  if (!route || !tab || sender.origin && sender.origin !== new URL(sender.url).origin ||
      new URL(tab).origin !== new URL(sender.url).origin || destination(tab)?.site !== route.site) return reply('denied');
  return reply(await providerTextAccess(route.site));
}

const badgeTimers = new Map<number, ReturnType<typeof setTimeout>>();
async function tellBadge(sender: chrome.runtime.MessageSender) {
  const tabId = sender.tab?.id;
  if (tabId === undefined || (await chatAccessStatus(sender)).state !== 'allowed') return reply('denied');
  clearTimeout(badgeTimers.get(tabId));
  const timer = setTimeout(() => {
    if (badgeTimers.get(tabId) !== timer) return;
    badgeTimers.delete(tabId);
    void chrome.tabs.get(tabId).then(tab => tab.url ? paintTabBadge(tabId, tab.url, vault.activeNow()) : undefined).catch(() => {});
  }, 2000);
  badgeTimers.set(tabId, timer);
  await chrome.action.setBadgeText({ tabId, text: '✓' });
  return reply('updated');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  // This read-only check also serves content while the worker awaits an exact-draft response.
  if (message?.action === 'chat-access-status') void chatAccessStatus(sender).then(respond, () => respond(reply('denied')));
  else if (message?.action === 'claim-composer-release') void claimComposerRelease(message, sender)
    .then(respond, () => respond(reply('released_but_changed')));
  else if (message?.action === 'chat-tell-badge') void tellBadge(sender).then(respond, () => respond(reply('denied')));
  else void dispatch(message, sender).then(respond);
  return true;
});

if (!FIREFOX && !FIXTURE_ORIGIN) chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  const installed = installationReply(message, sender, chrome.runtime.getManifest().version);
  if (installed) respond(installed);
});

chrome.runtime.onConnect.addListener(port => { privateAsk.connect(port); });

if (!FIREFOX) chrome.runtime.onConnect.addListener(port => {
  if (port.name !== proofChannel) return;
  const sender = port.sender;
  // The bleib window and the popup, which unlocks in place with a passphrase too.
  const page = sender?.url?.split(/[?#]/u, 1)[0];
  const ownerPage = page === chrome.runtime.getURL('owner.html') && sender?.tab?.id !== undefined;
  if (!sender || !fromExtension(sender) || sender.tab?.incognito || sender.frameId !== 0 || !ownerPage && page !== chrome.runtime.getURL('popup.html')) {
    port.disconnect();
    return;
  }
  serveProof(port, (message, derive) => dispatch(message, sender, derive));
});

async function restoreProviderScripts() {
  if (await erasePending()) return;
  await syncProviderScripts();
  if (FIREFOX) await serialize(syncSiteMarker);
}

async function openFirstSetup(reason: string) {
  if (reason !== 'install' && reason !== 'update') return;
  const { firstSetupOpened } = await storage.get('firstSetupOpened');
  if (firstSetupOpened || (await vault.recovery())) return;
  const url = chrome.runtime.getURL('owner.html');
  try {
    await openWallet();
  } catch (error) {
    console.warn('bleib could not open setup in the current window', error);
    await chrome.windows.create({ url, type: 'normal' });
  }
  await storage.set({ firstSetupOpened: true });
}

chrome.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
  void showLockMenu();
  void startBackupAlarm().catch(() => {});
  void recordInstall(reason, previousVersion, chrome.runtime.getManifest().version).catch(() => {});
  void openFirstSetup(reason).catch(error => console.error('bleib could not open setup', error));
  // After an update, open AI tabs get the new version instead of going silent.
  void restoreProviderScripts().then(() => reason === 'update' ? injectAfterUpdate() : undefined)
    .catch(error => console.error('bleib could not restore chat access', error));
});
chrome.runtime.onStartup.addListener(() => {
  void releaseImportClipboard();
  void showLockMenu();
  void startBackupAlarm().catch(() => {});
  void restoreProviderScripts().catch(error => console.error('bleib could not restore chat access', error));
});

function keyCommand(command: string, tab?: chrome.tabs.Tab) {
  if (command === 'lock') void serialize(lockNow).catch(() => {});
  if (command !== 'add-details') return;
  void (async () => {
    const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
    if (active?.id === undefined || !active.url || !destination(active.url)) return;
    await chrome.tabs.sendMessage(active.id, { action: 'add-shortcut', href: active.url }, { frameId: 0 });
  })().catch(() => {});
}
chrome.commands.onCommand.addListener(keyCommand);
// Headless Chrome delivers neither browser keys nor the toolbar icon's menu, so fixture builds let the real-Chrome
// tests press them through the same handlers.
// A CDP-loaded extension doesn't come back after runtime.reload(), so the update's injection is pressed the same way.
if (FIXTURE_ORIGIN) Object.assign(globalThis, { bleibBrowserEvents: { command: keyCommand, menu: lockMenuClicked, menuEnabled: () => lockMenuEnabled,
  updated: injectAfterUpdate } });

// The lock check that the deadline alarm, or any idle change, runs: ready() removes the key once the deadline passed,
// and a deadline that moved since gets its alarm again.
function checkDeadline() {
  return serialize(async () => {
    if (!await erasePending() && await vault.ready().catch(() => undefined)) await scheduleLock(vault.unlockDeadline());
  });
}
chrome.alarms?.onAlarm.addListener(({ name }) => {
  if (name === lockAlarm) void checkDeadline().catch(() => {});
  else if (isBackupAlarm(name)) queue = queue.then(() => scheduledBackup(vault)).catch(() => {});
  else void serialize(() => mcp.alarm(name)).catch(() => {});
});
// L3: tabs hear about changes their page cannot see: lock, access, and the person's pauses and exclusions.
function statusesChanged(changes: Record<string, chrome.storage.StorageChange>, area: string) {
  const keys = Object.keys(changes);
  return area === 'session' ? keys.includes('vaultUnlock')
    : area === 'local' && keys.some(key => key === askPreferencesKey || key.startsWith('muted:') ||
      ['providerTextConsentV1', 'providerPermissionsChanged'].includes(key));
}
// The worker owns Chat Access consent, the pauses and the ask's exclusions from its first start,
// and puts their storage.local mirror back whenever anything else rewrites it.
void erasePending().then(pending => pending ? undefined : adoptMirrored(['providerTextConsentV1', 'askPreferencesV1', ...sites.map(site => `muted:${site}`)])).catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') void erasePending().then(pending => pending ? undefined : restoreMirror(changes)).catch(() => {});
  if (statusesChanged(changes, area)) void serialize(async () => pushStatuses(Boolean(await vault.ready().catch(() => undefined)))).catch(() => {});
  if (area === 'session' && changes.vaultUnlock && Boolean(changes.vaultUnlock.newValue) !== Boolean(changes.vaultUnlock.oldValue)) {
    updateLockMenu(Boolean(changes.vaultUnlock.newValue));
  }
  if (area === 'session' && changes.vaultUnlock?.newValue && !changes.vaultUnlock.oldValue) {
    void serialize(() => mcp.syncRules(true)).catch(() => {});
    void serialize(returnAfterUnlock).catch(() => {});
  }
  if (area === 'session' && changes.vaultUnlock?.oldValue && !changes.vaultUnlock.newValue) {
    invalidateReleases();
    void serialize(() => mcp.refresh()).catch(() => {});
  }
});
void mcp.start().catch(() => {});

chrome.permissions.onRemoved.addListener(({ origins, permissions }) => {
  if (FIREFOX && origins?.includes(passkeyOriginPermission)) void serialize(syncSiteMarker).catch(() => {});
  if (permissions?.includes('nativeMessaging')) {
    invalidateReleases();
    mcp.stop();
    void serialize(async () => {
      await memoryStorage.remove(appConnectionsKey);
      await mcp.refresh();
    }).catch(() => {});
  }
  const affected = sites.filter(site => origins?.includes(sitePattern(site)));
  if (!affected.length) return;
  invalidateReleases();
  tickets.clear();
  void serialize(async () => {
    if (await erasePending()) return;
    await Promise.all(affected.map(renewProviderScope));
    await providerPermissionsChanged();
  }).catch(() => {});
});
chrome.permissions.onAdded.addListener(({ origins, permissions }) => {
  if (FIREFOX && origins?.includes(passkeyOriginPermission)) void serialize(syncSiteMarker).catch(() => {});
  if (permissions?.includes('nativeMessaging')) void mcp.start().catch(() => {});
  if (!sites.some(site => origins?.includes(sitePattern(site)))) return;
  queue = queue.then(async () => {
    const pending = (await memoryStorage.get(popupSiteKey))[popupSiteKey] as PendingSiteRequest | undefined;
    if (pending && sites.includes(pending.site) && origins?.includes(sitePattern(pending.site))) await openRequestedSite(pending.site);
    await providerPermissionsChanged();
  }).catch(() => {});
});

// Lock with the device, as the keychain does when the screen locks, unless the person switched that off.
// Every other change (idle, active) runs the deadline check, which catches what the alarm's coarse timing misses.
chrome.idle?.onStateChanged.addListener(state => {
  if (state === 'locked') void serialize(async () => { if ((await vault.lockSettings()).withDevice) await lockNow(); }).catch(() => {});
  else void checkDeadline().catch(() => {});
});
chrome.contextMenus.onClicked.addListener(lockMenuClicked);
chrome.windows.onRemoved.addListener(id => {
  void memoryStorage.get(unlockReturnKey).then(async stored => {
    if ((stored[unlockReturnKey] as UnlockReturn | undefined)?.window === id) await memoryStorage.remove(unlockReturnKey);
  }).catch(() => {});
  // An approval window closed without a decision hands over to the next request waiting.
  void serialize(async () => {
    const saved = (await memoryStorage.get(approvalReturnKey))[approvalReturnKey] as ApprovalReturn | undefined;
    if (saved?.window !== id) return;
    await memoryStorage.remove(approvalReturnKey);
    if (saved.queue?.length) await nextApproval(saved.queue);
  }).catch(() => {});
});

chrome.downloads.onChanged.addListener(delta => { void watchExport(delta)?.catch(() => {}); });
chrome.tabs.onRemoved.addListener(tab => {
  privateAsk.close(tab);
  void memoryStorage.remove([...sites.map(site => tabAccountKey(tab, site)), restoredDraftKey(tab)]).catch(() => {});
  void forgetTab(tab).catch(() => {});
  void serialize(() => tourTabClosed(tab)).catch(() => {});
});
