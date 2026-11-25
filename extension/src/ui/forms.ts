import { materialSymbol, type SymbolName } from './icons';
import { ownerIcon } from './layout';
import { element } from './elements';

export function section(title: string, ...items: HTMLElement[]) {
  const card = element('section', '', 'card');
  card.append(element('h2', title), ...items);
  return card;
}

export function alert() {
  const message = element('p', '', 'notice');
  message.setAttribute('role', 'alert');
  return message;
}

export function description(values: [string, string][]) {
  const list = element('dl');
  for (const [term, value] of values) {
    const text = element('dd', value);
    text.dir = 'auto';
    list.append(element('dt', term), text);
  }
  return list;
}

export function field(label: string, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, style = 'toggle') {
  const shell = element('label', '', input instanceof HTMLInputElement && input.type === 'checkbox' ? style === 'checkbox' ? 'checkbox' : 'check' : '');
  const labelText = element('span', label);
  input.setAttribute('aria-label', label);
  shell.append(...(shell.matches('.check, .checkbox') ? [input, labelText] : [labelText, input]));
  return shell;
}

export function input(value = '', type = 'text', maximum = 1024) {
  const field = element('input');
  field.type = type;
  field.dataset.ui = type === 'password' ? 'secure-field' : type === 'search' ? 'search-field' : type;
  field.value = value;
  field.maxLength = maximum;
  return field;
}

export function password() {
  const control = input('', 'password');
  control.autocomplete = 'current-password';
  control.required = true;
  return control;
}

export function select(choices: [string, string][], value: string) {
  const control = element('select');
  for (const [key, label] of choices) {
    const option = element('option', label);
    option.value = key;
    control.append(option);
  }
  control.value = value;
  return control;
}

export function symbolPill(label: string, symbol?: SymbolName) {
  const pill = element('span', '', 'pill');
  if (symbol) {
    const icon = materialSymbol(symbol);
    icon.classList.add('symbol');
    icon.dataset.symbol = symbol;
    pill.append(icon);
  }
  pill.append(element('span', label));
  return pill;
}


export function progress(label: string, value?: number) {
  const control = element('progress');
  control.setAttribute('aria-label', label);
  if (value !== undefined) control.value = value;
  return control;
}

export function radioGroup(label: string, name: string, choices: readonly (readonly [string, string])[], segmented = false) {
  const group = element('fieldset', '', segmented ? 'filter-pills segmented' : 'filter-pills');
  group.append(element('legend', label));
  for (const [index, [value, text]] of choices.entries()) {
    const option = element('label', '', 'filter-pill');
    const radio = input(value, 'radio');
    radio.name = name;
    radio.checked = index === 0;
    option.append(radio, element('span', text));
    group.append(option);
  }
  return group;
}

export function searchField(label: string, maximum = 120) {
  const control = input('', 'search', maximum);
  control.placeholder = label;
  control.setAttribute('aria-label', label);
  const root = element('div', '', 'search-field');
  root.append(ownerIcon('search'), control);
  return { root, control };
}
