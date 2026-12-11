import { button, element, pressButton } from './elements';
import { markGlyph } from './icons';

type SheetContent = { body: HTMLElement[]; primary?: HTMLButtonElement; subtitle?: string;
  initialFocus?: 'title'; cancel?: HTMLButtonElement; alternatives?: HTMLButtonElement[]; footer?: HTMLElement };
type DialogContent = HTMLElement[] | SheetContent;

export function requestDialogClose(shell: HTMLDialogElement) {
  if (typeof shell.requestClose === 'function') shell.requestClose();
  else if (shell.dispatchEvent(new Event('cancel', { cancelable: true }))) shell.close();
}

function labelledDialog(title: string, appearance = '') {
  const shell = element('dialog', '', appearance);
  const heading = element('h2', title, 'sheet-title');
  heading.id = `dialog-title-${crypto.randomUUID()}`;
  shell.setAttribute('aria-labelledby', heading.id);
  return { shell, heading };
}

// A sheet title can carry one small pill, such as Pilot, on its own line (System Settings badges).
// A sheet whose step changes can say what the new step does in its one description line.
export function describeDialog(shell: HTMLDialogElement, text: string) {
  const id = shell.getAttribute('aria-describedby');
  const description = id ? shell.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : null;
  if (!description) return;
  description.textContent = text;
  description.hidden = !text;
}

type SheetStep = { title: string; description: string; descriptionLabel?: string; accessory?: HTMLElement; body: HTMLElement[]; note: string | string[];
  noteAccessory?: HTMLElement; lead?: Element; figure?: HTMLElement; footer: HTMLElement[] };

// A sheet that goes on to its next step keeps its frame and changes what it says, as Setup Assistant's pages do: an
// optional symbol leading the title on its line, an optional figure, the description (with one
// quiet control beside it, if any), the closing statement (one sentence per line, with its own quiet control, if any),
// the scrolling body and the footer. The header is the moment; the list is the last thing before the buttons (loop 3
// P2-7). It returns the way back to the step before, exactly as it was.
export function restageSheet(shell: HTMLDialogElement, step: SheetStep) {
  const card = shell.querySelector<HTMLElement>(':scope > .card');
  const header = card?.querySelector<HTMLElement>(':scope > .sheet-header');
  const heading = header?.querySelector<HTMLElement>('.sheet-title');
  const body = card?.querySelector<HTMLElement>(':scope > .sheet-body');
  const footer = card?.querySelector<HTMLElement>(':scope > .sheet-actions');
  if (!card || !header || !heading || !body || !footer) return () => {};
  const before = { title: heading.textContent ?? '', header: [...header.childNodes], body: [...body.childNodes],
    footer: [...footer.childNodes], described: shell.getAttribute('aria-describedby') };
  const description = element('p', step.description, 'secondary');
  description.id = `description-${heading.id}`;
  const spokenDescription = step.descriptionLabel ? element('span', step.descriptionLabel, 'visually-hidden sheet-accessible-description') : undefined;
  if (spokenDescription) spokenDescription.id = `spoken-${description.id}`;
  const row = element('div', '', 'sheet-description-row');
  row.append(description, ...(step.accessory ? [step.accessory] : []));
  const note = element('p', '', 'sheet-note');
  note.dir = 'auto';
  // Each sentence of a closing statement takes its own line; the spoken text stays one statement.
  const sentences = typeof step.note === 'string' ? [step.note] : step.note;
  note.append(...sentences.flatMap((sentence, index) => [...(index ? [' '] : []), element('span', sentence, 'sheet-note-line')]));
  const noteRow = element('div', '', 'sheet-note-row');
  noteRow.append(note, ...(step.noteAccessory ? [step.noteAccessory] : []));
  heading.textContent = step.title;
  let title: HTMLElement = heading;
  if (step.lead) {
    title = element('div', '', 'sheet-title-row');
    title.append(step.lead, heading);
  }
  header.replaceChildren(title, ...(step.figure ? [step.figure] : []), row, noteRow, ...(spokenDescription ? [spokenDescription] : []));
  shell.setAttribute('aria-describedby', spokenDescription?.id ?? description.id);
  body.replaceChildren(...step.body);
  body.scrollTop = 0;
  const edges = scrollEdges(body);
  footer.replaceChildren(...step.footer);
  return () => {
    edges();
    heading.textContent = before.title;
    header.replaceChildren(...before.header);
    if (before.described) shell.setAttribute('aria-describedby', before.described);
    else shell.removeAttribute('aria-describedby');
    body.replaceChildren(...before.body);
    footer.replaceChildren(...before.footer);
  };
}

