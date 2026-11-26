import { siteAccessPopup, siteAccessView } from './site-access-view';
import { watchToolbarAppearance } from './toolbar-appearance';
import { complete, completeButton, waitForCompletion } from './ui/button-state';
import { field, input, searchField } from './ui/forms';
import { mark } from './ui/icons';
import { ownerIcon, panel as card, status } from './ui/layout';
import { copy, language, statusText } from './copy';
import { actions, button, buttonIconLabel, buttonLabel, element } from './ui/elements';
import { send } from './messages';
import { memoryGuide } from './memory-guide';
import { providers, sites, type Site } from './providers';

document.documentElement.lang = language;
watchToolbarAppearance();
const app = document.querySelector<HTMLElement>('#app')!;

function action(type: string, title: string, output: HTMLElement, values?: Record<string, unknown>, primary = false) {
  return button(title, async () => {
    const result = await send({ action: type, ...values });
    if (result.state !== 'opened') output.textContent = statusText(result.state);
  }, primary);
}

const setupTitle = language === 'de' ? 'bleib einrichten' : 'Set up bleib';

function memorySearch(output: HTMLElement) {
  const de = language === 'de';
  const search = searchField(de ? 'Erinnerungen suchen' : 'Search memories', 120, de ? 'Suche leeren' : 'Clear search');
  const results = element('div', '', 'module-list popup-search-results');
  const root = element('div', '', 'stack');
  root.append(search.root, results);
  let revision = 0;
  let timer: ReturnType<typeof setTimeout>;
  let matches: { id: string; title: string }[] = [];
  const copyMemory = async ({ id }: { id: string }) => {
    const result = await send({ action: 'popup-memory', id });
    try {
      if (result.state !== 'owner_ok' || typeof result.value !== 'string') throw new Error();
      await navigator.clipboard.writeText(result.value);
      output.textContent = de ? 'Erinnerung kopiert.' : 'Memory copied.';
    } catch { output.textContent = de ? 'Öffne dein bleib, um zu kopieren.' : 'Open your bleib to copy.'; }
  };
  async function refresh(query: string, version: number) {
    const result = await send({ action: 'popup-search', query, language });
    if (version !== revision || result.state !== 'owner_ok') return;
    matches = result.value as typeof matches;
    results.replaceChildren(...matches.map(memory => {
      const control = button(memory.title, () => copyMemory(memory));
      control.replaceChildren(buttonLabel(memory.title));
      control.setAttribute('aria-label', (de ? 'Kopieren: ' : 'Copy: ') + memory.title);
      return control;
    }));
    if (!matches.length) results.append(status(de ? 'Keine passenden Erinnerungen.' : 'No matching memories.'));
  }
  search.control.addEventListener('input', () => {
    const version = ++revision;
    matches = [];
    results.replaceChildren();
    clearTimeout(timer);
    if (search.control.value.trim()) timer = setTimeout(() => { void refresh(search.control.value, version); }, 45);
  });
  search.control.addEventListener('keydown', event => {
    if (!event.isTrusted || event.isComposing) return;
    if (event.key === 'ArrowDown' && matches.length) {
      event.preventDefault();
      results.querySelector('button')?.focus();
    } else if (event.key === 'Enter' && search.control.value.trim()) {
      event.preventDefault();
      void (async () => {
        if (!matches.length) {
          clearTimeout(timer);
          await refresh(search.control.value, ++revision);
        }
        if (matches[0]) await copyMemory(matches[0]);
      })();
    }
  });
  return { root, control: search.control };
}

async function popup(initialized: boolean, unlocked: boolean) {
  const output = status();
  const title = element('h1', '', 'module-title');
  title.append(mark(), document.createTextNode('bleib'));
  const list = element('div', '', 'module-list');
  const shortcuts = [
    [action('wallet', initialized ? copy.wallet : setupTitle, output), 'lock'],
    [action('import-start', copy.bring, output), 'badge'],
    [button(copy.setup, async () => { await chrome.runtime.openOptionsPage(); }), 'tune'],
  ] as const;
  for (const [control, icon] of shortcuts) {
    buttonIconLabel(control, ownerIcon(icon));
    list.append(control);
  }
  const search = unlocked ? memorySearch(output) : undefined;
  const module = card(title, ...(search ? [search.root] : []), output, list);
  module.classList.add('glass');
  if (!FIXTURE_ORIGIN && initialized) list.append(...siteAccessPopup(language));
  app.append(module);
  search?.control.focus();
  performance.mark('bleib-popup-interactive');
  const waiting = (await send({ action: 'tour-exports' })).value as Partial<Record<Site, { arrived?: boolean }>> | undefined;
  const site = waiting && sites.find(site => waiting[site]);
  if (site) {
    const de = language === 'de';
    const name = providers[site].name;
    const label = waiting[site]?.arrived ? (de ? `Dein Export von ${name} ist da.` : `Your ${name} export is here.`) :
      (de ? `Dein Export von ${name} steht noch aus` : `Waiting for your ${name} export`);
    const notice = element('div', '', 'stack');
    notice.append(element('p', label, 'secondary'), actions(
      action('tour-open-export', de ? 'Export hinzufügen' : 'Add your export', output, { site }),
      button(de ? 'Ausblenden' : 'Dismiss', async () => {
        if ((await send({ action: 'tour-export-dismiss', site })).state === 'owner_ok') notice.remove();
      })));
    module.append(notice);
  }
  const result = await send({ action: 'review-status' });
  output.textContent ||= result.count ? copy.weekly(result.count) : result.week ? copy.week(result.week.agents, result.week.facts, result.week.privacy) : statusText(result.state);
}

