import { sha256 } from '../../wallet/src/primitives';
import { destination, surface, visible, type Site } from './providers';

export type ChatScope = { href: string; document: string; recipient?: string };

const profileSelectors = {
  chatgpt: '[data-testid="profile-button"], [data-testid="accounts-profile-button"]',
  claude: '[data-testid="user-menu-trigger"], [data-testid="user-menu-button"], [data-testid="user-menu"]',
};
const googleBarLabel = '#gb :is([aria-label^="Google Account:"], [aria-label^="Google-Konto:"])';
const googleProfile = 'a[href^="https://accounts.google.com/SignOutOptions?"][aria-label], #gb :is([aria-label^="Google Account:"], [aria-label^="Google-Konto:"])';
// December 2026: Gemini's own account menu repeats the Google bar's label, outside the bar.
const geminiAccountMenu = 'a[gem-open-account-menu]:is([aria-label^="Google Account:"], [aria-label^="Google-Konto:"])';
const googleControls = `${googleProfile}, ${geminiAccountMenu}`;
// December 2026: ChatGPT's profile control carries no account; the page's own bootstrap data names it (see chatGptBootstrap).
const chatGptProfileMenu = 'button[aria-label="Open profile menu"]';
const chatGptBootstrap = 'script#client-bootstrap';
const fixtureProfile = '[data-fixture-recipient]';
// ChatGPT Business and Enterprise name the workspace in a switcher. These test ids are bleib's best reading of ChatGPT's
// markup and are checked on signed-in accounts with tools/scope-check.js; a page without them asks instead.
const workspaceSwitcher = '[data-testid="workspace-switcher"], [data-testid="workspace-switcher-button"]';
const identifier = /^[A-Za-z0-9_-]{8,100}$/u;
const email = /^[\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,}$/iu;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const identityData = ['accountId', 'email', 'workspaceId', 'workspaceType', 'organizationId', 'organizationType'];
type Evidence = { recipient: string; identity: string; nodes: HTMLElement[]; corroboration?: string };

function shown(root: Document, selector: string) {
  return [...root.querySelectorAll<HTMLElement>(selector)]
    .filter(node => visible(node) && !node.closest('[contenteditable="true"], [role="textbox"]'));
}

function ownChatGptProfileLink(profile: HTMLElement, url: URL) {
  const href = profile.getAttribute('href');
  if (profile.tagName !== 'A' || !href) return;
  const link = new URL(href, url);
  if (link.origin !== url.origin) return;
  const personal = /^\/u\/([\w-]{1,80})\/?$/u.exec(link.pathname);
  if (personal) return { personal: true, account: personal[1]! } as const;
  const team = /^\/w\/([\w-]{1,80})\/([\w-]{1,80})\/?$/u.exec(link.pathname);
  if (team) return { personal: false, workspace: team[1]!, account: team[2]! } as const;
}

function readProfile(site: 'chatgpt' | 'claude', url: URL, profile: HTMLElement) {
  const { accountId, email: address, workspaceId, workspaceType, organizationId, organizationType } = profile.dataset;
  if (accountId !== undefined && !identifier.test(accountId)) return;
  const account = accountId ?? (site === 'claude' && address && email.test(address) ? address.toLowerCase() : undefined);
  if (!account) return;
  const workspace = site === 'chatgpt' ? workspaceId : organizationId;
  const kind = site === 'chatgpt' ? workspaceType : organizationType;
  const link = site === 'chatgpt' ? ownChatGptProfileLink(profile, url) : undefined;
  if (link && account !== link.account) return;
  if (kind === 'personal' && link?.personal === false || kind && kind !== 'personal' && link?.personal === true) return;
  if (workspace && link?.personal === false && workspace !== link.workspace) return;
  if (workspace !== undefined) {
    if (kind !== 'personal' && identifier.test(workspace)) return {
      key: sha256(account + '\0' + workspace), link: link?.personal === false, canonicalAccount: Boolean(accountId),
    };
    return;
  }
  if (link?.personal === false && kind !== 'personal' && identifier.test(link.workspace)) {
    return { key: sha256(account + '\0' + link.workspace), canonicalAccount: true };
  }
  // One account can select multiple workspaces without changing the chat URL.
  if (kind === 'personal') return { key: sha256(account + '\0personal'), link: link?.personal === true, canonicalAccount: Boolean(accountId) };
}

