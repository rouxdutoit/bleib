import { sha256 } from '../../wallet/src/primitives';
import { destination, surface, visible, type Site } from './providers';

export type ChatScope = { href: string; document: string; recipient?: string };

const profileSelectors = {
  chatgpt: '[data-testid="profile-button"], [data-testid="accounts-profile-button"]',
  claude: '[data-testid="user-menu-trigger"], [data-testid="user-menu-button"], [data-testid="user-menu"]',
};
const googleProfile = 'a[href^="https://accounts.google.com/SignOutOptions?"][aria-label], #gb [aria-label^="Google Account:"]';
const fixtureProfile = '[data-fixture-recipient]';
// ChatGPT Business and Enterprise name the workspace in a switcher. These test ids are bleib's best reading of ChatGPT's
// markup and are checked on signed-in accounts with tools/scope-check.js; a page without them asks instead.
const workspaceSwitcher = '[data-testid="workspace-switcher"], [data-testid="workspace-switcher-button"]';
const identifier = /^[A-Za-z0-9_-]{8,100}$/u;
const email = /^[\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,}$/iu;
type Evidence = { recipient: string; identity: string; nodes: HTMLElement[]; corroboration?: string };

function unique(root: Document, selector: string) {
  const candidates = [...root.querySelectorAll<HTMLElement>(selector)]
    .filter(node => visible(node) && !node.closest('[contenteditable="true"], [role="textbox"]'));
  return candidates.length === 1 ? candidates[0] : undefined;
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
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(profileSelectors[site]))
    .filter(node => visible(node) && !node.closest('[contenteditable="true"], [role="textbox"]'));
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

function googleAccount(url: URL, root: Document): Evidence | undefined {
  const profile = unique(root, googleProfile);
  const address = /\(([^()]+)\)$/u.exec(profile?.getAttribute('aria-label')?.trim() ?? '')?.[1]?.toLowerCase();
  if (!profile || !address || !email.test(address)) return;
  const hints = [...url.searchParams.getAll('authuser'), ...(/^\/u\/(\d+)\//u.exec(url.pathname)?.slice(1) ?? [])];
  const href = profile?.getAttribute('href');
  const menu = href ? new URL(href, url) : undefined;
  const menuHint = menu?.origin === 'https://accounts.google.com' && menu.pathname === '/SignOutOptions'
    ? menu.searchParams.get('authuser') : undefined;
  if (new Set(hints).size > 1 || hints.some(hint => email.test(hint)
    ? hint.toLowerCase() !== address : !/^\d{1,3}$/u.test(hint) || menuHint !== hint)) return;
  // The address identifies the Google account. Numbered sign-in slots can be reused.
  const recipient = sha256(address);
  return { recipient, identity: recipient, nodes: [profile], corroboration: hints.length ? sha256(hints[0]!.toLowerCase()) : undefined };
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

// ChatGPT draws its sidebar after the document has loaded. bleib watches from the load, so a profile control that
// appears in the first seconds is one it saw arrive, and is judged from then on as one present at load.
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
  if (site !== 'chatgpt' || current) return { stable: () => false, watching: () => false };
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
  const selector = initial.corroboration === 'fixture' ? fixtureProfile : site === 'gemini' ? googleProfile
    : site === 'chatgpt' ? `${profileSelectors.chatgpt}, ${workspaceSwitcher}` : profileSelectors[site];
  let changed = false;
  function stop() { changed = true; observer.disconnect(); }
  function accountChanged() {
    if (changed) return;
    stop();
    onChanged();
  }
  function sameObservation() {
    const current = currentEvidence();
    return current?.identity === initial.identity &&
      current.corroboration === initial.corroboration &&
      current.nodes.length === initial.nodes.length && current.nodes.every((node, index) => node === initial.nodes[index]);
  }
  function inspect(records: MutationRecord[]) {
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
    if (changed) return false;
    if (!sameObservation()) {
      accountChanged();
      return false;
    }
    return recipient !== undefined && recipient === currentEvidence()?.recipient;
  }
  navigation?.addEventListener('currententrychange', () => stable(), { signal });
  window.addEventListener('pagehide', stop, { signal, once: true });
  signal.addEventListener('abort', stop, { once: true });
  return stable;
}

export function matchesChat(scope: ChatScope, documentKey: string) {
  return scope.href === location.href && scope.document === documentKey &&
    scope.recipient === currentRecipient() && surface(destination(scope.href)).state === 'chat';
}