// macOS 27's soft scroll edge: where a scrolling body has more above or below, its content fades out under the header
// or the footer, so a long list reads as longer than the sheet. Returns the way to stop watching.
function scrollEdges(scroller: HTMLElement) {
  const update = () => {
    const more = scroller.scrollHeight - scroller.clientHeight;
    scroller.toggleAttribute('data-more-above', scroller.scrollTop > 1);
    scroller.toggleAttribute('data-more-below', more - scroller.scrollTop > 1);
  };
  const resize = new ResizeObserver(update);
  resize.observe(scroller);
  for (const child of scroller.children) resize.observe(child);
  scroller.addEventListener('scroll', update, { passive: true });
  update();
  return () => {
    resize.disconnect();
    scroller.removeEventListener('scroll', update);
    scroller.removeAttribute('data-more-above');
    scroller.removeAttribute('data-more-below');
  };
}

const tabbable = 'button, [href], input, select, textarea, summary, [tabindex]';

// The controls Tab visits inside a sheet, in order; a radio group is one stop, at its checked choice.
function tabStops(shell: HTMLDialogElement) {
  return [...shell.querySelectorAll<HTMLElement>(tabbable)].filter(node => node.tabIndex >= 0 &&
    !node.matches(':disabled') && node.checkVisibility() && !node.closest('[inert], [popover]:not(:popover-open)') &&
    !(node instanceof HTMLInputElement && node.type === 'radio' && !node.checked &&
      shell.querySelector(`input[type=radio][name="${CSS.escape(node.name)}"]:checked`)));
}

// Return presses the default button unless the focused control uses Return itself: a button, link, menu, pop-up or
// multi-line field. Command-Return presses it from anywhere, a multi-line field included (Mail, Notes).
function returnConfirms(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || event.defaultPrevented) return false;
  if (event.metaKey || event.ctrlKey) return true;
  const target = event.target instanceof Element ? event.target : undefined;
  if (!target || target.closest('button, a, select, textarea, summary, [contenteditable], [role^=menu], [role=combobox]')) return false;
  return !(target instanceof HTMLInputElement) || !['file', 'button', 'submit', 'reset', 'color', 'range'].includes(target.type);
}

// The window behind a sheet is inert (showModal), Tab stays inside it, Return confirms, Escape cancels through the
// same guarded request as Cancel, and focus goes back to what opened the sheet, or to the pane title if that is gone.
function present(stage: HTMLElement, shell: HTMLDialogElement, defaultButton: () => HTMLButtonElement | null | undefined) {
  const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : undefined;
  shell.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.defaultPrevented) {
      const stops = tabStops(shell);
      const edge = event.shiftKey ? stops[0] : stops.at(-1);
      if (stops.length && (document.activeElement === edge || !shell.contains(document.activeElement))) {
        event.preventDefault();
        (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
      }
      return;
    }
    if (!returnConfirms(event)) return;
    const target = defaultButton();
    if (!target || target.disabled || target.hasAttribute('aria-disabled') || !target.checkVisibility()) return;
    if (pressButton(target, event)) event.preventDefault();
  });
  shell.addEventListener('close', () => {
    queueMicrotask(() => {
      const focus = document.activeElement;
      if (focus && focus !== document.body && !shell.contains(focus)) return;
      const fallback = stage.isConnected ? stage.querySelector<HTMLElement>('.pane-title, h1[tabindex]') : null;
      (opener?.isConnected ? opener : fallback)?.focus({ preventScroll: true });
    });
  }, { once: true });
  stage.append(shell);
  shell.showModal();
  return shell;
}