function workspaceScope(site: 'chatgpt' | 'claude', url: URL, root: Document): Evidence | undefined {
  const nodes = shown(root, profileSelectors[site]);
  // A control that carries any account detail is judged on those details alone; the page's stored account is only read
  // when every profile control is bare, so it can never outvote a control that disagrees.
  const bare = nodes.every(node => identityData.every(key => node.dataset[key] === undefined) && node.getAttribute('href') === null);
  if (bare) return site === 'chatgpt' ? bootstrapScope(root) : storedClaudeScope(root, nodes);
  // ChatGPT's bootstrap and an older profile control key the account differently, so both together cannot be reconciled.
  if (site === 'chatgpt' && root.querySelectorAll(chatGptBootstrap).length) return;
  const markers = nodes.map(node => readProfile(site, url, node));
  const primary = markers[0];
  if (!primary || nodes.length > 2 || markers.some(marker => marker?.key !== primary.key)) return;
  // Distinct provider controls must report the same complete scope. Two copies of one control do not count.
  const paired = nodes.length === 2 && !nodes[0]!.contains(nodes[1]!) && !nodes[1]!.contains(nodes[0]!) &&
    nodes[0]!.getAttribute('data-testid') !== nodes[1]!.getAttribute('data-testid');
  if (nodes.length > 1 && !paired) return;
  const corroboration = paired && markers.every(marker => marker?.canonicalAccount) ? 'matched-controls'
    : primary.link ? 'matched-profile-link' : undefined;
  if (site === 'chatgpt' && !corroboration) return;
  return { recipient: primary.key, identity: primary.key, nodes, corroboration };
}

// Objects stored under `key` within the first levels of the bootstrap data.
function within(value: unknown, key: string, depth = 3): Record<string, unknown>[] {
  if (!value || typeof value !== 'object' || Array.isArray(value) || depth < 0) return [];
  const record = value as Record<string, unknown>;
  const own = record[key];
  return [...(own && typeof own === 'object' && !Array.isArray(own) ? [own as Record<string, unknown>] : []),
    ...Object.entries(record).flatMap(([name, child]) => name === key ? [] : within(child, key, depth - 1))];
}

const field = (value: unknown, ...path: string[]) => path.reduce<unknown>((at, name) =>
  at && typeof at === 'object' && !Array.isArray(at) ? (at as Record<string, unknown>)[name] : undefined, value);

let bootstrapCache: { node: HTMLScriptElement; text: string; scope?: { key: string; cookie?: string } } | undefined;

// ChatGPT, December 2026: the signed-in page embeds its session as JSON. Its session and its sidebar each name the user
// and account; both must agree and be well formed, and a visible profile control must show the person is signed in.
// The data is read here only and never leaves the page.
function bootstrapScope(root: Document): Evidence | undefined {
  const nodes = shown(root, chatGptProfileMenu);
  const scripts = root.querySelectorAll<HTMLScriptElement>(chatGptBootstrap);
  const node = scripts.length === 1 ? scripts[0] : undefined;
  if (!nodes.length || nodes.length > 2 || !node || node.type !== 'application/json' || node.closest('[contenteditable], [role="textbox"]')) return;
  const text = node.textContent ?? '';
  if (bootstrapCache?.node !== node || bootstrapCache.text !== text) {
    bootstrapCache = { node, text, scope: readBootstrap(text) };
  }
  const key = bootstrapCache.scope?.key;
  // The data is drawn once, at load. ChatGPT keeps the chosen account or workspace in its _account cookie, which the
  // data also records (real site, 14 Dec 2026): read again at every check, a switch without a reload means asking.
  const chosen = bootstrapCache.scope?.cookie;
  if (chosen !== undefined) {
    const cookies = (root.cookie ?? '').split(';').map(part => part.trim()).filter(part => part.startsWith('_account='))
      .map(part => part.slice('_account='.length));
    if (cookies.length !== 1 || cookies[0] !== chosen) return;
  }
  return key ? { recipient: key, identity: key, nodes, corroboration: 'bootstrap' } : undefined;
}

