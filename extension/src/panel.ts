import { complete, completeButton, waitForCompletion } from './cards';
import { copy, language, statusText } from './copy';
import { actions, button, element } from './elements';
import { send } from './messages';
import { memoryGuide } from './memory-guide';
import { providers, sites, type Site } from './providers';

document.documentElement.lang = language;
const app = document.querySelector<HTMLElement>('#app')!;

function status() {
  const node = element('p', '', 'status');
  node.setAttribute('role', 'status');
  return node;
}

function field(text: string, input: HTMLElement, checkbox = false) {
  const label = element('label', '', checkbox ? 'check' : '');
  if (checkbox) label.append(input, element('span', text));
  else label.append(element('span', text), input);
  return label;
}

function card(...content: HTMLElement[]) {
  const panel = element('section', '', 'card');
  panel.append(...content);
  return panel;
}

function action(type: string, title: string, output: HTMLElement, values?: Record<string, unknown>, primary = false) {
  return button(title, async () => {
    const result = await send({ action: type, ...values });
    if (result.state !== 'opened') output.textContent = statusText(result.state);
  }, primary);
}

async function popup() {
  const output = status();
  app.append(card(element('h1', 'bleib'), output, actions(
    action('wallet', copy.wallet, output, undefined, true),
    action('import-start', copy.bring, output),
    button(copy.setup, async () => { await chrome.runtime.openOptionsPage(); }),
  )));
  const result = await send({ action: 'review-status' });
  output.textContent = result.count ? copy.weekly(result.count) : result.week ? copy.week(result.week.agents, result.week.facts, result.week.privacy) : statusText(result.state);
}

async function options() {
  const output = status();
  let polling: ReturnType<typeof setInterval> | undefined;
  const connect = button(copy.connect, async () => {
    const result = await send({ action: 'connect' });
    if (result.state !== 'opened' || !result.code) { output.textContent = statusText(result.state); return; }
    output.textContent = copy.connectPending(result.code);
    clearInterval(polling);
    polling = setInterval(() => {
      void send({ action: 'connection' }).then(result => {
        if (result.state === 'paired' || result.state === 'expired') {
          clearInterval(polling);
          output.textContent = result.state === 'expired' ? copy.connectExpired : statusText(result.state);
        }
      });
    }, 1000);
  }, true);
  window.addEventListener('pagehide', () => clearInterval(polling));
  const prefs = element('section', '', 'card');
  prefs.append(element('h2', copy.siteSettings));
  for (const site of sites) {
    const input = element('input');
    input.type = 'checkbox';
    input.checked = !(await chrome.storage.local.get(`muted:${site}`))[`muted:${site}`];
    input.addEventListener('change', async event => {
      if (!event.isTrusted) return;
      if ((await send({ action: 'enable', site, enabled: input.checked })).state !== 'updated') {
        input.checked = !input.checked;
        output.textContent = copy.unavailable;
      }
    });
    prefs.append(field(providers[site].name, input, true));
  }
  const withdraw = button(copy.consentWithdraw, async () => {
    const result = await send({ action: 'consent-withdraw' });
    if (result.state === 'consent_required') window.location.reload();
    else output.textContent = copy.unavailable;
  });
  app.classList.add('stack');
  app.append(element('h1', 'bleib'), element('p', copy.optionsDesc),
    card(element('h2', copy.pairTitle), element('p', copy.pairCopy, 'secondary'),
      actions(connect), output),
    prefs, actions(action('import-start', copy.bring, output), action('access', copy.access, output), withdraw),
    element('p', copy.sharingRules, 'secondary'), ...sites.map(site => memoryGuide(site)));
  const result = await send({ action: 'status' });
  output.textContent = statusText(result.state);
}

function fillForm() {
  const question = element('input');
  question.maxLength = 500;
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
  const showPanel = () => document.body.classList.contains('popup') ? popup() : options();
  const current = await send({ action: 'consent-status' });
  if (current.state === 'consent_granted') return showPanel();
  const output = status();
  if (current.state !== 'consent_required') output.textContent = copy.unavailable;
  const allow = button(copy.consentAllow, async () => {
    const result = await send({ action: 'consent-accept' });
    if (result.state !== 'consent_granted') {
      output.textContent = copy.unavailable;
      return;
    }
    app.replaceChildren();
    await showPanel();
    app.querySelector('h1')?.setAttribute('tabindex', '-1');
    app.querySelector('h1')?.focus();
  }, true);
  app.append(card(element('h1', copy.consentTitle), element('p', copy.consentRead), element('p', copy.consentLocal), element('p', copy.consentFill),
    actions(allow, action('wallet', copy.wallet, output)), output));
  if (!document.body.classList.contains('popup')) {
    app.classList.add('stack');
    app.append(...sites.map(site => memoryGuide(site)));
  }
}

void openPanel();
