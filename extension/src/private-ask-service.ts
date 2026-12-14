import { memoryCategory } from '../../wallet/src/memory-assistance';
import { kinds, type Kind } from '../../wallet/src/domain';
import type { Reply } from './messages';
import { privateAskPage, privateAskPort, type ButtonBox, type FramePill, type FromFrame, type ToFrame } from './private-ask-view';

// The worker's side of the private ask (founder, 30 Nov). The content script opens an ask for an offer that holds a
// Private detail; bleib's own frame on that tab then connects, and only it gets the words, from the wallet, here. Share
// arrives only from that frame (the content script can never share a Private detail: background.ts refuses its
// 'private' choice), and goes ahead only once the content script confirms the frame has sat still, uncovered and drawn
// as it is, for the settle time. Firefox presents the ask in bleib's own window.

export type AskTarget = { tab: number; href: string; document: string; recipient?: string; documentId?: string; site: string };
type Ask = {
  id: string; generation: string; target: AskTarget; ticket: string; draft: string; provider: string; pills: FramePill[]; state: 'ask' | 'sharing' | 'done';
  save?: true; reconnect?: true; rtl: boolean; frameNonce?: string; frame?: chrome.runtime.Port; window?: { id?: number; tab?: number; port?: chrome.runtime.Port };
};
export type AskWords = { index: number; kind: string; slot?: string; text: string; private?: true }[];
export type Check = { ok: boolean; steady?: boolean; clear?: boolean; drawn?: boolean; draft?: string };
type Deps = {
  generation: () => string | undefined;
  // The wallet's words for a ticket this tab holds.
  words: (target: AskTarget, ticket: string, draft: string) => Promise<AskWords | undefined>;
  // The one way a Private detail is released in a chat: the 'private' choice, run in the worker's queue.
  reconnect?: (target: AskTarget) => Promise<Reply>;
  release: (target: AskTarget, ticket: string, include: number[], draft: string) => Promise<Reply>;
  // A message to the chat's own content script, answered by it.
  tell: (target: AskTarget, action: string, fields?: Record<string, unknown>) => Promise<Record<string, unknown> | undefined>;
  firefox: boolean;
};

const page = () => chrome.runtime.getURL(privateAskPage);
// bleib's own window is an extension page, not a frame on the AI's page: it opens at the extension's fixed address, which
// stays right even when the per-session address a page must use (use_dynamic_url) does not reach the page.
const windowPage = () => new URL(privateAskPage + '?window', self.location.href).href;
const validNonce = (nonce: unknown): nonce is string => typeof nonce === 'string' && /^[a-f0-9]{32}$/u.test(nonce);
const isKind = (kind: string): kind is Kind => (kinds as readonly string[]).includes(kind);

