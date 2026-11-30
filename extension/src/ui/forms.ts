import { closeGlyph, materialSymbol, popUpChevrons, type SymbolName } from './icons';
import { ownerIcon } from './layout';
import { button, element, iconButton, setLines } from './elements';
import { pageLabel } from './page-text';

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

// A field's error, where it happened (blueprint 16): the warning glyph and one sentence under the control, tied to it
// with aria-invalid and aria-describedby, and an optional named action trailing the sentence, as Retry or Copy Prompt.
export function fieldError(control: HTMLElement) {
  const root = element('div', '', 'field-error');
  root.hidden = true;
  const glyph = materialSymbol('warning');
  glyph.classList.add('field-error-glyph');
  const text = element('p', '');
  text.id = `field-error-${crypto.randomUUID()}`;
  text.setAttribute('role', 'alert');
  root.append(glyph, text);
  const described = (ids: string[]) => ids.length ? control.setAttribute('aria-describedby', ids.join(' ')) : control.removeAttribute('aria-describedby');
  const others = () => (control.getAttribute('aria-describedby') ?? '').split(/\s+/u).filter(id => id && id !== text.id);
  return {
    root,
    show(message: string, action?: HTMLElement) {
      // One sentence per line, as every short block (0.10 spec, rule 7).
      setLines(text, message);
      root.replaceChildren(glyph, text, ...(action ? [action] : []));
      root.hidden = false;
      control.setAttribute('aria-invalid', 'true');
      described([...others(), text.id]);
    },
    clear() {
      if (root.hidden) return;
      root.hidden = true;
      text.textContent = '';
      control.removeAttribute('aria-invalid');
      described(others());
    },
  };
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
  const check = input instanceof HTMLInputElement && input.type === 'checkbox';
  if (check && style !== 'checkbox') return switchField(label, input);
  const shell = element('label', '', check ? 'checkbox' : '');
  const labelText = element('span', label);
  input.setAttribute('aria-label', label);
  shell.append(...(check ? [input, labelText] : [labelText, input]));
  return shell;
}

