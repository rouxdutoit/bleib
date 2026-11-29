import { element, iconButton } from './elements';
import { materialSymbol, minusGlyph } from './icons';
import { rowContent, textPair } from './layout';

// Passwords' Never Saved list: one row per item, and a trailing − that takes it off the list again.
export function removableRow(icon: HTMLElement | SVGSVGElement | null, title: string, subtitle: string, removeLabel: string,
  remove: () => void | Promise<void>) {
  const control = iconButton(removeLabel, minusGlyph(), remove);
  control.classList.add('row-remove');
  control.title = removeLabel;
  const item = element('li');
  item.append(rowContent(element('div'), icon, textPair(title, subtitle), control));
  return item;
}

// Security Recommendations and System Settings' checks: a green tick or an orange warning, the check, and on a row
// that needs it the button that fixes it. The symbol is named, so the state never rests on colour alone.
// A suggestion is calm: the information glyph in secondary ink, never the warning a problem gets (design loop 4 P2-9).
export function checkRow(ok: boolean | 'suggest', stateLabel: string, title: string, subtitle?: string, fix?: HTMLElement) {
  const state = ok === 'suggest' ? 'suggest' : ok ? 'ok' : 'warn';
  const symbol = materialSymbol(state === 'suggest' ? 'info' : state === 'ok' ? 'check_circle' : 'warning');
  symbol.classList.add('owner-icon', 'check-state');
  symbol.dataset.state = state;
  symbol.removeAttribute('aria-hidden');
  symbol.setAttribute('role', 'img');
  symbol.setAttribute('aria-label', stateLabel);
  const item = element('li');
  item.dataset.check = state;
  item.append(rowContent(element('div'), symbol, textPair(title, subtitle), fix));
  return item;
}
