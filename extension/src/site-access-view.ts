import { send } from './messages';
import { permissionExplanation, providerTextAccess, requestSite } from './provider-consent';
import { providers, sites, type Site } from './providers';
import { actions, button, buttonIconLabel, element } from './ui/elements';
import { listRows, ownerIcon, providerIcon, rowContent, rowList, status, textPair } from './ui/layout';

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
  const toggle = button(t('Use bleib with an AI', 'bleib mit einer KI nutzen'), () => {
    options.hidden = !options.hidden;
    toggle.setAttribute('aria-expanded', String(!options.hidden));
    if (options.hidden) {
      choose.replaceChildren();
      result.textContent = '';
    }
  });
  buttonIconLabel(toggle, ownerIcon('smart_toy'));
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', options.id);
  const choose = element('div', '', 'popup-provider-options');
  options.append(actions(...sites.map(site => button(providers[site].name, async () => {
    result.textContent = '';
    if (await providerTextAccess(site) === 'allowed') {
      await send({ action: 'provider-open', site });
      return;
    }
    if ((await send({ action: 'provider-prepare', site })).state !== 'ready' || options.hidden) return;
    const grant = button(t('Allow access', 'Zugriff erlauben'), async () => {
      if (await requestSite(site)) await send({ action: 'provider-finish', site });
      else result.textContent = t('You can allow access later.', 'Du kannst den Zugriff später erlauben.');
    });
    choose.replaceChildren(element('p', permissionExplanation(site, language)), grant);
    grant.focus();
  }))), choose, result);
  return [toggle, options];
}

export function siteAccessView(language: 'en' | 'de') {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const rows = listRows();
  const group = rowList(t('Chat access by site', 'Chat-Zugriff pro Website'), rows);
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
      item.append(rowContent(element('div'), providerIcon(name), textPair(name,
        allowed ? t('Access allowed', 'Zugriff erlaubt') : permissionExplanation(site, language)), action));
      return item;
    }));
  }
  void render();
  const root = element('div', '', 'stack');
  root.append(group, result);
  return root;
}
