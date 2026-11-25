import { materialSymbol, type SymbolName } from './card-icons';
import { complete, completeButton, waitForCompletion } from './cards';
import { actions, button, element } from './elements';
import type { Reply } from './messages';
import { kindLabels, type OwnerCopy } from './owner-copy';
import { ownerCall, type OwnerCommand } from './owner-transport';

export type Language = 'en' | 'de';
export type Page<T> = { items: T[]; next: number | null };

export interface OwnerView {
  copy: OwnerCopy;
  language: Language;
  stage: HTMLElement;
  reload(): Promise<void>;
  locked(message?: string): Promise<void>;
  report(reply: Reply, output?: HTMLElement): boolean;
  banner(message: string, extra?: HTMLElement): void;
}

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

export function field(label: string, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
  const shell = element('label', '', input instanceof HTMLInputElement && input.type === 'checkbox' ? 'check' : '');
  const labelText = element('span', label);
  input.setAttribute('aria-label', label);
  shell.append(...(shell.classList.contains('check') ? [input, labelText] : [labelText, input]));
  return shell;
}

export function input(value = '', type = 'text', maximum = 1024) {
  const field = element('input');
  field.type = type;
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

const symbols: Record<keyof typeof kindLabels, SymbolName> = {
  health: 'favorite', travel: 'flight', food: 'restaurant', private: 'lock', credentials: 'lock',
  identity: 'badge', contact: 'call', preferences: 'tune', work: 'work', education: 'school',
  location: 'location_on', schedule: 'schedule', activities: 'directions_run', finances: 'paid', relationships: 'person',
};

export function kindLabel(view: OwnerView, kind: keyof typeof kindLabels) {
  return kindLabels[kind][view.language === 'de' ? 1 : 0];
}

export function kindPill(view: OwnerView, kind: keyof typeof kindLabels) {
  return symbolPill(kindLabel(view, kind), kindSymbol(kind));
}

export const kindSymbol = (kind: keyof typeof kindLabels) => symbols[kind];

export function doneAction(view: OwnerView, title: string, done: string, run: () => Promise<Reply>,
  output?: HTMLElement, after?: (reply: Reply) => void | Promise<void>) {
  const control = completeButton(title, done, async () => {
    const reply = await run();
    if (!view.report(reply, output)) return;
    complete(control);
    await waitForCompletion(control);
    await after?.(reply);
  });
  return control;
}

type DialogContent = HTMLElement[] | { body: HTMLElement[]; primary: HTMLButtonElement };

export function dialog(view: OwnerView, title: string, build: (shell: HTMLDialogElement) => DialogContent, closeLabel = view.copy.cancel) {
  const shell = element('dialog');
  const heading = element('h2', title);
  heading.id = 'owner-dialog-title';
  shell.setAttribute('aria-labelledby', heading.id);
  const body = element('div', '', 'card');
  const close = button(closeLabel, () => shell.close());
  const content = build(shell);
  if (Array.isArray(content)) {
    const dismiss = actions(close);
    dismiss.classList.add('dialog-dismiss');
    body.append(heading, ...content, dismiss);
  } else {
    const footer = element('div', '', 'sheet-actions');
    footer.append(content.primary, close);
    body.append(heading, ...content.body, footer);
  }
  shell.append(body);
  shell.addEventListener('close', () => shell.remove(), { once: true });
  view.stage.append(shell);
  shell.showModal();
  return shell;
}

export async function paginate<T>(view: OwnerView, root: HTMLElement, read: (offset: number) => OwnerCommand,
  render: (items: T[]) => void) {
  const load = async (offset: number) => {
    const reply = await ownerCall(read(offset));
    if (!view.report(reply)) return;
    const { items, next } = reply.value as Page<T>;
    render(items);
    if (next !== null) {
      root.append(button(view.copy.more, async () => {
        root.replaceChildren();
        await load(next);
      }));
    }
  };
  await load(0);
}
