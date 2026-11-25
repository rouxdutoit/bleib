import { primeVault } from './vault-db';
import { offerModelHost } from './model-host';
import { canUsePasskey, usePasskey } from './passkey';
import { backupReminder, establishRecovery, welcome, type VaultStatus } from './vault-onboarding';
import { vaultCopy, vaultError } from './vault-copy';
import { mark, type SymbolName } from './card-icons';
import { actions, button, element } from './elements';
import type { Reply } from './messages';
import { deutsch, english } from './owner-copy';
import { alert, field, password, type Language, type OwnerView } from './owner-controls';
import { memories, review } from './owner-memories';
import { ais, approvals } from './owner-sharing';
import { receipts, settings } from './owner-files-view';
import { iconTile, ownerIcon } from './owner-layout';
import { desktop, endSession, ownerCall, ownerMessage } from './owner-transport';

const routes = ['your', 'review', 'approvals', 'ais', 'receipts', 'settings'] as const;
type Route = typeof routes[number];
const routeIcons: Record<Route, SymbolName> = {
  your: 'badge', review: 'school', approvals: 'lock', ais: 'person', receipts: 'schedule', settings: 'tune',
};
const app = document.querySelector<HTMLElement>('#app')!;
let current: Route = 'your';
let selected: string | undefined;
let unlocked = false;
let recoveryKit: string | undefined;
let revision = 0;
let info: HTMLElement;
let flash: HTMLElement;
let locale = '';
const languageKey = 'bleib-owner-language';

function language(): Language {
  return (locale || navigator.language).toLowerCase().startsWith('de') ? 'de' : 'en';
}

function readRoute() {
  if (desktop) return;
  const [page, target] = location.hash.slice(1).split('/');
  current = routes.includes(page as Route) ? page as Route : 'your';
  selected = current === 'approvals' && target && /^[a-f0-9-]{36}$/.test(target) ? target : undefined;
}

function brand() {
  const logo = element('div', '', 'owner-logo');
  const badge = element('span', '', 'brand-mark');
  badge.append(mark());
  logo.append(badge, element('span', 'bleib'));
  return logo;
}

function localePicker(view: OwnerView) {
  const choices = [['', view.copy.system], ['en', 'English'], ['de', 'Deutsch']] as const;
  const picker = element('details', '', 'language-menu');
  const summary = element('summary', choices.find(([value]) => value === locale)?.[1] ?? view.copy.system);
  summary.setAttribute('aria-label', view.copy.language + ', ' + summary.textContent);
  summary.append(ownerIcon('tune'));
  const menu = element('div', '', 'menu-items glass');
  for (const [next, label] of choices) {
    const option = button(label, async () => {
      if (desktop) {
        if (!view.report(await ownerCall({ action: 'set-language', language: next || null }))) return;
      } else if (next) localStorage.setItem(languageKey, next);
      else localStorage.removeItem(languageKey);
      locale = next;
      await view.reload();
      app.querySelector<HTMLElement>('.language-menu summary')?.focus();
    });
    option.setAttribute('aria-pressed', String(next === locale));
    if (next === locale) {
      const check = element('span', '✓');
      check.setAttribute('aria-hidden', 'true');
      option.append(check);
    }
    menu.append(option);
  }
  picker.append(summary, menu);
  picker.addEventListener('keydown', event => {
    if (event.key === 'Escape' && picker.open) {
      event.preventDefault();
      picker.open = false;
      summary.focus();
    }
  });
  picker.addEventListener('focusout', event => {
    if (!picker.contains(event.relatedTarget as Node | null)) picker.open = false;
  });
  return picker;
}

function navigate(route: Route) {
  if (!desktop) history.replaceState(null, '', route === 'your' ? 'owner.html' : `#${route}`);
  current = route;
  selected = undefined;
  return render();
}

async function unlock(view: OwnerView, control?: HTMLInputElement) {
  const pending = control ? ownerCall({ action: 'unlock', passphrase: control.value }) : ownerMessage({ action: 'native-unlock' });
  if (control) control.value = '';
  if (!view.report(await pending)) return;
  unlocked = true;
  await render();
}

function unlockCard(view: OwnerView, vault?: VaultStatus) {
  const { copy } = view;
  const panel = element('section', '', 'card lock-card');
  const heading = element('h1', copy.your);
  panel.append(iconTile('lock'), heading, element('p', copy.locked), element('p', copy.encrypted, 'secondary'));
  if (desktop) panel.append(actions(button(copy.unlock, () => unlock(view), true)));
  else {
    const proof = password();
    const form = element('form', '', 'stack');
    const submit = element('button', copy.unlock, 'primary');
    submit.type = 'submit';
    form.append(field(copy.passphrase, proof), actions(submit));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!event.isTrusted || submit.disabled) return;
      submit.disabled = true;
      try { await unlock(view, proof); }
      finally { submit.disabled = false; }
    });
    panel.append(form);
    if (canUsePasskey && vault?.passkey) panel.append(actions(button(vaultCopy(view.language).withPasskey, async () => {
      if (view.report(await usePasskey(vault.passkey))) await view.reload();
    })));
  }
  return panel;
}

