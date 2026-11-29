declare global { const FIREFOX: boolean; }

export const providers = {
  chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com', chat: '/',
    composer: 'main #prompt-textarea', route: /^(?:\/|\/c\/[\w-]+\/?|\/g\/[\w-]+(?:\/c\/[\w-]+)?\/?)$/ },
  claude: { name: 'Claude', origin: 'https://claude.ai', chat: '/new',
    composer: '.tiptap.ProseMirror[contenteditable="true"], .ProseMirror[contenteditable="true"][data-placeholder]',
    route: /^(?:\/|\/new\/?|\/chat\/[\w-]+\/?)$/ },
  gemini: { name: 'Gemini', origin: 'https://gemini.google.com', chat: '/app',
    composer: 'rich-textarea .ql-editor[contenteditable="true"], rich-textarea [role="textbox"][contenteditable="true"]',
    route: /^\/app(?:\/[\w-]+)?\/?$/ },
} as const;

export type Site = keyof typeof providers;
export const sites = Object.keys(providers) as Site[];

// Each AI's own sign-in page, by its known address: bleib opens it and never points at or clicks the AI's own buttons
// (founder, loop 5). Google's sign-in returns to Gemini by itself.
const logins: Record<Site, string> = {
  chatgpt: 'https://chatgpt.com/auth/login',
  claude: 'https://claude.ai/login',
  gemini: 'https://accounts.google.com/ServiceLogin?continue=https%3A%2F%2Fgemini.google.com%2Fapp',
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

export function composer(site: Site, root: Document = document) {
  const matches = visibleMatches(root, providers[site].composer).filter(node =>
    node instanceof HTMLTextAreaElement ? !node.readOnly && !node.disabled
      : node.getAttribute('contenteditable') === 'true' && node.isContentEditable);
  return matches.length === 1 ? matches[0] : undefined;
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