function readBootstrap(text: string) {
  if (text.length > 8_000_000) return;
  let data: unknown;
  try { data = JSON.parse(text); } catch { return; }
  // The top-level entry, or else the only one a few levels down; two candidates are a contradiction.
  const one = (key: string) => {
    const top = field(data, key);
    if (top && typeof top === 'object' && !Array.isArray(top)) return top;
    const found = within(data, key);
    return found.length === 1 ? found[0] : undefined;
  };
  const session = one('session');
  const sidebar = one('sidebarLayout');
  if (!session || !sidebar) return;
  const user = field(session, 'user', 'id');
  const account = field(session, 'account', 'id');
  const structure = field(session, 'account', 'structure');
  if (typeof user !== 'string' || !identifier.test(user) || typeof account !== 'string' || !uuid.test(account) ||
      typeof structure !== 'string' || !/^[a-z_-]{1,40}$/u.test(structure)) return;
  if (field(sidebar, 'userId') !== user || field(sidebar, 'accountId') !== account) return;
  // As readProfile keys it: one personal scope per user, a workspace by its account.
  const cookie = field(data, 'sessionCookieContext', 'account');
  return { key: sha256(user + '\0' + (structure === 'personal' ? 'personal' : account.toLowerCase())),
    cookie: typeof cookie === 'string' && cookie ? cookie : undefined };
}

// A stored value as Claude writes it: the bare string, or the string as JSON.
function storedString(value: string | null | undefined) {
  if (typeof value !== 'string') return;
  if (!value.startsWith('"')) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    return typeof parsed === 'string' ? parsed : undefined;
  } catch { return undefined; }
}

// Claude, December 2026: the user menu carries no account. The page keeps its active organisation in a cookie and in
// storage (where claude.ai adds a trailing "*", seen 14 Dec 2026), and its account in two storage entries; each pair
// must agree, with a visible user menu.
function storedClaudeScope(root: Document, nodes: HTMLElement[]): Evidence | undefined {
  if (!nodes.length || nodes.length > 2) return;
  const orgs = new Set((root.cookie ?? '').split(';').map(part => part.trim())
    .filter(part => part.startsWith('lastActiveOrg=')).map(part => part.slice('lastActiveOrg='.length).toLowerCase()));
  const storage = root.defaultView?.localStorage;
  if (orgs.size !== 1 || !storage) return;
  const org = [...orgs][0]!;
  const account = storedString(storage.getItem('__qk_hint_account_uuid'))?.toLowerCase();
  if (!uuid.test(org) || !account || !uuid.test(account) ||
      storedString(storage.getItem('shell:org'))?.toLowerCase().replace(/\*$/u, '') !== org ||
      storedString(storage.getItem('rq-cache-confirmed-account'))?.toLowerCase() !== account) return;
  const key = sha256(account + '\0' + org);
  return { recipient: key, identity: key, nodes, corroboration: 'storage-pair' };
}

const googleAddress = (node: HTMLElement) =>
  /\(([^()]+)\)$/u.exec(node.getAttribute('aria-label')?.trim() ?? '')?.[1]?.toLowerCase();

