import { askPreferencesKey, readAskPreferences, type AskPreferenceChange } from './ask-preferences';
import { categoryName, moreDetails, pill } from './cards';
import { copy, language } from './copy';
import type { SuggestedPill } from './messages';
import type { Site } from './providers';
import { compactLabel } from './short-label';
import { automaticAddNotice } from './ui/automatic-add-notice';
import { appendCardPill, cardPills, pillRemove } from './ui/bleib-card';
import { compactPills } from './ui/compact-pills';
import { chatPanel } from './ui/layout';
import { menuButton, type MenuEntry } from './ui/menu';

type Actions = {
  changed(expanded: boolean, byUser: boolean): void;
  leave(): void;
  remove(index: number): Promise<boolean>;
  set(change: AskPreferenceChange): Promise<boolean>;
  open(): Promise<unknown>;
};

export function automaticContext(items: SuggestedPill[], exact: string[] | undefined, site: Site,
  actions: Actions) {
  const pills = cardPills();
  const band = chatPanel(copy.addedDetails, pills);
  band.dataset.automaticContext = '';
  const notice = automaticAddNotice(band, copy.addedDetails, actions.changed, actions.leave);
  const entries: MenuEntry[] = [];
  let ask = false;
  const rows = new Map<number, { node: HTMLLIElement; category?: string }>();
  const menu = menuButton('', entries, copy.moreOptions, 'more');
  menu.root.classList.add('share-more');
  band.append(menu.root);

  function options() {
    const categories = [...new Set([...rows.values()].flatMap(row => row.category ? [row.category] : []))];
    const askOption = { label: copy.askBeforeAdding, role: 'menuitemcheckbox', checked: ask, disabled: ask,
      run: () => set({ type: 'ask-before-adding', enabled: true }) };
    entries.splice(0, entries.length,
      { label: copy.notOnSite, run: () => set({ type: 'not-on-site', site }) },
      ...categories.map(kind => ({ label: copy.dontSuggest(categoryName(kind, true).name), run: () => set({ type: 'not-this-kind', kind }) })),
      'separator',
      askOption,
      { label: copy.wallet, run: async () => { await actions.open(); } });
  }

  async function set(change: AskPreferenceChange) {
    if (!await actions.set(change)) return;
    if (change.type === 'ask-before-adding') { ask = change.enabled; options(); }
    else if (change.type === 'not-on-site') notice.collapse();
  }

  function remove(index: number) {
    rows.get(index)?.node.remove();
    rows.delete(index);
    options();
  }

  for (const [position, item] of items.entries()) {
    const detail = compactLabel(item.detail ?? '', item.kind, language, item.slot);
    const node = pill(exact?.[position] ?? item.detail ?? '', item.kind, detail);
    const row = appendCardPill(pills, node);
    rows.set(item.index, { node: row, category: item.category });
    const control = pillRemove(node, copy.leaveOut(detail.text), async () => {
      const focused = node.getRootNode() instanceof ShadowRoot && (node.getRootNode() as ShadowRoot).activeElement === control;
      if (!await actions.remove(item.index)) return;
      remove(item.index);
      if (focused && notice.root.isConnected) menu.trigger.focus({ preventScroll: true });
    });
  }
  options();
  menu.trigger.addEventListener('focus', refresh);
  menu.trigger.addEventListener('pointerenter', refresh);
  function refresh() {
    void chrome.storage.local.get(askPreferencesKey).then(values => {
      ask = readAskPreferences(values[askPreferencesKey]).askBeforeAdding;
      options();
    }).catch(() => {});
  }
  refresh();
  compactPills(pills, moreDetails);
  return { ...notice, remove, update(mode: 'logo' | 'full') {
    band.toggleAttribute('data-show-details', mode === 'full');
    notice.setExpanded(mode === 'full');
  } };
}
