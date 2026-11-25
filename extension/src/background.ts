import { credentials } from './credentials';
import { fromExtension, reply, type Binding, type Reply } from './messages';
import { providerTextAccess, syncProviderScripts } from './provider-consent';
import { destination, providers, sites, type Site } from './providers';

const nativeApp = 'dev.bleib.wallet';
const life = 10 * 60 * 1000;
const identifier = /^[0-9a-f-]{36}$/;
const storage = chrome.storage.local;
const bindings = chrome.storage.session;
const startup = Promise.all([storage.remove('credential'), bindings.remove('providerCredentials')]);


function native(request: Record<string, unknown>): Promise<Reply> {
  return new Promise(resolve => chrome.runtime.sendNativeMessage(nativeApp, request, (value: Reply | undefined) => {
    const error = chrome.runtime.lastError;
    resolve(error || !value || typeof value.state !== 'string' ? reply('host_missing') : value);
  }));
}

async function walletRequest(request: Record<string, unknown>, automaticSite?: Site) {
  const tokens = await credentials();
  const access = await providerTextAccess(automaticSite);
  if (access !== 'allowed') return reply(access);
  const requested = request.site as Site | undefined;
  let result = reply('unpaired');
  for (const site of requested ? [requested] : sites) {
    const credential = tokens[site];
    if (!credential) continue;
    result = await native({ ...request, credential });
    if (result.state === 'consent_withdrawn') {
      if ((await credentials())[site] === credential) {
        await credentials({});
        await syncProviderScripts(false);
      }
      return reply('consent_required');
    }
    if (requested || !['denied', 'unpaired'].includes(result.state)) return result;
  }
  return result;
}

async function keepCredentials(master: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(master), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const providerCredentials: Partial<Record<Site, string>> = {};
  for (const site of sites) {
    const signed = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`bleib:browser:1:${site}`)));
    providerCredentials[site] = btoa(String.fromCharCode(...signed)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  }
  await credentials(providerCredentials);
}

async function openWallet(section = '', approval?: string) {
  if (approval && !identifier.test(approval)) return reply('invalid');
  await chrome.tabs.create({ url: chrome.runtime.getURL('owner.html' +
    (approval ? `#approvals/${approval}` : section ? `#${section}` : '')) });
  return reply('opened');
}

async function createBinding(tab: number, href: string, site: Site, target: string) {
  const current = await bindings.get();
  const old = Object.entries(current).filter(([, value]) => typeof (value as Binding)?.expires === 'number' && (value as Binding).expires <= Date.now());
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
    case 'capture': return walletRequest({ action: 'propose', site, note: message.note, capture: 'offer',
      ...(typeof message.ticket === 'string' ? { ticket: message.ticket } : {}) }, site);
    case 'undo-save': return walletRequest({ action: 'undo-save', site, id: message.id });
    case 'quiet-fill': {
      if (typeof message.request !== 'string' || message.request.length < 3 || message.request.length > 500) return reply('invalid');
      return walletRequest({ action: 'quiet', site, request: message.request, language: message.language === 'de' ? 'de' : 'en', offer: true }, site);
    }
    case 'quiet-choice':
      return typeof message.ticket === 'string' && /^[A-Za-z0-9_-]{43}$/.test(message.ticket)
        ? walletRequest({ action: 'pick', site, ticket: message.ticket, include: message.include, mode: message.mode }, site) : reply('invalid');
    case 'approval':
      return typeof message.id === 'string' ? openWallet('approvals', message.id) : reply('invalid');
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
    case 'import': return walletRequest({ action: 'import', site, entries: message.entries });
    case 'wallet': return openWallet();
    case 'suggestions': return openWallet('review');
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
      action, target: binding.target, href: binding.href, ...(content ? { content, original: binding.question } : {}),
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
    case 'preview': {
      if (typeof message.question !== 'string' || message.question.trim().length < 3 || message.question.length > 500) return reply('invalid');
      const question = message.question.trim();
      const result = await walletRequest({ action: 'preview', site, ask: { question, language: message.language === 'de' ? 'de' : 'en' } });
      if (result.state === 'preview' && result.ticket) await bindings.set({ [key]: { ...binding, question, ticket: result.ticket } });
      return result;
    }
    case 'approve':
      return typeof message.id === 'string' ? openWallet('approvals', message.id) : reply('invalid');
    case 'insert': return release(binding, key, message.ticket);
    default: return reply('denied');
  }
}

