import { send } from './messages';
import { permissionExplanation, providerTextAccess, requestSite } from './provider-consent';
import { providers, sites, type Site } from './providers';
import { actions, button, element, quietButton, setLines } from './ui/elements';
import { input, switchField } from './ui/forms';
import { chevron, groupFooter, listRows, providerIcon, rowContent, rowList, status, textPair } from './ui/layout';
import { drawTick } from './ui/icons';

async function allow(site: Site) {
  if (!await requestSite(site)) return false;
  return (await send({ action: 'consent-accept', site })).state === 'consent_granted';
}

// The subview's decision sits in a footer with the 44 px trailing capsule (blueprint 09).
function footer(...controls: HTMLElement[]) {
  const row = actions(...controls);
  row.classList.add('footer-actions');
  return row;
}

// A pushed subview, as the Passwords menu-bar window does: it replaces the main rows and shows Back in the header.
export type PopupSubview = { show(title: string, content: HTMLElement[], back: () => void): void; hide(): void };

export function siteAccessPopup(language: 'en' | 'de', subview: PopupSubview) {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const choose = element('div', '', 'popup-provider-options');
  const rows = element('div', '', 'popup-provider-rows');
  const label = t('Use bleib with an AI', 'bleib mit einer KI nutzen');
  async function open() {
    clear();
    subview.show(label, [rows, choose, result], leave);
    rows.querySelector('button')?.focus();
    void markAllowed();
    const current = (await send({ action: 'popup-site' })).site;
    if (rows.isConnected && current) await select(current);
  }
  // A text-led command row, as macOS 27 menus hide item symbols. It drills into a sub-view, so it ends in
  // the chevron that says so, as bleib's navigation rows do; rows that open a window have none.
  const toggle = rowContent(button('', open), null, textPair(label), chevron());
  function leave() {
    clear();
    subview.hide();
    toggle.focus();
  }
  let revision = 0;
  const clear = () => {
    revision++;
    choose.replaceChildren();
    result.textContent = '';
    for (const row of rows.querySelectorAll('button')) row.setAttribute('aria-pressed', 'false');
  };
  async function select(site: Site) {
    const tick = ++revision;
    result.textContent = '';
    for (const row of rows.querySelectorAll('button')) row.setAttribute('aria-pressed', String(row.dataset.site === site));
    if (await providerTextAccess(site) === 'allowed') {
      if (tick !== revision || !rows.isConnected) return;
      choose.replaceChildren(element('p', t('Access allowed.', 'Zugriff erlaubt.')),
        footer(quietButton(t('Manage Access', 'Zugriff verwalten'), async () => { await send({ action: 'open-place', place: 'chatAccess' }); }),
          button(t('Open ' + providers[site].name, providers[site].name + ' öffnen'), async () => { await send({ action: 'provider-open', site }); })));
      return;
    }
    if ((await send({ action: 'provider-prepare', site })).state !== 'ready' || !rows.isConnected || tick !== revision) return;
    const grant = button(t('Allow Access', 'Zugriff erlauben'), async () => {
      if (await requestSite(site)) await send({ action: 'provider-finish', site });
      else setLines(result, t('You can allow access later.', 'Du kannst den Zugriff später erlauben.'));
    }, true);
    choose.replaceChildren(element('p', permissionExplanation(site, language)), footer(grant));
  }
  for (const site of sites) {
    const choice = rowContent(button('', () => select(site)), providerIcon(site), textPair(providers[site].name));
    choice.dataset.site = site;
    choice.setAttribute('aria-pressed', 'false');
    rows.append(choice);
  }
  // An AI bleib may already use carries a trailing tick, as a menu marks what is on; read afresh each time it opens.
  async function markAllowed() {
    for (const choice of rows.querySelectorAll<HTMLButtonElement>('button[data-site]')) {
      const allowed = await providerTextAccess(choice.dataset.site as Site) === 'allowed';
      choice.querySelector('.provider-allowed')?.remove();
      choice.toggleAttribute('data-allowed', allowed);
      if (!allowed) { choice.removeAttribute('aria-description'); continue; }
      const tick = drawTick();
      tick.classList.add('provider-allowed');
      tick.setAttribute('aria-hidden', 'true');
      choice.append(tick);
      choice.setAttribute('aria-description', t('Access allowed', 'Zugriff erlaubt'));
    }
  }
  rows.addEventListener('keydown', event => {
    const choices = [...rows.querySelectorAll('button')];
    const index = choices.indexOf(event.target as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : undefined;
    if (index < 0 || next === undefined) return;
    event.preventDefault();
    choices[(next + choices.length) % choices.length]?.focus();
  });
  return { row: toggle, open };
}

// Settings → Chat Access, as System Settings' Bluetooth pane: one switch for the whole feature, then one switch per AI
// with a footer. Switching an AI on asks the browser for that site from the same click; off gives the site back.
export function chatAccessPane(language: 'en' | 'de') {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const label = t('Chat access', 'Chat-Zugriff');
  const main = input('', 'checkbox');
  const mainCopy = textPair(label);
  const mainRows = listRows();
  mainRows.classList.add('text-rows');
  const mainItem = element('li');
  mainItem.append(rowContent(element('div'), null, mainCopy, switchField(label, main, false, 'regular')));
  mainRows.append(mainItem);
  const rows = listRows();
  const perSite = rowList('', rows);
  perSite.dataset.chatAccessSites = '';
  perSite.append(groupFooter(t('Let bleib check your drafts in these AIs on this device.',
    'Erlaube bleib, deine Entwürfe in diesen KIs auf diesem Gerät zu prüfen.')));
  // With chat access off every site reads off; switching one on turns chat access back on for it (do it for the person).
  // The switch confirms itself, as in System Settings: flipping it adds no line and moves no row.
  const show = (on: boolean) => { main.checked = on; };
  main.addEventListener('change', async event => {
    if (!event.isTrusted) return;
    const on = main.checked;
    main.disabled = true;
    const answer = await send({ action: on ? 'consent-accept' : 'consent-withdraw' });
    const changed = answer.state === (on ? 'consent_granted' : 'consent_required');
    setLines(result, changed ? '' : t('Chat access stayed as it was.', 'Der Chat-Zugriff bleibt wie bisher.'));
    main.disabled = false;
    show(changed ? on : !on);
    await render();
  });
  // A disconnected AI reads off with "Disconnected" under its name; switching it on reconnects it.
  const siteRow = (site: Site, allowed: boolean, disconnected: boolean) => {
    const name = providers[site].name;
    const control = input('', 'checkbox');
    control.checked = allowed;
    control.dataset.site = site;
    control.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      const on = control.checked;
      // The browser's prompt needs this click: ask before awaiting anything else.
      const changed = on ? await allow(site) : (await send({ action: 'provider-remove', site })).state === 'updated';
      setLines(result, changed ? '' : t('Chat access stayed as it was.', 'Der Chat-Zugriff bleibt wie bisher.'));
      await render();
    });
    const item = element('li');
    item.append(rowContent(element('div'), providerIcon(name), textPair(name, disconnected ? t('Disconnected', 'Getrennt') : undefined),
      switchField(name, control, false)));
    return item;
  };
  async function render() {
    const [consent, off, ...states] = await Promise.all([send({ action: 'consent-status' }), send({ action: 'disconnected-sites' }),
      ...sites.map(site => providerTextAccess(site))]);
    show(consent.state === 'consent_granted');
    const disconnected = (off.value ?? []) as Site[];
    rows.replaceChildren(...sites.map((site, index) => {
      const away = disconnected.includes(site);
      return siteRow(site, states[index] === 'allowed' && !away, away);
    }));
  }
  void render();
  const root = element('div', '', 'stack');
  root.dataset.chatAccess = '';
  root.append(rowList('', mainRows), perSite, result);
  return root;
}
