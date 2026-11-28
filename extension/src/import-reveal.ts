import type { ImportGroup } from '../../wallet/src/provider-reply';
import type { MemoryCategory } from '../../wallet/src/memory-assistance';
import { kindPill, type OwnerView } from './owner-controls';
import { importGroupLabel, importGroupOrder, revealCount, revealLine, revealTitle } from './import-reveal-copy';
import { announcer } from './ui/announcer';
import { restageSheet } from './ui/dialog';
import { actions, element, pressButton, quietButton } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { listRows, rowContent, rowList } from './ui/layout';

export type RevealItem = { content: string; group: ImportGroup; category: MemoryCategory; sensitive: boolean };
type Reveal = {
  name: string;
  items: RevealItem[];
  // Leading Not Now, then the one primary: Switch Off {AI}'s Memory.
  footer: [HTMLButtonElement, HTMLElement];
  // Anything still to decide about this import, such as private memories from a data export, follows the list.
  after?: HTMLElement[];
  // The import's undo stays one quiet click away beside the count; `back` returns the sheet to the step before.
  undo?: (report: HTMLElement, back: () => void) => Promise<void>;
};

// The peak of an import (founder, 28 Nov): the sheet itself becomes the reveal. Its title says what the AI kept about
// you, the description counts it, the body lists it under the review's own headings, the closing line stays above the
// footer, and the footer offers switching that AI's Memory off, focused, with Not Now leading. Nothing moves on alone.
export function showReveal(view: OwnerView, shell: HTMLDialogElement, reveal: Reveal) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const preferences = reveal.items.filter(item => item.group === 'preferences').length;
  const title = revealTitle(view.language, reveal.name);
  const count = revealCount(view.language, reveal.items.length - preferences, preferences);
  const output = alert();
  const spoken = announcer();
  // Escape answers the sheet as Not Now does (HIG: Escape is the dismissal), so it never strands the person mid-tour.
  // Where the browser lets the sheet close anyway (no recent user activation), Not Now still runs.
  const dismiss = (event: Event) => {
    if (!event.defaultPrevented && pressButton(reveal.footer[0], event)) event.preventDefault();
  };
  let restore = () => {};
  const back = () => { shell.classList.remove('import-reveal'); shell.removeEventListener('cancel', dismiss); restore(); };
  const undo = reveal.undo && quietButton(t('Undo Import', 'Import rückgängig machen'), () => reveal.undo!(output, back));
  restore = restageSheet(shell, { title, description: count, accessory: undo, note: revealLine(view.language, reveal.name),
    body: [output, ...revealGroups(view, reveal.items), ...reveal.after ?? [], spoken.node], footer: reveal.footer });
  shell.classList.add('import-reveal');
  shell.addEventListener('cancel', dismiss);
  // Focus goes to the primary, so the sheet's own title is spoken from the polite status instead.
  spoken.say(`${title} ${count}`);
  reveal.footer[1].focus();
  // Where the footer's actions report a problem while the reveal shows.
  return output;
}

// What came in, read-only, grouped and ordered as the review showed it: the exact statement, then its category and
// Private pills trailing.
function revealGroups(view: OwnerView, items: RevealItem[]) {
  return importGroupOrder.flatMap(group => {
    const kept = items.filter(item => item.group === group);
    if (!kept.length) return [];
    const rows = listRows();
    rows.classList.add('text-rows');
    for (const item of kept) {
      const text = element('span', item.content, 'cell-copy');
      text.dir = 'auto';
      const pills = actions(kindPill(view, item.category),
        ...(item.sensitive && item.category !== 'private' ? [symbolPill(view.language === 'de' ? 'Privat' : 'Private')] : []));
      const row = element('li');
      row.append(rowContent(element('div', '', 'import-review-row import-reveal-row'), null, text, pills));
      rows.append(row);
    }
    return [rowList(importGroupLabel(view.language, group), rows)];
  });
}