function googleAccount(url: URL, root: Document): Evidence | undefined {
  const nodes = shown(root, googleControls);
  // Gemini can keep the Google bar's copy of the label in the page but hidden (real site, 14 Dec 2026). With only
  // Gemini's own menu showing, that one bar label still pairs with it when it names the same address.
  if (nodes.length === 1 && nodes[0]!.getAttribute('gem-open-account-menu') !== null && !nodes[0]!.closest('#gb')) {
    const bar = [...root.querySelectorAll<HTMLElement>(googleBarLabel)].filter(node => !node.closest('[contenteditable="true"], [role="textbox"]'));
    if (bar.length === 1 && bar[0] !== nodes[0]) nodes.unshift(bar[0]!);
  }
  const addresses = nodes.map(googleAddress);
  const address = addresses[0];
  if (!nodes.length || nodes.length > 2 || !address || !email.test(address) || addresses.some(other => other !== address)) return;
  // Two labels count only as the Google bar's and Gemini's own account menu, neither inside the other, naming one address.
  const [first, second] = nodes;
  const inBar = (node: HTMLElement) => Boolean(node.closest('#gb'));
  const menu = (node: HTMLElement) => node.getAttribute('gem-open-account-menu') !== null && !inBar(node);
  const paired = Boolean(second && !first!.contains(second) && !second.contains(first!) &&
    (inBar(first!) && menu(second) || inBar(second) && menu(first!)));
  if (second && !paired) return;
  const hints = [...url.searchParams.getAll('authuser'), ...(/^\/u\/(\d+)\//u.exec(url.pathname)?.slice(1) ?? [])];
  const menuHints = new Set(nodes.flatMap(node => {
    const href = node.getAttribute('href');
    const link = href ? new URL(href, url) : undefined;
    return link?.origin === 'https://accounts.google.com' && link.pathname === '/SignOutOptions' ? [link.searchParams.get('authuser')] : [];
  }));
  const menuHint = menuHints.size === 1 ? [...menuHints][0] : undefined;
  if (new Set(hints).size > 1 || hints.some(hint => email.test(hint)
    ? hint.toLowerCase() !== address : !/^\d{1,3}$/u.test(hint) || menuHint !== hint)) return;
  // The address identifies the Google account. Numbered sign-in slots can be reused.
  const recipient = sha256(address);
  return { recipient, identity: recipient, nodes,
    corroboration: hints.length ? sha256(hints[0]!.toLowerCase()) : paired ? 'matched-controls' : undefined };
}

function evidence(site: Site, url: URL, root: Document) {
  try {
    if (site === 'gemini') return googleAccount(url, root);
    return workspaceScope(site, url, root);
  } catch { return undefined; }
}

export function providerRecipient(site: Site, url: URL, root: Document) {
  return evidence(site, url, root)?.recipient;
}

// What automatic adding is judged on: the recipient and whether two signals agree on it (tests and tools/scope-check).
export function providerScope(site: Site, url: URL, root: Document) {
  const found = evidence(site, url, root);
  return found && { recipient: found.recipient, corroborated: Boolean(found.corroboration) };
}

function currentEvidence(): Evidence | undefined {
  if (FIXTURE_ORIGIN && location.origin === FIXTURE_ORIGIN) {
    const recipients = document.querySelectorAll<HTMLElement>(fixtureProfile);
    const node = recipients.length === 1 ? recipients[0] : undefined;
    const id = node?.dataset.fixtureRecipient;
    return node && id && /^[A-Za-z0-9_-]{1,100}$/u.test(id) ? { recipient: sha256(id), identity: sha256(id), nodes: [node], corroboration: 'fixture' } : undefined;
  }
  const site = destination(location.href)?.site;
  if (site) return evidence(site, new URL(location.href), document);
}

// Automatic requires a corroborated recipient. The hostname alone cannot identify the account.
export function currentRecipient() {
  return currentEvidence()?.recipient;
}

const identityAttributes = ['data-testid', 'data-account-id', 'data-email', 'data-workspace-id', 'data-workspace-type',
  'data-organization-id', 'data-organization-type', 'data-fixture-recipient', 'href', 'aria-label', 'aria-controls', 'title'];
const visibilityAttributes = ['hidden', 'aria-hidden', 'inert', 'class', 'style', 'contenteditable', 'role'];

// ChatGPT and Claude draw their sidebar after the document has loaded. bleib watches from the load, so a profile control
// that appears in the first seconds is one it saw arrive, and is judged from then on as one present at load.
const lateProfile = 15_000;

export type AccountWatch = { stable: (recipient?: string) => boolean; watching: () => boolean };

export function observeAccount(signal: AbortSignal, onChanged: () => void, onSettled: () => void = () => {}): AccountWatch {
  const site = destination(location.href)?.site;
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const eligible = (current: Evidence | undefined) => Boolean(site && current?.corroboration &&
    !(site === 'gemini' && !navigation && current.corroboration !== 'fixture'));
  const current = currentEvidence();
  if (eligible(current)) {
    const stable = watchAccount(current!, site!, navigation, signal, onChanged);
    return { stable, watching: () => true };
  }
  // Every AI draws its account control after load (Gemini's menu too, real site 14 Dec 2026); one that arrives in the
  // first seconds is judged as one present at load. Only the page's first account can settle.
  if (!site || current) return { stable: () => false, watching: () => false };
  let stable: ((recipient?: string) => boolean) | undefined;
  let waiting = true;
  const arrival = new MutationObserver(() => {
    const found = currentEvidence();
    if (!eligible(found)) return;
    done();
    stable = watchAccount(found!, site, navigation, signal, onChanged);
    onSettled();
  });
  const timer = setTimeout(() => done(), lateProfile);
  function done() { waiting = false; arrival.disconnect(); clearTimeout(timer); }
  arrival.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  signal.addEventListener('abort', done, { once: true });
  window.addEventListener('pagehide', done, { signal, once: true });
  return { stable: recipient => stable?.(recipient) ?? false, watching: () => waiting || Boolean(stable) };
}

function watchAccount(initial: Evidence, site: Site, navigation: EventTarget | undefined, signal: AbortSignal, onChanged: () => void) {
  const selector = initial.corroboration === 'fixture' ? fixtureProfile : site === 'gemini' ? googleControls
    : site === 'chatgpt' ? `${profileSelectors.chatgpt}, ${workspaceSwitcher}, ${chatGptProfileMenu}, ${chatGptBootstrap}` : profileSelectors[site];
  let suspended = false;
  let changed = false;
  function stop() { changed = true; observer.disconnect(); }
  function accountChanged() {
    if (changed) return;
    stop();
    onChanged();
  }
  // ChatGPT's account comes from its startup data; its profile button only shows someone is signed in, and ChatGPT draws
  // that button again while it starts (real site, 14 Dec 2026). A redraw is no change; another account, a missing
  // button or a replaced startup script is.
  const bootstrap = initial.corroboration === 'bootstrap';
  function sameObservation() {
    const current = currentEvidence();
    return current?.identity === initial.identity &&
      current.corroboration === initial.corroboration && (bootstrap ||
      current.nodes.length === initial.nodes.length && current.nodes.every((node, index) => node === initial.nodes[index]));
  }
  function inspect(records: MutationRecord[]) {
    if (bootstrap) {
      if (records.some(record => record.type === 'childList' && [...record.addedNodes, ...record.removedNodes]
        .some(node => node instanceof Element && (node.matches(chatGptBootstrap) || node.querySelector(chatGptBootstrap))) ||
        record.type === 'characterData' && record.target.parentElement?.matches(chatGptBootstrap))) return accountChanged();
      if (records.length && !sameObservation()) accountChanged();
      return;
    }
    let checkVisibility = false;
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof Element) {
        const target = record.target;
        const attribute = record.attributeName!;
        if (record.oldValue === target.getAttribute(attribute)) continue;
        if (identityAttributes.includes(attribute) && (initial.nodes.includes(target as HTMLElement) || target.matches(selector))) return accountChanged();
        if (visibilityAttributes.includes(attribute) && initial.nodes.some(node => target.contains(node))) {
          if (attribute !== 'class' && attribute !== 'style') return accountChanged();
          checkVisibility = true;
        }
      }
      if (record.type === 'childList' && [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element &&
          (node.matches(selector) || node.querySelector(selector) || initial.nodes.some(source => node.contains(source))))) return accountChanged();
    }
    if (checkVisibility && !sameObservation()) accountChanged();
  }
  const observer = new MutationObserver(inspect);
  observer.observe(document, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: identityAttributes });
  const ancestors = new Set<HTMLElement>();
  for (const source of initial.nodes) {
    for (let node: HTMLElement | null = source; node; node = node.parentElement) ancestors.add(node);
  }
  for (const node of ancestors) observer.observe(node, { attributeOldValue: true,
    attributeFilter: [...visibilityAttributes, ...identityAttributes] });
  function stable(recipient = currentEvidence()?.recipient) {
    inspect(observer.takeRecords());
    if (changed || suspended) return false;
    if (!sameObservation()) {
      accountChanged();
      return false;
    }
    return recipient !== undefined && recipient === currentEvidence()?.recipient;
  }
  navigation?.addEventListener('currententrychange', () => stable(), { signal });
  // A cached document can return. Keep observing the original evidence so a changed account
  // cannot qualify as a fresh first account when the page is restored.
  window.addEventListener('pagehide', event => {
    if (!event.isTrusted) return;
    if (event.persisted) suspended = true;
    else stop();
  }, { signal });
  // A late profile can register this watch after the content listener. Resume it first.
  window.addEventListener('pageshow', event => {
    if (!event.isTrusted || !event.persisted || !suspended) return;
    suspended = false;
    stable();
  }, { signal, capture: true });
  signal.addEventListener('abort', stop, { once: true });
  return stable;
}

export function matchesChat(scope: ChatScope, documentKey: string) {
  return scope.href === location.href && scope.document === documentKey &&
    scope.recipient === currentRecipient() && surface(destination(scope.href)).state === 'chat';
}