// The default button: the footer's one primary, or a lone dismissal. A destructive action is never the default.
function footerDefault(footer: HTMLElement) {
  const safe = (node: Element) => !node.matches('.destructive');
  const primary = [...footer.querySelectorAll<HTMLButtonElement>('button.primary')].filter(safe).at(-1);
  const only = [...footer.querySelectorAll<HTMLButtonElement>('button')];
  return primary ?? (only.length === 1 && safe(only[0]!) ? only[0] : null);
}

// One window sheet (blueprint 15): title and description in a fixed header, one scrolling body, and a fixed footer
// trailing Cancel then the default primary.
export function showDialog(stage: HTMLElement, title: string, build: (shell: HTMLDialogElement) => DialogContent, closeLabel: string) {
  const { shell, heading } = labelledDialog(title, 'sheet');
  const card = element('div', '', 'card');
  const header = element('header', '', 'sheet-header');
  const close = button(closeLabel, () => requestDialogClose(shell));
  close.classList.add('plain');
  const built = build(shell);
  const content: SheetContent = Array.isArray(built) ? { body: built } : built;
  if (content.initialFocus === 'title') {
    heading.tabIndex = -1;
    heading.autofocus = true;
    heading.classList.add('dialog-initial-title');
  }
  header.append(heading);
  if (content.subtitle) {
    const subtitle = element('p', content.subtitle, 'secondary');
    subtitle.id = `description-${heading.id}`;
    shell.setAttribute('aria-describedby', subtitle.id);
    header.append(subtitle);
  }
  const body = element('div', '', 'sheet-body');
  body.append(...content.body);
  const footer = content.footer ?? element('div');
  footer.classList.add('sheet-actions');
  if (!content.footer) footer.append(content.cancel ?? close, ...(content.alternatives ?? []), ...(content.primary ? [content.primary] : []));
  card.append(header, body, footer);
  shell.append(card);
  shell.addEventListener('close', () => shell.remove(), { once: true });
  return present(stage, shell, () => footerDefault(footer));
}

type AlertContent = { message?: string; object?: string; body?: HTMLElement[]; cancel: HTMLButtonElement;
  actions: HTMLButtonElement[]; wide?: boolean };

// The one alert (NSAlert, macOS 27): the app's mark centred over a bold sentence-style title, the exact object and the
// consequence, an optional accessory (typed confirmation, proof) at full width, then Cancel leading and the action
// trailing on one row at equal widths (three, or a label that would not fit, stack with the default on top). Cancel is
// the quiet bezel (the default only where the safe answer is the action, as Keep Locked) and holds focus, so Return and
// Escape are both safe; a destructive action is never the default and keeps the same bezel in destructive ink. `wide`
// only makes room for the accessory.
export function showAlert(stage: HTMLElement, title: string, build: (shell: HTMLDialogElement) => AlertContent) {
  const { shell, heading } = labelledDialog(title, 'alert-panel');
  shell.setAttribute('role', 'alertdialog');
  const card = element('div', '', 'card');
  const header = element('header', '', 'sheet-header');
  const content = build(shell);
  if (content.wide) shell.classList.add('alert-wide');
  const mark = markGlyph();
  mark.classList.add('owner-icon', 'alert-glyph');
  header.append(mark, heading);
  const lines = [content.object, content.message].filter((line): line is string => Boolean(line));
  if (lines.length) {
    const description = element('div', '', 'alert-text');
    description.id = `description-${heading.id}`;
    for (const line of lines) {
      const text = element('p', line, line === content.object ? 'alert-object' : 'secondary');
      text.dir = 'auto';
      description.append(text);
    }
    shell.setAttribute('aria-describedby', description.id);
    header.append(description);
  }
  const body = element('div', '', 'sheet-body');
  body.append(...content.body ?? []);
  const footer = element('div', '', 'sheet-actions');
  for (const action of content.actions) if (action.classList.contains('destructive')) action.classList.remove('primary', 'plain');
  footer.append(content.cancel, ...content.actions);
  if (content.actions.length > 1) footer.classList.add('alert-stacked');
  content.cancel.autofocus = true;
  card.append(header, body, footer);
  shell.append(card);
  shell.addEventListener('close', () => shell.remove(), { once: true });
  const shown = present(stage, shell, () => footerDefault(footer));
  // NSAlert stacks two buttons when a label would not fit beside the other (a long German label, larger text), and
  // widens when a label still doesn't fit on its own line ("bleib löschen und neu beginnen").
  const overflowing = () => [...footer.children].some(control => control instanceof HTMLElement && labelOverflows(control));
  if (overflowing()) footer.classList.add('alert-stacked');
  if (overflowing()) shell.classList.add('alert-wide');
  return shown;
}