function setupView(stage: HTMLElement, version: number): OwnerView {
  const lang = language();
  const copy = lang === 'de' ? deutsch : english;
  return {
    copy, language: lang, stage,
    async reload() { if (revision === version) await render(); },
    async locked(message) {
      await hideMemories();
      if (message) showBanner(message);
    },
    report(reply, output) {
      if (reply.state === 'owner_ok') return true;
      if (revision !== version || reply.state === 'cancelled') return false;
      if (reply.state === 'owner_locked' && unlocked) {
        void hideMemories(reply);
        return false;
      }
      const text = copy[reply.state as keyof typeof copy];
      (output ?? info).textContent = vaultError(lang, reply.state) ?? (typeof text === 'string' ? text : copy.unavailable);
      return false;
    },
    banner(message, extra) { if (revision === version) showBanner(message, extra); },
  };
}

function showBanner(message: string, extra?: HTMLElement) {
  const status = element('p', message);
  status.setAttribute('role', 'status');
  flash.replaceChildren(status, ...(extra ? [extra] : []));
  flash.classList.add('card');
}

async function hideMemories(reply?: Reply) {
  endSession();
  recoveryKit = undefined;
  unlocked = false;
  await render();
  if (reply) {
    const copy = language() === 'de' ? deutsch : english;
    info.textContent = reply.state === 'offline' ? copy.offline : copy.owner_locked;
  }
}

async function render() {
  const version = ++revision;
  const stage = element('div', '', 'workspace');
  const view = setupView(stage, version);
  const { copy } = view;
  const result = desktop ? undefined : await ownerMessage({ action: 'vault-status' });
  if (revision !== version) return;
  const vault = result?.value as VaultStatus | undefined;
  if (!desktop) unlocked = vault?.unlocked === true;
  document.documentElement.lang = view.language;
  app.classList.toggle('owner-unlocked', unlocked && vault?.phase !== 'recovery');
  const header = element('header', '', 'app-header');
  flash = element('div', '', 'status-banner');
  info = alert();
  const logo = brand();
  header.append(logo);
  if (!unlocked) {
    const settingUp = vault?.phase === 'new' || vault?.phase === 'storage_lost';
    const panel = settingUp
      ? welcome(view, vault.phase === 'storage_lost', kit => { recoveryKit = kit; void render(); })
      : unlockCard(view, vault);
    app.replaceChildren(...(settingUp ? [] : [header]), info, flash, panel);
    if (result && result.state !== 'owner_ok') view.report(result);
    return;
  }
  if (vault?.phase === 'recovery') {
    app.replaceChildren(info, flash, establishRecovery(view, vault.storagePersistence, recoveryKit));
    return;
  }
  recoveryKit = undefined;
  const lock = button(copy.lock, async () => {
    if (view.report(await ownerCall({ action: 'lock' }))) await hideMemories();
  });
  lock.classList.add('lock-control');
  lock.prepend(ownerIcon('lock'));
  header.append(lock);
  const nav = element('nav', '', 'owner-nav');
  nav.setAttribute('aria-label', copy.navigation);
  const short = view.language === 'de'
    ? { approvals: 'Anfragen', ais: 'KI' }
    : { approvals: 'Requests', ais: 'AIs' };
  for (const route of routes) {
    const text = route === 'approvals' || route === 'ais' ? short[route] : copy[route];
    const link = button(text, () => navigate(route));
    link.setAttribute('aria-label', copy[route]);
    link.prepend(ownerIcon(routeIcons[route]));
    if (route === current) link.setAttribute('aria-current', 'page');
    nav.append(link);
  }
  const title = element('h1', copy[current]);
  title.tabIndex = -1;
  stage.append(title, info, flash);
  app.replaceChildren(header, nav, stage);
  title.focus();
  switch (current) {
    case 'your':
      if (vault) {
        stage.append(backupReminder(view, vault.backupAt));
        if ((await ownerMessage({ action: 'consent-status' })).state === 'consent_required') {
          stage.append(actions(button(vaultCopy(view.language).enable, async () => { await ownerMessage({ action: 'provider-settings' }); })));
        }
      }
      if (revision === version) await memories(view);
      break;
    case 'review': await review(view); break;
    case 'approvals': await approvals(view, selected); break;
    case 'ais': await ais(view); break;
    case 'receipts': await receipts(view); break;
    case 'settings': await settings(view, localePicker(view), vault); break;
  }
}

async function checkLock() {
  if (!unlocked) return;
  const version = revision;
  const status = await ownerCall({ action: 'owner-status' });
  if (version === revision && (status.state !== 'owner_ok' || (status.value as { unlocked: boolean }).unlocked !== true)) {
    await hideMemories(status);
  }
}

async function start() {
  offerModelHost();
  if (!desktop && FIREFOX) await primeVault().catch(() => {});
  if (desktop) {
    const reply = await ownerCall({ action: 'owner-language' });
    if (typeof reply.value === 'string') locale = reply.value;
  } else {
    locale = localStorage.getItem(languageKey) ?? '';
  }
  readRoute();
  const status = await ownerCall({ action: 'owner-status' });
  unlocked = status.state === 'owner_ok' && (status.value as { unlocked: boolean })?.unlocked === true;
  await render();
  if (status.state === 'offline' || status.state === 'host_missing') info.textContent = language() === 'de' ? deutsch.offline : english.offline;
  window.setInterval(() => { void checkLock(); }, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void checkLock(); });
  window.addEventListener('pagehide', () => { endSession(); recoveryKit = undefined; unlocked = false; app.replaceChildren(); closeDialogs(); });
  window.addEventListener('pageshow', event => { if (event.persisted) void render(); });
}

function closeDialogs() {
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) dialog.close();
}

void start();
