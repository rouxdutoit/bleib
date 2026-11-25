import { sha256 } from '../../wallet/src/primitives';
import { destination, surface, visible, type Site } from './providers';

export type ChatScope = { href: string; document: string; recipient?: string };

const profileSelectors = {
  chatgpt: '[data-testid="profile-button"], [data-testid="accounts-profile-button"]',
  claude: '[data-testid="user-menu-trigger"], [data-testid="user-menu-button"], [data-testid="user-menu"]',
};
const googleProfile = 'a[href^="https://accounts.google.com/SignOutOptions?"][aria-label], #gb [aria-label^="Google Account:"]';
const identifier = /^[A-Za-z0-9_-]{8,100}$/u;
const email = /^[\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,}$/iu;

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
  if (/^\/u\/[\w-]{1,80}\/?$/u.test(link.pathname)) return { personal: true } as const;
  const workspace = /^\/w\/([\w-]{1,80})\/[\w-]{1,80}\/?$/u.exec(link.pathname)?.[1];
  if (workspace) return { personal: false, workspace } as const;
}

function workspaceScope(site: 'chatgpt' | 'claude', url: URL, root: Document) {
  const profile = unique(root, profileSelectors[site]);
  if (!profile) return;
  const { accountId, email: address, workspaceId, workspaceType, organizationId, organizationType } = profile.dataset;
  if (accountId !== undefined && !identifier.test(accountId)) return;
  const account = accountId ?? (address && email.test(address) ? address.toLowerCase() : undefined);
  if (!account) return;
  const workspace = site === 'chatgpt' ? workspaceId : organizationId;
  const kind = site === 'chatgpt' ? workspaceType : organizationType;
  const link = site === 'chatgpt' ? ownChatGptProfileLink(profile, url) : undefined;
  if (kind === 'personal' && link?.personal === false || kind && kind !== 'personal' && link?.personal === true) return;
  if (workspace !== undefined) {
    if (identifier.test(workspace)) return sha256(account + '\0' + workspace);
    return;
  }
  if (link?.personal === false && kind !== 'personal') return sha256(account + '\0profile-workspace\0' + link.workspace);
  // One account can select multiple workspaces without changing the chat URL.
  if (kind === 'personal') return sha256(account + '\0personal');
}

function googleAccount(url: URL, root: Document) {
  const profile = unique(root, googleProfile);
  const address = /\(([^()]+)\)$/u.exec(profile?.getAttribute('aria-label')?.trim() ?? '')?.[1]?.toLowerCase();
  if (!address || !email.test(address)) return;
  const hints = [...url.searchParams.getAll('authuser'), ...(/^\/u\/(\d+)\//u.exec(url.pathname)?.slice(1) ?? [])];
  const href = profile?.getAttribute('href');
  const menu = href ? new URL(href, url) : undefined;
  const menuHint = menu?.origin === 'https://accounts.google.com' && menu.pathname === '/SignOutOptions'
    ? menu.searchParams.get('authuser') : undefined;
  if (new Set(hints).size > 1 || hints.some(hint => email.test(hint)
    ? hint.toLowerCase() !== address : !/^\d{1,3}$/u.test(hint) || menuHint !== hint)) return;
  // The address identifies the Google account. Numbered sign-in slots can be reused.
  return sha256(address);
}

export function providerRecipient(site: Site, url: URL, root: Document) {
  try {
    return site === 'gemini' ? googleAccount(url, root) : workspaceScope(site, url, root);
  } catch { return undefined; }
}

// The hostname is insufficient to bind Automatic. Unknown or ambiguous accounts always ask.
export function currentRecipient() {
  if (FIXTURE_ORIGIN && location.origin === FIXTURE_ORIGIN) {
    const recipient = document.querySelectorAll<HTMLElement>('[data-fixture-recipient]');
    const id = recipient.length === 1 ? recipient[0]?.dataset.fixtureRecipient : undefined;
    return id && /^[A-Za-z0-9_-]{1,100}$/u.test(id) ? sha256(id) : undefined;
  }
  const site = destination(location.href)?.site;
  if (site) return providerRecipient(site, new URL(location.href), document);
}

export function matchesChat(scope: ChatScope, documentKey: string) {
  return scope.href === location.href && scope.document === documentKey &&
    scope.recipient === currentRecipient() && surface(destination(scope.href)).state === 'chat';
}
