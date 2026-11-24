import { categoryLabel, copy, language, statusText } from './copy';
import { actions, button, element } from './elements';
import { categories, send, useClick } from './messages';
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
    button(copy.setup, async () => { await chrome.runtime.openOptionsPage(); }),
  )));
  const result = await send({ action: 'status' });
  output.textContent = statusText(result.state);
}

async function options() {
  const output = status();
  const input = element('input');
  input.type = 'password';
  input.maxLength = 24;
  input.autocomplete = 'off';
  input.spellcheck = false;
  const form = element('form', '', 'stack');
  const submit = element('button', copy.pair, 'primary');
  submit.type = 'submit';
  form.append(field(copy.code, input), actions(submit));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!useClick(event) || submit.disabled) return;
    submit.disabled = true;
    const result = await send({ action: 'pair', code: input.value.trim() });
    input.value = '';
    output.textContent = statusText(result.state);
    submit.disabled = false;
  });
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
  app.classList.add('stack');
  app.append(element('h1', 'bleib'), element('p', copy.optionsDesc),
    card(element('h2', copy.pairTitle), element('p', copy.pairCopy, 'secondary'),
      actions(action('connect', copy.connect, output)), form, output),
    prefs, actions(action('access', copy.access, output)));
  const result = await send({ action: 'status' });
  output.textContent = statusText(result.state);
}

function fillForm() {
  const kind = element('select');
  kind.append(...categories.map(key => {
    const option = element('option', categoryLabel(key));
    option.value = key;
    return option;
  }));
  const question = element('input');
  question.maxLength = 500;
  return { kind, question, fields: [field(copy.kind, kind), field(copy.topic, question)] };
}

function exactDraft(content: string, name: string, ticket: string, output: HTMLElement, handleInsert: (result: string) => void) {
  const label = element('h2', copy.previewLabel);
  label.id = 'draft-label';
  label.tabIndex = -1;
  const draft = element('pre', content);
  draft.dir = 'auto';
  draft.setAttribute('aria-labelledby', label.id);
  const insert = button(copy.insert, async () => {
    const result = await send({ action: 'insert', ticket });
    handleInsert(result.state);
    output.textContent = statusText(result.state);
  }, true);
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
  const { kind, question, fields } = fillForm();
  const resultPanel = element('div', '', 'stack');
  let revision = 0;

  async function showPreview() {
    const version = ++revision;
    output.textContent = '';
    resultPanel.replaceChildren();
    const result = await send({ action: 'preview', kind: kind.value, question: question.value.trim() || undefined });
    if (version !== revision) return;
    if (result.state === 'approval_required' && result.approve_url) {
      output.textContent = copy.approval;
      resultPanel.append(actions(action('approve', copy.request, output, { url: result.approve_url }, true),
        button(copy.check, showPreview)));
    } else if (result.state === 'preview' && result.content && result.ticket) {
      const preview = exactDraft(result.content, name, result.ticket, output, state => {
        resultPanel.replaceChildren();
        if (state === 'inserted') window.close();
      });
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
  kind.addEventListener('change', clear);
  question.addEventListener('input', clear);
  app.append(element('h1', copy.fillTitle(name)), card(...fields,
    actions(button(copy.preview, showPreview, true), cancel), resultPanel, output));
}

if (document.body.classList.contains('popup')) void popup();
else if (document.body.classList.contains('options')) void options();
else void fill();
