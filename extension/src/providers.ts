import replyModes from './import-reply-modes.json';

declare global {
  const FIREFOX: boolean;
  const FIXTURE_COPY_ONLY_IMPORT: Site | '';
}

export const providers = {
  // Role and ARIA first, then each older layout (spike, 29 Nov 2026: ChatGPT's composer lost #prompt-textarea in main).
  chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com', chat: '/',
    composer: ['[role="textbox"][contenteditable="true"][data-composer-markdown]', 'main #prompt-textarea', '#prompt-textarea[contenteditable="true"]'], route: /^(?:\/|\/c\/[\w-]+\/?|\/g\/[\w-]+(?:\/c\/[\w-]+)?\/?)$/ },
  claude: { name: 'Claude', origin: 'https://claude.ai', chat: '/new',
    composer: ['[role="textbox"].tiptap.ProseMirror[contenteditable="true"]', '.tiptap.ProseMirror[contenteditable="true"], .ProseMirror[contenteditable="true"][data-placeholder]'],
    route: /^(?:\/|\/new\/?|\/chat\/[\w-]+\/?)$/ },
  gemini: { name: 'Gemini', origin: 'https://gemini.google.com', chat: '/app',
    // Observed 1 December: the signed-in page also uses a labelled editable div inside main's form, with no rich-textarea.
    composer: ['[data-test-id="prompt-input"][contenteditable="true"]', 'rich-textarea [role="textbox"][contenteditable="true"]', 'rich-textarea .ql-editor[contenteditable="true"]',
      'main form [role="textbox"][contenteditable="true"][aria-label="Ask Gemini"]'],
    route: /^\/app(?:\/[\w-]+)?\/?$/ },
} as const;

export type Site = keyof typeof providers;
export const sites = Object.keys(providers) as Site[];

// The build can exercise one copy-only provider in offline fixtures.
export const autoReadReply: Readonly<Record<Site, boolean>> = typeof FIXTURE_COPY_ONLY_IMPORT !== 'undefined' && FIXTURE_COPY_ONLY_IMPORT
  ? { ...replyModes, [FIXTURE_COPY_ONLY_IMPORT]: false }
  : replyModes;

// Each AI's own sign-in page, by its known address: bleib opens it and never points at or clicks the AI's own buttons
// (founder). Google's sign-in returns to Gemini by itself.
const logins: Record<Site, string> = {
  chatgpt: 'https://chatgpt.com/auth/login',
  claude: 'https://claude.ai/login',
  gemini: 'https://accounts.google.com/ServiceLogin?passive=1209600&osid=1&continue=https://gemini.google.com/app',
};
export const loginUrl = (site: Site) => FIXTURE_ORIGIN ? `${FIXTURE_ORIGIN}/${site}/login` : logins[site];

export function destination(href: string): { site: Site; path: string; hash: string } | undefined {
  const url = new URL(href);
  if (FIXTURE_ORIGIN && url.origin === FIXTURE_ORIGIN) {
    const route = /^\/(chatgpt|claude|gemini)(\/.*)$/.exec(url.pathname);
    if (route) return { site: route[1] as Site, path: route[2]!, hash: url.hash };
  }
  const site = sites.find(key => providers[key].origin === url.origin);
  if (site) return { site, path: url.pathname, hash: url.hash };
}

export function visible(node: HTMLElement) {
  return node.isConnected && node.getClientRects().length > 0 &&
    !node.closest('[inert], [aria-hidden="true"], [hidden]') &&
    getComputedStyle(node).visibility === 'visible';
}

const visibleMatches = (root: ParentNode, selector: string) =>
  [...root.querySelectorAll<HTMLElement>(selector)].filter(visible);

// The one composer on the page: the first selector in the chain that finds exactly one usable message box.
export function composer(site: Site, root: Document = document) {
  for (const selector of providers[site].composer) {
    const matches = visibleMatches(root, selector).filter(node =>
      node instanceof HTMLTextAreaElement ? !node.readOnly && !node.disabled
        : node.getAttribute('contenteditable') === 'true' && node.isContentEditable);
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return undefined;
  }
  return undefined;
}

// The page's own account control: signed-out ChatGPT and Gemini still show a composer, so bleib drafts nothing until
// this is there (spike, 29 Nov 2026).
const accounts: Record<Site, string> = {
  chatgpt: 'button[aria-label="Open profile menu"], [data-testid="accounts-profile-button"], [data-testid="profile-button"]',
  claude: '[data-testid="user-menu-button"]',
  gemini: 'a[aria-label^="Google Account"], a[aria-label^="Google-Konto"]',
};
export const signedIn = (site: Site, root: Document = document) => Boolean(root.querySelector(accounts[site]));

export function chatSessionPresent(site: Site, root: Document = document) {
  if (signedIn(site, root)) return true;
  if (site !== 'claude') return false;
  // Claude hides its profile control in incognito. This exact control informs chat status, never identity or import.
  const exits = visibleMatches(root, 'button[aria-label="Exit incognito"]');
  return exits.length === 1 && !exits[0]!.matches(':disabled, [aria-disabled="true"]');
}

export function surface(route: ReturnType<typeof destination>, root: Document = document) {
  if (!route) return { state: 'paused' } as const;
  const { site, path, hash } = route;
  if (site === 'chatgpt' && (/^#settings/i.test(hash) || visibleMatches(root, '[role="dialog"], dialog[open]').length)) {
    return { state: 'paused' } as const;
  }
  const editor = providers[site].route.test(path) && composer(site, root);
  return editor ? { state: 'chat', editor } as const : { state: 'paused' } as const;
}
