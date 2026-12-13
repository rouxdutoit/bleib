import { send } from './messages';
import { providerTextAccess } from './provider-consent';
import { providers, sites, type Site } from './providers';
import { element, setLines } from './ui/elements';
import { input, switchField } from './ui/forms';
import { groupFooter, listRows, providerIcon, rowContent, rowList, status, textPair } from './ui/layout';
export function chatAccessPane(language: 'en' | 'de') {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const result = status();
  const rows = listRows();
  const perSite = rowList('', rows);
  perSite.dataset.chatAccessSites = '';
  perSite.append(groupFooter(t('bleib checks your drafts on this device. Switch an AI off to pause bleib there; it still warns you before you send a password or key.',
    'bleib prüft deine Entwürfe auf diesem Gerät. Schalte eine KI aus, um bleib dort zu pausieren; vor dem Senden eines Passworts oder Schlüssels warnt es dich trotzdem.')));
  // A disconnected AI reads off with "Disconnected" under its name; switching it on reconnects it.
  const siteRow = (site: Site, allowed: boolean, disconnected: boolean) => {
    const name = providers[site].name;
    const control = input('', 'checkbox');
    control.checked = allowed;
    control.dataset.site = site;
    control.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      const on = control.checked;
      control.disabled = true;
      const changed = (await send({ action: on ? 'provider-resume' : 'provider-remove', site })).state === 'updated';
      control.disabled = false;
      setLines(result, changed ? '' : t('Chat access stayed as it was.', 'Der Chat-Zugriff bleibt wie bisher.'));
      if (changed) await render(site);
      else control.checked = !on;
    });
    const item = element('li');
    item.append(rowContent(element('div'), providerIcon(name), textPair(name, disconnected ? t('Disconnected', 'Getrennt') : undefined),
      switchField(name, control, false)));
    return item;
  };
  async function render(focus?: Site) {
    const [off, ...states] = await Promise.all([send({ action: 'disconnected-sites' }),
      ...sites.map(site => providerTextAccess(site))]);
    const disconnected = (off.value ?? []) as Site[];
    rows.replaceChildren(...sites.map((site, index) => {
      const away = disconnected.includes(site);
      return siteRow(site, states[index] === 'allowed' && !away, away);
    }));
    if (focus) rows.querySelector<HTMLInputElement>(`[data-site="${focus}"]`)?.focus();
  }
  void render();
  const root = element('div', '', 'stack');
  root.dataset.chatAccess = '';
  root.append(perSite, result);
  return root;
}