// HIG Toggles: a mini switch for a single row in a grouped form, regular for the primary setting it governs.
export function switchField(label: string, control: HTMLInputElement, showLabel = true, size: 'mini' | 'regular' = 'mini') {
  const shell = element('label', '', 'check');
  shell.dataset.ui = 'switch';
  control.setAttribute('role', 'switch');
  control.setAttribute('aria-label', label);
  const track = element('span', '', 'switch-track');
  track.setAttribute('aria-hidden', 'true');
  const visual = element('span', '', size === 'regular' ? 'switch-control regular' : 'switch-control');
  visual.append(control, track);
  shell.append(visual);
  if (showLabel) shell.append(element('span', label));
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

// A passphrase field's show/hide eye, inside its label after the field (founder). The eye shows what is typed in
// clear and back; the field keeps its name and focus.
export function revealToggle(control: HTMLInputElement, labels: { show: string; hide: string }) {
  const eye = button('', () => {
    const shown = control.type === 'text';
    control.type = shown ? 'password' : 'text';
    eye.setAttribute('aria-label', shown ? labels.show : labels.hide);
    eye.setAttribute('aria-pressed', String(!shown));
    eye.replaceChildren(materialSymbol(shown ? 'visibility' : 'visibility_off'));
    eye.querySelector('svg')?.classList.add('button-icon');
  });
  eye.type = 'button';
  eye.dataset.ui = 'icon-button';
  eye.classList.add('reveal-toggle', 'plain');
  eye.setAttribute('aria-label', labels.show);
  eye.setAttribute('aria-pressed', 'false');
  const icon = materialSymbol('visibility');
  icon.classList.add('button-icon');
  eye.append(icon);
  return eye;
}

// The Caps Lock symbol inside a password field's trailing edge while Caps Lock is on, as the macOS login window draws
// it. It reads the key state from the person's own key presses and clicks; the field's label shell holds it.
export function capsLockHint(shell: HTMLElement, control: HTMLInputElement, label: string) {
  const symbol = materialSymbol('keyboard_capslock');
  symbol.classList.add('caps-lock-symbol');
  symbol.setAttribute('role', 'img');
  symbol.setAttribute('aria-label', label);
  symbol.setAttribute('aria-hidden', 'true');
  const show = (event: KeyboardEvent | MouseEvent) => {
    const on = event.getModifierState('CapsLock') && document.activeElement === control;
    symbol.setAttribute('aria-hidden', String(!on));
    shell.classList.toggle('caps-lock-on', on);
  };
  for (const type of ['keydown', 'keyup', 'mousedown'] as const) control.addEventListener(type, show);
  control.addEventListener('blur', () => { shell.classList.remove('caps-lock-on'); symbol.setAttribute('aria-hidden', 'true'); });
  shell.classList.add('caps-lock-field');
  shell.append(symbol);
  return shell;
}

export function password() {
  const control = input('', 'password');
  control.autocomplete = 'current-password';
  return control;
}

// macOS's pop-up button over a native select, so the system keeps its keys, type-ahead and form value. Where the
// browser draws a customizable select, the face shows the current value and the same up/down chevrons as
// menuButton's pop-ups, and it is as wide as the longest choice, as NSPopUpButton is, so choosing never moves the row.
// Any other browser ignores the face and draws its own select with the chevrons from design.css.
export function select(choices: [string, string][], value: string) {
  const control = element('select', '', 'pop-up');
  const face = element('button', '', 'pop-up-face');
  face.dataset.ui = 'pop-up';
  const title = element('span', '', 'pop-up-title');
  const sizers = choices.map(([, label]) => element('span', label, 'pop-up-sizer'));
  for (const sizer of sizers) sizer.setAttribute('aria-hidden', 'true');
  title.append(document.createElement('selectedcontent'), ...sizers);
  const chevrons = popUpChevrons();
  chevrons.classList.add('button-icon');
  face.append(title, chevrons);
  control.append(face);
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
  pill.dataset.ui = 'pill';
  if (symbol) {
    const icon = materialSymbol(symbol);
    icon.classList.add('symbol');
    icon.dataset.symbol = symbol;
    pill.append(icon);
  }
  pill.append(pageLabel(label));
  return pill;
}

export function editablePill(text: string, label: string, maximum: number) {
  const edit = input(text, 'text', maximum);
  edit.size = text.length;
  edit.dir = 'auto';
  edit.autocomplete = 'off';
  edit.classList.add('pill');
  edit.dataset.ui = 'pill';
  edit.setAttribute('aria-label', label);
  // Where field-sizing is not supported, the size attribute keeps the pill as wide as its words.
  edit.addEventListener('input', () => { edit.size = Math.max(1, edit.value.length); });
  return edit;
}


export function progress(label: string, value?: number) {
  const control = element('progress');
  control.setAttribute('aria-label', label);
  if (value !== undefined) control.value = value;
  return control;
}

export function inlineProgress(label: string) {
  const row = element('div', '', 'inline-progress');
  row.setAttribute('role', 'status');
  const indicator = progress(label);
  indicator.setAttribute('aria-hidden', 'true');
  row.append(indicator, element('span', label));
  return row;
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

// `placeholder` is the short word the field shows, as Passwords shows "Search"; `label` names it in full.
export function searchField(label: string, maximum = 120, clearLabel?: string, placeholder = label) {
  const control = input('', 'search', maximum);
  control.placeholder = placeholder;
  control.setAttribute('aria-label', label);
  const root = element('div', '', 'search-field');
  root.append(ownerIcon('search'), control);
  let clear: HTMLButtonElement | undefined;
  if (clearLabel) {
    clear = iconButton(clearLabel, closeGlyph(), () => {
      control.value = '';
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.focus();
    });
    root.classList.add('clearable-search');
    clear.classList.add('search-clear');
    clear.hidden = true;
    control.addEventListener('input', () => { clear!.hidden = !control.value; });
    root.append(clear);
  }
  // A search field stays the quiet fill capsule while you type in it: the ring shows only when Tab brings you there,
  // never for the focus the window gives it on open or a click into it.
  function quiet() {
    control.dataset.initialFocus = '';
    control.addEventListener('blur', () => { delete control.dataset.initialFocus; }, { once: true });
  }
  control.addEventListener('pointerdown', quiet);
  function focusForSearch() {
    quiet();
    control.focus({ preventScroll: true });
  }
  // A value set by bleib, such as the field clearing after a save, shows or hides the clear button as typing does,
  // without the input event that would start a new search.
  function setValue(value: string) {
    control.value = value;
    if (clear) clear.hidden = !value;
  }
  return { root, control, focusForSearch, setValue };
}


export function categoryPill(label: string, count: number | undefined, selected: boolean, change: () => void, symbol?: SymbolName) {
  const control = button('', change);
  control.classList.add('category-pill');
  control.setAttribute('aria-pressed', String(selected));
  const pill = symbolPill(label, symbol);
  if (count !== undefined) pill.append(element('span', String(count), 'pill-count'));
  control.append(pill);
  return control;
}
