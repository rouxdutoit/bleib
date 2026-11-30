import { actions, element } from './elements';
import { mark } from './icons';

// One Setup Assistant page: the mark and title, a body that scrolls on short screens,
// and the footer with the trailing primary in the same place on every step (blueprint 07). A `fit` page with one line to
// say is sized to it, as a short sheet is, rather than leaving the fixed panel mostly empty.
export function setupStep(panel: HTMLElement, title: string, body: HTMLElement[], footer: HTMLElement, form?: HTMLFormElement, fit = false) {
  panel.classList.toggle('setup-fit', fit);
  const content = element('div', '', 'setup-body');
  content.append(...body);
  const header = setupHeading(title);
  panel.setAttribute('aria-labelledby', header.querySelector('h1')!.id);
  if (form) form.replaceChildren(content, footer);
  panel.replaceChildren(header, form ?? content, ...(form ? [] : [footer]));
}

let headingCount = 0;
function setupHeading(title: string) {
  const header = element('div', '', 'setup-title');
  const heading = element('h1', title);
  heading.id = `setup-title-${++headingCount}`;
  heading.tabIndex = -1;
  header.append(mark(), heading);
  return header;
}

export function setupPanel() {
  return element('section', '', 'card setup-flow');
}

// The leading control is always the one bordered secondary (Other Options, Back, Skip alike, loop 1 P2-10).
export function setupActions(primary: HTMLElement, secondary?: HTMLElement) {
  secondary?.classList.remove('plain');
  const row = actions(...(secondary ? [secondary, primary] : [primary]));
  row.classList.add('setup-actions');
  return row;
}
