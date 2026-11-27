import { send } from './messages';
import { permissionExplanation, providerTextAccess, requestSite } from './provider-consent';
import { providers, sites, type Site } from './providers';
import { actions, button, element, quietButton } from './ui/elements';
import { groupFooter, listRows, ownerIcon, providerIcon, rowContent, rowList, status, textPair } from './ui/layout';

async function allow(site: Site) {
  if (!await requestSite(site)) return false;
  return (await send({ action: 'consent-accept', site })).state === 'consent_granted';
}

export function siteAccessPopup(language: 'en' | 'de') {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const options = element('div', '', 'popup-provider-options');
  options.id = 'popup-provider-access';
  options.hidden = true;
  const choose = element('div', '', 'popup-provider-options');
  const rows = element('div', '', 'popup-provider-rows');
  const label = t('Use bleib with an AI', 'bleib mit einer KI nutzen');
  const toggle = rowContent(button('', async () => {
    options.hidden = !options.hidden;
    toggle.setAttribute('aria-expanded', String(!options.hidden));
    if (options.hidden) clear();
    else {
      const current = (await send({ action: 'popup-site' })).site;
      if (!options.hidden && current) await select(current);
    }
  }), ownerIcon('smart_toy'), textPair(label));
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', options.id);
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
      if (tick !== revision || options.hidden) return;
      choose.replaceChildren(element('p', t('Access allowed.', 'Zugriff erlaubt.')),
        actions(quietButton(t('Manage access', 'Zugriff verwalten'), async () => { await send({ action: 'access' }); }),
          button(t('Open ' + providers[site].name, providers[site].name + ' öffnen'), async () => { await send({ action: 'provider-open', site }); })));
      return;
    }
    if ((await send({ action: 'provider-prepare', site })).state !== 'ready' || options.hidden || tick !== revision) return;
    const grant = button(t('Allow access', 'Zugriff erlauben'), async () => {
      if (await requestSite(site)) await send({ action: 'provider-finish', site });
      else result.textContent = t('You can allow access later.', 'Du kannst den Zugriff später erlauben.');
    }, true);
    choose.replaceChildren(element('p', permissionExplanation(site, language)),
      actions(quietButton(t('Back', 'Zurück'), () => { clear(); rows.querySelector('button')?.focus(); }), grant));
  }
  for (const site of sites) {
    const choice = rowContent(button('', () => select(site)), providerIcon(site), textPair(providers[site].name));
    choice.dataset.site = site;
    choice.setAttribute('aria-pressed', 'false');
    rows.append(choice);
  }
  rows.addEventListener('keydown', event => {
    const choices = [...rows.querySelectorAll('button')];
    const index = choices.indexOf(event.target as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? index + 1 : event.key === 'ArrowUp' ? index - 1 : undefined;
    if (index < 0 || next === undefined) return;
    event.preventDefault();
    choices[(next + choices.length) % choices.length]?.focus();
  });
  options.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (choose.hasChildNodes()) { clear(); rows.querySelector('button')?.focus(); }
      else { options.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); }
    }
  });
  options.append(rows, choose, result);
  return [toggle, options];
}

export function siteAccessView(language: 'en' | 'de') {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const rows = listRows();
  const group = rowList(t('Chat access by site', 'Chat-Zugriff pro Website'), rows);
  // The explanation is said once for the group; each row shows only its state.
  group.append(groupFooter(t('Let bleib check your drafts in these AIs on this device.',
    'Erlaube bleib, deine Entwürfe in diesen KIs auf diesem Gerät zu prüfen.')));
  async function render() {
    const states = await Promise.all(sites.map(site => providerTextAccess(site)));
    rows.replaceChildren(...sites.map((site, index) => {
      const name = providers[site].name;
      const allowed = states[index] === 'allowed';
      const label = allowed ? t('Remove access', 'Zugriff entfernen') : t('Allow access', 'Zugriff erlauben');
      const action = button(label, async () => {
        const changed = allowed ? (await send({ action: 'provider-remove', site })).state === 'updated' : await allow(site);
        result.textContent = changed ? '' : t('Chat access stayed as it was.', 'Der Chat-Zugriff bleibt wie bisher.');
        await render();
      });
      action.setAttribute('aria-label', name + ' · ' + label);
      const item = element('li');
      item.append(rowContent(element('div'), providerIcon(name), textPair(name, allowed ? t('On', 'Ein') : t('Off', 'Aus')), action));
      return item;
    }));
  }
  void render();
  const root = element('div', '', 'stack');
  root.append(group, result);
  return root;
}
