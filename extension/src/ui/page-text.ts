import { onPage } from './click-guard';
import { element } from './elements';

// On an AI's page a label is drawn as generated content, which window.find and text fragments never match, so page
// script cannot test which details an ask shows (loop 4 security P2-2). Screen readers still read it. The hidden copy
// keeps the label's textContent for bleib's own code; the closed shadow root keeps it from the page.
export function pageLabel(text: string, className = '') {
  const label = element('span', '', className);
  if (!onPage) {
    label.textContent = text;
    return label;
  }
  label.classList.add('page-label');
  label.dataset.label = text;
  const copy = element('span', text);
  copy.hidden = true;
  label.append(copy);
  return label;
}
