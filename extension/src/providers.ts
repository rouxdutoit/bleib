export const providers = {
  chatgpt: { name: 'ChatGPT', origin: 'https://chatgpt.com', chat: '/', memory: '/#settings/Personalization',
    composer: 'main #prompt-textarea', route: /^(?:\/|\/c\/[\w-]+\/?|\/g\/[\w-]+(?:\/c\/[\w-]+)?\/?)$/ },
  claude: { name: 'Claude', origin: 'https://claude.ai', chat: '/new', memory: '/settings/your-claude',
    composer: '.tiptap.ProseMirror[contenteditable="true"], .ProseMirror[contenteditable="true"][data-placeholder]',
    route: /^(?:\/|\/new\/?|\/chat\/[\w-]+\/?)$/ },
  gemini: { name: 'Gemini', origin: 'https://gemini.google.com', chat: '/app', memory: '/saved-info',
    composer: 'rich-textarea .ql-editor[contenteditable="true"], rich-textarea [role="textbox"][contenteditable="true"]',
    route: /^\/app(?:\/[\w-]+)?\/?$/ },
} as const;

export type Site = keyof typeof providers;
export const sites = Object.keys(providers) as Site[];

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

const memoryHeading: Record<Site, RegExp> = {
  chatgpt: /^(?:saved memories|manage memories|memory summary|gespeicherte erinnerungen|erinnerungen verwalten|erinnerungsübersicht)$/i,
  claude: /^(?:your memory|claude['’]s memory|what claude remembers about you|deine erinnerungen|was claude über dich weiß)$/i,
  gemini: /^(?:saved info|saved information|your instructions for gemini|gespeicherte informationen|meine anweisungen für gemini)$/i,
};
const emptyMemory = /^(?:no saved memories(?: yet)?|nothing saved yet|no saved info(?: yet)?|no instructions yet|claude doesn['’]t remember anything yet|keine gespeicherten erinnerungen|noch keine anweisungen)[.!]?$/i;
const entryAction = /^(?:delete|remove|edit)(?: (?:saved )?(?:memory|instruction|info|information|topic))?$|^(?:löschen|entfernen|bearbeiten)$/i;

function memoryPanel(site: Site, route: ReturnType<typeof destination>, root: Document) {
  if (!route) return;
  if (site === 'claude' && !/^\/settings\/(?:your-claude|memory|capabilities|personalization)\/?$/.test(route.path)) return;
  if (site === 'gemini' && !/^\/(?:saved[-_]info|personal[-_]context)\/?$/.test(route.path)) return;
  const headings = visibleMatches(root, 'h1, h2, h3, h4, [role="heading"]')
    .filter(node => memoryHeading[site].test(node.textContent?.trim() ?? ''));
  if (headings.length !== 1) return;
  return headings[0]?.closest<HTMLElement>(site === 'chatgpt'
    ? '[role="dialog"], dialog[open]' : '[role="dialog"], dialog[open], section, main');
}

function memoryRows(panel: HTMLElement) {
  const actions = visibleMatches(panel, 'button[aria-label], button[title]').filter(button =>
    entryAction.test(button.getAttribute('aria-label') ?? button.getAttribute('title') ?? ''));
  const items = actions.map(button => button.closest<HTMLElement>(
    'li, [role="listitem"], tr, [data-testid*="memory-item"], [data-testid*="saved-info-item"], [data-testid="memory-topic"]'));
  if (items.some(row => !row)) return;
  return Array.from(new Set(items.filter(row => row !== null)));
}

function summaryNodes(panel: HTMLElement, site: Site) {
  if (site === 'gemini') return [];
  return visibleMatches(panel, 'textarea[readonly], [data-testid="memory-summary"], [role="tabpanel"] [data-testid="memory-topic-content"]');
}

function recognizedMemory(panel: HTMLElement, site: Site) {
  return Boolean(memoryRows(panel)?.length || summaryNodes(panel, site).length === 1 ||
    visibleMatches(panel, 'p, [role="status"]').some(el => emptyMemory.test(el.innerText.trim())));
}

function listedMemories(rows: HTMLElement[]) {
  return rows.map(row => {
    const cells = visibleMatches(row, 'p, [data-testid="memory-content"], [data-testid="saved-info-content"], [role="cell"]:first-child')
      .filter(node => !node.closest('button'));
    return cells.length === 1 ? cells[0]!.innerText.trim() : '';
  });
}

export function memories(site: Site, route = destination(location.href), root: Document = document) {
  const panel = memoryPanel(site, route, root);
  if (!panel || !recognizedMemory(panel, site)) return;
  let entries = listedMemories(memoryRows(panel) ?? []);
  if (!entries.length) {
    const [summary] = summaryNodes(panel, site);
    if (summary) {
      const text = summary instanceof HTMLTextAreaElement ? summary.value : summary.innerText;
      entries = text.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-*•]|\d+[.)])\s+/u, ''))
        .filter(line => line && !/^(?:#|.{1,80}:$)/u.test(line));
    }
  }
  if (entries.length > 100 || entries.some(text => text.length < 2 || text.length > 8000)) return;
  if (!entries.length && !visibleMatches(panel, 'p, [role="status"]').some(el => emptyMemory.test(el.innerText.trim()))) return;
  return entries;
}

export function surface(route: ReturnType<typeof destination>, root: Document = document) {
  if (!route) return { state: 'paused' } as const;
  const { site, path, hash } = route;
  const panel = memoryPanel(site, route, root);
  if (panel && recognizedMemory(panel, site)) return { state: 'memory', panel } as const;
  if (site === 'chatgpt' && (/^#settings/i.test(hash) || visibleMatches(root, '[role="dialog"], dialog[open]').length)) {
    return { state: 'paused' } as const;
  }
  const editor = providers[site].route.test(path) && composer(site, root);
  return editor ? { state: 'chat', editor } as const : { state: 'paused' } as const;
}