export function privateAsks(deps: Deps) {
  const asks = new Map<number, Ask>();

  const post = (port: chrome.runtime.Port | undefined, message: ToFrame) => { try { port?.postMessage(message); } catch { /* gone */ } };
  const current = (ask: Ask) => asks.get(ask.target.tab) === ask && deps.generation() === ask.generation;
  const tell = (ask: Ask, action: string, fields?: Record<string, unknown>) => deps.tell(ask.target, action, { ...fields, id: ask.id });
  const view = (ask: Ask) => ({ state: ask.state === 'done' ? 'done' as const : 'ask' as const, provider: ask.provider, pills: ask.pills, save: ask.save, reconnect: ask.reconnect, rtl: ask.rtl });
  const showAll = (ask: Ask) => {
    if (!current(ask)) return;
    for (const port of [ask.frame, ask.window?.port]) post(port, { type: 'view', view: view(ask) });
  };

  // `id`: only that ask, so an ask the page already replaced can't close its successor.
  function close(tab: number, id?: unknown) {
    const ask = asks.get(tab);
    if (!ask || id !== undefined && id !== ask.id) return;
    asks.delete(tab);
    ask.pills = [];
    for (const port of [ask.frame, ask.window?.port]) { try { port?.disconnect(); } catch { /* gone */ } }
    if (ask.window?.id !== undefined) void chrome.windows.remove(ask.window.id).catch(() => {});
  }

  async function open(target: AskTarget, message: Record<string, unknown>, provider: string): Promise<Reply> {
    const { ticket, draft } = message;
    if (typeof ticket !== 'string' || typeof draft !== 'string') return { state: 'invalid' };
    const generation = deps.generation();
    if (!generation) return { state: 'stale' };
    const words = await deps.words(target, ticket, draft);
    if (generation !== deps.generation() || !words?.some(item => item.private)) return { state: 'stale' };
    return mount(target, ticket, draft, provider, words, message.rtl === true, message.nonce);
  }

  function mount(target: AskTarget, ticket: string, draft: string, provider: string, words: AskWords, rtl: boolean, nonce: unknown, purpose?: 'save' | 'reconnect'): Reply {
    const generation = deps.generation();
    if (!generation) return { state: 'stale' };
    close(target.tab);
    const pills: FramePill[] = words.map(({ index, kind, slot, text, private: secret }) => secret
      ? { index, kind, text, slot, private: true, category: isKind(kind) ? memoryCategory({ kind, title: text, slot: slot as never }) : 'private' }
      : { index, kind, text, slot });
    const id = crypto.randomUUID();
    const frameNonce = !deps.firefox && validNonce(nonce) ? nonce : undefined;
    asks.set(target.tab, { id, generation, target, ticket, draft, provider, pills, state: 'ask', frameNonce, save: purpose === 'save' ? true : undefined,
      reconnect: purpose === 'reconnect' ? true : undefined, rtl });
    return { state: 'ready', value: { id, ...(frameNonce && { url: page() }) } };
  }

  // Register before a retry or a move that reloads the iframe. A replaced frame loses its authority immediately.
  function registerFrame(target: AskTarget, id: unknown, nonce: unknown) {
    const ask = asks.get(target.tab);
    if (deps.firefox || !ask || id !== ask.id || !current(ask) || !same(ask.target, target) || !validNonce(nonce)) return false;
    const previous = ask.frame;
    ask.frame = undefined;
    ask.frameNonce = nonce;
    try { previous?.disconnect(); } catch { /* gone */ }
    return true;
  }

  const same = (a: AskTarget, b: AskTarget) =>
    a.href === b.href && a.document === b.document && a.documentId === b.documentId && a.recipient === b.recipient;

  function armed(target: AskTarget) {
    const ask = asks.get(target.tab);
    if (ask && same(ask.target, target)) post(ask.frame, { type: 'armed' });
  }

  async function share(ask: Ask, from: chrome.runtime.Port, button?: ButtonBox) {
    if (ask.state !== 'ask') return;
    const viaWindow = from === ask.window?.port;
    ask.state = 'sharing';
    try {
      const check = await tell(ask, 'private-ask-check', { button, window: viaWindow }) as Check | undefined;
      if (!current(ask) || (viaWindow ? ask.window?.port !== from : ask.frame !== from)) return;
      if (!check?.ok || typeof check.draft !== 'string') { ask.state = 'ask'; return; }
      if (!viaWindow && (!check.steady || !check.clear || !check.drawn)) {
        post(from, { type: 'reask' });
        return;
      }
      const include = ask.pills.map(item => item.index);
      const outcome = ask.reconnect ? await deps.reconnect?.(ask.target) : ask.save ? { state: 'confirm_save' }
        : await deps.release(ask.target, ask.ticket, include, check.draft);
      if (!outcome) return;
      if (!current(ask)) return;
      const inserted = await tell(ask, 'private-ask-released', { outcome, include });
      if (!current(ask)) return;
      if (ask.save && inserted?.ok !== true) { post(from, { type: 'reask' }); return; }
      if (ask.reconnect || ask.save || inserted?.ok !== true) { close(ask.target.tab); return; }
      ask.state = 'done';
      if (ask.window?.id !== undefined) void chrome.windows.remove(ask.window.id).catch(() => {});
      ask.window = undefined;
      showAll(ask);
    } finally {
      if (ask.state === 'sharing') ask.state = 'ask';
    }
  }

  async function openWindow(ask: Ask) {
    if (ask.window) {
      if (ask.window.id !== undefined) await chrome.windows.update(ask.window.id, { focused: true }).catch(() => {});
      return;
    }
    const opening: NonNullable<Ask['window']> = {};
    ask.window = opening;
    // Bind the new tab before loading the approval so concurrent windows can only connect to their own ask.
    const created = await chrome.windows.create({ url: 'about:blank', type: 'popup', width: 420, height: 220, focused: true }).catch(() => undefined);
    const tab = created?.tabs?.[0]?.id;
    if (created?.id !== undefined && tab !== undefined && current(ask)) {
      opening.id = created.id;
      opening.tab = tab;
      if (await chrome.tabs.update(tab, { url: windowPage() }).then(() => true, () => false)) return;
    }
    if (ask.window === opening) ask.window = undefined;
    if (created?.id !== undefined) {
      void chrome.windows.remove(created.id).catch(() => {});
    }
  }

  async function remove(ask: Ask, index: number) {
    if (!ask.pills.some(item => item.index === index) || ask.state === 'sharing') return;
    const result = await tell(ask, 'private-ask-remove', { index, done: ask.state === 'done' });
    if (!current(ask) || result?.ok !== true) return;
    ask.pills = ask.pills.filter(item => item.index !== index);
    // An ask left without a Private detail, or with nothing at all, is the content script's to answer now.
    if (!ask.pills.length || ask.state === 'ask' && !ask.pills.some(item => item.private)) { close(ask.target.tab); return; }
    showAll(ask);
  }

  function dismiss(ask: Ask) {
    void tell(ask, 'private-ask-dismiss').finally(() => close(ask.target.tab, ask.id));
  }

  function connect(port: chrome.runtime.Port) {
    const framePrefix = privateAskPort + '#';
    if (port.name !== privateAskPort && !port.name.startsWith(framePrefix)) return false;
    const nonce = port.name.slice(framePrefix.length);
    const sender = port.sender;
    // Chrome serves the frame at a per-session address (use_dynamic_url), so its page is known by its path.
    const url = (() => { try { return new URL(sender?.url ?? ''); } catch { return undefined; } })();
    const tab = sender?.tab?.id;
    if (!sender || sender.id !== chrome.runtime.id || tab === undefined || !url || !/^(?:chrome|moz)-extension:$/u.test(url.protocol) ||
        url.pathname !== '/' + privateAskPage) { port.disconnect(); return true; }
    const windowed = url.search === '?window';
    const ask = windowed
      ? port.name === privateAskPort && sender.frameId === 0 && [...asks.values()].find(item => item.window?.tab === tab && !item.window.port)
      : !deps.firefox && !url.search && typeof sender.frameId === 'number' && sender.frameId > 0 && asks.get(tab);
    if (!ask || !current(ask) || !windowed && ask.frameNonce !== nonce) { port.disconnect(); return true; }
    if (windowed) ask.window!.port = port;
    else {
      // Only the iframe holding the registered fragment can pair, once, before it gets any words or can act.
      ask.frameNonce = undefined;
      ask.frame = port;
    }
    port.onMessage.addListener((message: FromFrame) => {
      if (!current(ask) || (windowed ? ask.window?.port !== port : ask.frame !== port)) return;
      if (message?.type === 'ready') {
        post(port, { type: 'view', view: view(ask) });
        // The content script waits for this before it counts on the frame: a frame that never pairs gives way to the
        // everyday ask and a way to share the Private detail in bleib's own window (P0, LOOPFIX 8).
        if (!windowed) void tell(ask, 'private-ask-paired', { nonce });
      } else if (message?.type === 'size' && !windowed && Number.isFinite(message.height) && message.height > 0 && message.height < 800) {
        void tell(ask, 'private-ask-size', { height: Math.ceil(message.height) });
      } else if (message?.type === 'share') void share(ask, port, message.button);
      else if (message?.type === 'remove' && Number.isInteger(message.index)) void remove(ask, message.index);
      else if (message?.type === 'dismiss') dismiss(ask);
      else if (message?.type === 'leave' && !windowed) void tell(ask, 'private-ask-leave', { back: message.back === true });
    });
    port.onDisconnect.addListener(() => {
      if (ask.frame === port) ask.frame = undefined;
      if (ask.window?.port === port) {
        ask.window = undefined;
        if (deps.firefox && current(ask) && ask.state === 'ask') dismiss(ask);
      }
    });
    return true;
  }

  // "Open bleib to share your private detail": the same ask in bleib's own window, for a frame that never paired.
  async function showWindow(target: AskTarget, id: unknown) {
    const ask = asks.get(target.tab);
    if (!ask || !same(ask.target, target) || id !== ask.id || ask.state !== 'ask') return false;
    await openWindow(ask);
    return ask.window?.id !== undefined;
  }

  const closeAll = () => { for (const tab of [...asks.keys()]) close(tab); };

  return { open, mount, close, closeAll, registerFrame, armed, connect, showWindow, has: (tab: number) => asks.has(tab) };
}