// A button's label wider than the room inside it. A button's scrollWidth doesn't grow with its overflowing label, so
// the label's own box is measured.
function labelOverflows(control: HTMLElement) {
  const label = document.createRange();
  label.selectNodeContents(control);
  const style = getComputedStyle(control);
  return label.getBoundingClientRect().width > control.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 0.5;
}

export function confirmEditedMemory(stage: HTMLElement, labels: {
  title: string; detail: string; keep: string; discard: string; save: string;
}, save: (output: HTMLElement) => Promise<boolean>) {
  return new Promise<boolean>(resolve => {
    let leave = false;
    const shell = showAlert(stage, labels.title, dialog => {
      const output = element('p', '', 'notice');
      output.setAttribute('role', 'alert');
      const discard = button(labels.discard, () => { leave = true; dialog.close(); });
      discard.classList.add('destructive');
      const keep = button(labels.keep, () => requestDialogClose(dialog));
      const commit = button(labels.save, async () => {
        if (!await save(output)) return;
        leave = true;
        dialog.close();
      }, true);
      return { message: labels.detail, body: [output], cancel: keep, actions: [discard, commit] };
    });
    shell.addEventListener('close', () => resolve(leave), { once: true });
  });
}

export function confirmDiscard(shell: HTMLDialogElement, labels: {
  title: string; detail: string; keep: string; discard: string;
}, discard: () => void) {
  return showAlert(shell, labels.title, dialog => {
    const keep = button(labels.keep, () => requestDialogClose(dialog));
    const remove = button(labels.discard, () => { dialog.close(); discard(); });
    remove.classList.add('destructive');
    return { message: labels.detail, cancel: keep, actions: [remove] };
  });
}

// Tell bleib keeps its chat design (a header with Done, the conversation and the composer) and the behaviour of every
// sheet. Its one dismissal is Done, trailing; Escape and a click outside also close it. Return belongs to the
// composer, which sends.
export function showChatSheet(stage: HTMLElement, title: string, doneLabel: string,
  contents: HTMLElement[], dismissed: () => void | Promise<void>) {
  const { shell, heading } = labelledDialog(title, 'chat-sheet');
  const close = () => requestDialogClose(shell);
  const done = button(doneLabel, close);
  done.classList.add('plain');
  const header = element('header', '', 'chat-sheet-header');
  header.append(heading, done);
  shell.append(header, ...contents);
  if ('closedBy' in HTMLDialogElement.prototype) shell.setAttribute('closedby', 'any');
  else {
    let outside = false;
    const onBackdrop = (event: MouseEvent) => {
      if (event.target !== shell) return false;
      const box = shell.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    shell.addEventListener('pointerdown', event => { outside = onBackdrop(event); });
    shell.addEventListener('click', event => { if (outside && onBackdrop(event)) close(); outside = false; });
  }
  shell.addEventListener('close', () => {
    void dismissed();
    void Promise.allSettled(shell.getAnimations().map(animation => animation.finished)).then(() => shell.remove());
  }, { once: true });
  return present(stage, shell, () => null);
}
