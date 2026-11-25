import { sha256 } from '../../wallet/src/primitives';
import { destination, surface, visible } from './providers';

export type ChatScope = { href: string; document: string; recipient?: string };

function unique(selector: string) {
  const candidates = [...document.querySelectorAll<HTMLElement>(selector)].filter(visible);
  return candidates.length === 1 ? candidates[0] : undefined;
}

function workspace(site: 'chatgpt' | 'claude') {
  const account = site === 'chatgpt'
    ? unique('[data-testid="profile-button"][data-account-id][data-workspace-id]')
    : unique('[data-testid="user-menu-trigger"][data-account-id][data-organization-id]');
  const accountId = account?.dataset.accountId;
  const workspaceId = site === 'chatgpt' ? account?.dataset.workspaceId : account?.dataset.organizationId;
  const identifier = /^[A-Za-z0-9_-]{8,100}$/u;
  if (accountId && workspaceId && identifier.test(accountId) && identifier.test(workspaceId)) return sha256(accountId + '\0' + workspaceId);
}

function googleAccount() {
  const link = unique('a[href^="https://accounts.google.com/SignOutOptions?"][aria-label]');
  const label = link?.getAttribute('aria-label');
  const address = /\(([\w.+-]{1,64}@[\w.-]{1,190}\.[a-z]{2,})\)$/iu.exec(label ?? '')?.[1];
  if (address) return sha256(address.toLowerCase());
}

// The hostname is insufficient to bind Automatic. Unknown or ambiguous accounts always ask.
export function currentRecipient() {
  if (FIXTURE_ORIGIN && location.origin === FIXTURE_ORIGIN) {
    const recipient = document.querySelectorAll<HTMLElement>('[data-fixture-recipient]');
    const id = recipient.length === 1 ? recipient[0]?.dataset.fixtureRecipient : undefined;
    return id && /^[A-Za-z0-9_-]{1,100}$/u.test(id) ? sha256(id) : undefined;
  }
  const site = destination(location.href)?.site;
  if (site === 'gemini') return googleAccount();
  if (site) return workspace(site);
}

export function matchesChat(scope: ChatScope, documentKey: string) {
  return scope.href === location.href && scope.document === documentKey &&
    scope.recipient === currentRecipient() && surface(destination(scope.href)).state === 'chat';
}