async function options() {
  const output = status();
  const prefs = element('section', '', 'card');
  prefs.append(element('h2', copy.siteSettings));
  if (!FIXTURE_ORIGIN) prefs.append(siteAccessView(language));
  else for (const site of sites) {
    const toggle = input('', 'checkbox');
    toggle.checked = !(await chrome.storage.local.get(`muted:${site}`))[`muted:${site}`];
    toggle.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      if ((await send({ action: 'enable', site, enabled: toggle.checked })).state !== 'updated') {
        toggle.checked = !toggle.checked;
        output.textContent = copy.unavailable;
      }
    });
    prefs.append(field(providers[site].name, toggle));
  }
  const withdraw = button(copy.consentWithdraw, async () => {
    const result = await send({ action: 'consent-withdraw' });
    if (result.state === 'consent_required') window.location.reload();
    else output.textContent = copy.unavailable;
  });
  app.classList.add('stack');
  app.append(element('h1', 'bleib'), element('p', copy.optionsDesc),
    actions(action('wallet', copy.wallet, output, undefined, true)), output,
    prefs, actions(action('import-start', copy.bring, output), action('access', copy.access, output), withdraw),
    element('p', copy.sharingRules, 'secondary'), ...sites.map(site => memoryGuide(site)));
  const result = await send({ action: 'status' });
  output.textContent = statusText(result.state);
}

function fillForm() {
  const question = input('', 'text', 500);
  question.required = true;
  return { question, fields: [field(copy.topic, question)] };
}

function exactDraft(content: string, name: string, ticket: string, output: HTMLElement, clearPreview: () => void) {
  const label = element('h2', copy.previewLabel);
  label.id = 'draft-label';
  label.tabIndex = -1;
  const draft = element('pre', content);
  draft.dir = 'auto';
  draft.setAttribute('aria-labelledby', label.id);
  const insert = completeButton(copy.add, copy.added, async () => {
    const result = await send({ action: 'insert', ticket });
    if (result.state === 'inserted') {
      complete(insert);
      await waitForCompletion(insert);
      window.close();
    } else if (insert.isConnected) {
      clearPreview();
      output.textContent = statusText(result.state);
    }
  });
  return { label, content: [label, element('p', copy.fillCopy(name)), draft, actions(insert)] };
}

async function fill() {
  const output = status();
  const cancel = button(copy.cancel, () => window.close());
  const info = await send({ action: 'destination' });
  app.classList.add('stack');
  if (!info.site || !sites.includes(info.site)) {
    output.textContent = statusText(info.state);
    app.append(card(element('h1', 'bleib'), output, actions(cancel)));
    return;
  }
  const name = providers[info.site as Site].name;
  const { question, fields } = fillForm();
  const resultPanel = element('div', '', 'stack');
  let revision = 0;

  async function showPreview() {
    const version = ++revision;
    output.textContent = '';
    resultPanel.replaceChildren();
    const result = await send({ action: 'preview', language, question: question.value.trim() });
    if (version !== revision) return;
    if (result.state === 'approval_required' && result.grant_request_id) {
      output.textContent = copy.approval;
      resultPanel.append(actions(action('approve', copy.request, output, { id: result.grant_request_id }, true),
        button(copy.check, showPreview)));
    } else if (result.state === 'preview' && result.content && result.ticket) {
      const preview = exactDraft(result.content + '\n' + question.value.trim(), name, result.ticket, output,
        () => resultPanel.replaceChildren());
      resultPanel.append(...preview.content);
      preview.label.focus();
    } else {
      output.textContent = statusText(result.state);
    }
  }

  const clear = () => {
    revision++;
    resultPanel.replaceChildren();
    output.textContent = '';
  };
  question.addEventListener('input', clear);
  app.append(element('h1', copy.fillTitle(name)), card(...fields,
    actions(button(copy.preview, showPreview, true), cancel), resultPanel, output));
}

async function openPanel() {
  if (document.body.classList.contains('fill')) return fill();
  const popupPage = document.body.classList.contains('popup');
  const ready = popupPage ? send({ action: 'setup-status' }) : undefined;
  const current = await send({ action: 'consent-status' });
  const state = await ready;
  const initialized = state?.state === 'ready';
  const unlocked = initialized && (state.value as { unlocked?: boolean })?.unlocked === true;
  const showPanel = () => popupPage ? popup(initialized, unlocked) : options();
  if (!FIXTURE_ORIGIN || current.state === 'consent_granted') return showPanel();
  const output = status();
  const needsSetup = popupPage && !initialized;
  if (current.state !== 'consent_required') output.textContent = copy.unavailable;
  const allow = button(copy.consentAllow, async () => {
    const result = await send({ action: 'consent-accept' });
    if (result.state !== 'consent_granted') {
      output.textContent = copy.unavailable;
      return;
    }
    app.replaceChildren();
    await showPanel();
    if (popupPage && initialized) return;
    app.querySelector('h1')?.setAttribute('tabindex', '-1');
    app.querySelector('h1')?.focus();
  }, true);
  app.append(card(element('h1', copy.consentTitle), element('p', copy.consentRead), element('p', copy.consentLocal), element('p', copy.consentFill),
    actions(allow, action('wallet', needsSetup ? setupTitle : copy.wallet, output)), output));
  if (popupPage) performance.mark('bleib-popup-interactive');
  if (!document.body.classList.contains('popup')) {
    app.classList.add('stack');
    app.append(...sites.map(site => memoryGuide(site)));
  }
}

void openPanel();