async function release(binding: Binding, key: string, ticket: unknown) {
  if (typeof ticket !== 'string' || ticket !== binding.ticket || !binding.question || !/^[A-Za-z0-9_-]{43}$/.test(ticket)) return reply('invalid');
  const result = await walletRequest({ action: 'release', site: binding.site, ticket });
  if (result.state !== 'released' || typeof result.content !== 'string') return result;
  await bindings.remove(key);
  if (!await checkTarget(binding, 'insert', result.content + '\n' + binding.question)) return reply('released_but_changed');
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
    case 'wallet': return openWallet();
    case 'connect': {
      const { pendingConnection } = await bindings.get('pendingConnection');
      const result = await native({ action: 'begin-connect', request: pendingConnection });
      if (result.state !== 'connect') return reply(result.state);
      if (!result.request || !result.code || !/^\d{6}$/u.test(result.code)) return reply('unavailable');
      await bindings.set({ pendingConnection: result.request });
      return { state: 'opened', code: result.code };
    }
    case 'connection': {
      const { pendingConnection } = await bindings.get('pendingConnection');
      if (typeof pendingConnection !== 'string') return reply('waiting');
      const result = await native({ action: 'connection', request: pendingConnection });
      if (result.state === 'paired' && result.credential) {
        await keepCredentials(result.credential);
        await bindings.remove('pendingConnection');
        return reply('paired');
      }
      if (result.state === 'expired') await bindings.remove('pendingConnection');
      return reply(result.state);
    }
    case 'access': return openWallet('ais');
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
  const owned = url.protocol === base.protocol && url.host === base.host && (sender.frameId ?? 0) === 0;
  const options = owned && url.pathname === '/options.html';
  const panel = options || owned && url.pathname === '/popup.html';
  const owner = owned && url.pathname === '/owner.html';
  if (owner) {
    switch (message.action) {
      case 'owner':
      case 'owner-file':
      case 'owner-restore':
      case 'owner-device-unlock': return native(message);
      case 'provider-settings':
        await chrome.runtime.openOptionsPage();
        return reply('opened');
      default:
        break;
    }
  }
  if (panel && message.action === 'consent-accept') {
    await syncProviderScripts(true);
    return reply('consent_granted');
  }
  if ((options || owner) && message.action === 'consent-withdraw') {
    await syncProviderScripts(false);
    return reply('consent_required');
  }
  if ((panel || owner) && message.action === 'consent-status') {
    return reply(await syncProviderScripts() ? 'consent_granted' : 'consent_required');
  }
  if (panel && (message.action === 'wallet' || message.action === 'access')) return settings(message, url.pathname);
  if (await providerTextAccess() !== 'allowed') return reply('consent_required');
  if (!owned) return chatMessage(message, sender, url.href);
  if (url.pathname === '/fill.html') return fillMessage(message, url);
  if (panel) return settings(message, url.pathname);
  return reply('denied');
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  void routeMessage(message as Record<string, unknown>, sender).then(respond, () => respond(reply('unavailable')));
  return true;
});

async function restoreProviderScripts(openOnboarding = false) {
  if (!await syncProviderScripts() && openOnboarding) await chrome.runtime.openOptionsPage();
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void restoreProviderScripts(reason === 'install' || reason === 'update').catch(() => {});
});
chrome.runtime.onStartup.addListener(() => { void restoreProviderScripts().catch(() => {}); });
