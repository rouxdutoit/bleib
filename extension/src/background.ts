import { fromExtension, reply, type Binding, type Reply } from './messages';
import { destination, providers, sites, type Site } from './providers';

const nativeApp = 'dev.bleib.wallet';
const life = 10 * 60 * 1000;
const identifier = /^[0-9a-f-]{36}$/;
const storage = chrome.storage.local;
const bindings = chrome.storage.session;
const startup = storage.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => undefined) ?? Promise.resolve();

function native(request: Record<string, unknown>): Promise<Reply> {
  return new Promise(resolve => chrome.runtime.sendNativeMessage(nativeApp, request, (value: Reply | undefined) => {
    const error = chrome.runtime.lastError;
    resolve(error || !value || typeof value.state !== 'string' ? reply('host_missing') : value);
  }));
}

async function walletRequest(request: Record<string, unknown>) {
  const { credential } = await storage.get('credential');
  return typeof credential === 'string' ? native({ ...request, credential }) : reply('unpaired');
}

async function openWallet(path: string, approval?: string) {
  const status = await native({ action: 'wallet' });
  if (!status.origin) return status;
  const origin = new URL(status.origin);
  if (origin.origin !== status.origin || origin.protocol !== 'http:' || origin.hostname !== '127.0.0.1' || !origin.port) {
    return reply('unavailable');
  }
  const url = approval ? new URL(approval, origin) : new URL(path, origin);
  if (url.origin !== origin.origin || (approval && !/^\/approvals\/[0-9a-f-]{36}$/.test(url.pathname))) {
    return reply('unavailable');
  }
  await chrome.tabs.create({ url: url.href });
  return reply('opened');
}

async function createBinding(tab: number, href: string, site: Site, target: string) {
  const current = await bindings.get();
  const old = Object.entries(current).filter(([, value]) => (value as Binding).expires <= Date.now());
  if (old.length) await bindings.remove(old.map(([key]) => key));
  if (Object.keys(current).length - old.length >= 40) return reply('unavailable');
  const key = crypto.randomUUID();
  await bindings.set({ [key]: { tab, href, site, target, expires: Date.now() + life } satisfies Binding });
  await chrome.tabs.create({ url: chrome.runtime.getURL(`fill.html#${key}`), openerTabId: tab });
  return reply('opened');
}

async function chatMessage(message: Record<string, unknown>, sender: chrome.runtime.MessageSender, url: string) {
  const tab = sender.tab?.id;
  if (sender.frameId !== 0 || tab === undefined || typeof message.href !== 'string') return reply('denied');
  const route = destination(url);
  const current = (await chrome.tabs.get(tab)).url;
  const actual = destination(message.href);
  if (!route || !actual || route.site !== actual.site || current !== message.href) return reply('changed');
  const { site } = actual;
  switch (message.action) {
    case 'capture': {
      if ((await storage.get(`muted:${site}`))[`muted:${site}`]) return reply('quiet');
      return walletRequest({ action: 'propose', site, note: message.note });
    }
    case 'undo-save': return walletRequest({ action: 'undo-save', site, id: message.id });
    case 'quiet-fill': {
      if (typeof message.request !== 'string' || message.request.length < 3 || message.request.length > 500) return reply('invalid');
      return walletRequest({ action: 'quiet', site, request: message.request });
    }
    case 'approval':
      return typeof message.url === 'string' ? openWallet('/approvals', message.url) : reply('invalid');
    case 'import-plan': {
      const key = `import:${tab}`;
      const plan = (await bindings.get(key))[key] as { href?: string; expires?: number } | undefined;
      if (!plan || plan.href !== message.href || (plan.expires ?? 0) <= Date.now()) return reply('quiet');
      return reply('import');
    }
    case 'import-complete': {
      const key = `import:${tab}`;
      const plan = (await bindings.get(key))[key] as { href?: string; expires?: number } | undefined;
      if (!plan || plan.href !== message.href || (plan.expires ?? 0) <= Date.now()) return reply('denied');
      const result = await walletRequest({ action: 'import', site, entries: message.entries });
      if (result.state === 'queued') await bindings.remove(key);
      return result;
    }
    case 'mute':
      await storage.set({ [`muted:${site}`]: true });
      return reply('muted');
    case 'suggest': return walletRequest({ action: 'propose', site, note: message.note });
    case 'import': return walletRequest({ action: 'import', site, entries: message.entries });
    case 'suggestions': return openWallet('/proposals');
    case 'fill':
      return typeof message.target === 'string' && identifier.test(message.target)
        ? createBinding(tab, current, site, message.target) : reply('denied');
    default: return reply('denied');
  }
}

async function checkTarget(binding: Binding, action: 'check' | 'insert', content?: string) {
  try {
    if ((await chrome.tabs.get(binding.tab)).url !== binding.href) return false;
    const result = await chrome.tabs.sendMessage(binding.tab, {
      action, target: binding.target, href: binding.href, ...(content ? { content } : {}),
    }, { frameId: 0 }) as { ok?: boolean } | undefined;
    return result?.ok === true;
  } catch {
    return false;
  }
}

async function fillMessage(message: Record<string, unknown>, senderUrl: URL) {
  const key = senderUrl.hash.slice(1);
  if (!identifier.test(key)) return reply('changed');
  const binding = (await bindings.get(key))[key] as Binding | undefined;
  if (!binding || binding.expires <= Date.now() || !await checkTarget(binding, 'check')) return reply('changed');
  const { site } = binding;
  switch (message.action) {
    case 'destination': return { state: 'ready', site };
    case 'preview':
      return typeof message.question === 'string' && message.question.trim().length >= 3
        ? walletRequest({ action: 'preview', site, ask: { question: message.question } }) : reply('invalid');
    case 'approve':
      return typeof message.url === 'string' ? openWallet('/approvals', message.url) : reply('invalid');
    case 'insert': return release(binding, key, message.ticket);
    default: return reply('denied');
  }
}

async function release(binding: Binding, key: string, ticket: unknown) {
  if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) return reply('invalid');
  const result = await walletRequest({ action: 'release', site: binding.site, ticket });
  if (result.state !== 'released' || typeof result.content !== 'string') return result;
  await bindings.remove(key);
  if (!await checkTarget(binding, 'insert', result.content)) return reply('released_but_changed');
  await chrome.tabs.update(binding.tab, { active: true }).catch(() => undefined);
  return reply('inserted');
}

async function settings(message: Record<string, unknown>, path: string): Promise<Reply> {
  switch (message.action) {
    case 'review-status': return walletRequest({ action: 'review-status' });
    case 'import-start': {
      for (const site of sites) {
        const path = FIXTURE_ORIGIN ? `/${site}${site === 'chatgpt' ? '/?memory=1#settings/Personalization' : providers[site].memory}` : providers[site].memory;
        const href = (FIXTURE_ORIGIN || providers[site].origin) + path;
        const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
        await bindings.set({ [`import:${tab.id}`]: { href, expires: Date.now() + life } });
        await chrome.tabs.update(tab.id!, { url: href });
      }
      return reply('import_started');
    }
    case 'status': return walletRequest({ action: 'status' });
    case 'wallet': return openWallet('/');
    case 'connect': {
      const result = await native({ action: 'begin-connect' });
      if (result.state !== 'connect' || !result.request || !result.url) return result;
      await bindings.set({ pendingConnection: result.request });
      const origin = (await native({ action: 'wallet' })).origin;
      if (!origin || new URL(result.url).origin !== origin || new URL(origin).hostname !== '127.0.0.1') return reply('invalid');
      await chrome.tabs.create({ url: result.url });
      return reply('opened');
    }
    case 'connection': {
      const { pendingConnection } = await bindings.get('pendingConnection');
      if (typeof pendingConnection !== 'string') return reply('waiting');
      const result = await native({ action: 'connection', request: pendingConnection });
      if (result.state === 'paired' && result.credential) {
        await storage.set({ credential: result.credential });
        await bindings.remove('pendingConnection');
        return reply('paired');
      }
      return reply(result.state);
    }
    case 'access': return openWallet('/grants');
    case 'pair': {
      if (path !== '/options.html' || typeof message.code !== 'string' || !/^[A-Za-z0-9_-]{24}$/.test(message.code)) {
        return reply('invalid_code');
      }
      const result = await native({ action: 'pair', code: message.code });
      if (result.state !== 'paired' || !result.credential) return result;
      await storage.set({ credential: result.credential });
      return reply('paired');
    }
    case 'enable':
      if (path !== '/options.html' || !['chatgpt', 'claude', 'gemini'].includes(String(message.site))) return reply('invalid');
      await storage.set({ [`muted:${message.site}`]: message.enabled !== true });
      return reply('updated');
    default: return reply('denied');
  }
}

async function routeMessage(message: Record<string, unknown>, sender: chrome.runtime.MessageSender) {
  if (!message || typeof message !== 'object' || !sender.url || !fromExtension(sender)) return reply('denied');
  await startup;
  const url = new URL(sender.url);
  const base = new URL(chrome.runtime.getURL('/'));
  if (url.protocol !== base.protocol || url.host !== base.host) return chatMessage(message, sender, url.href);
  if (url.pathname === '/fill.html') return fillMessage(message, url);
  if (url.pathname === '/popup.html' || url.pathname === '/options.html') return settings(message, url.pathname);
  return reply('denied');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  void routeMessage(message as Record<string, unknown>, sender).then(respond, () => respond(reply('unavailable')));
  return true;
});
