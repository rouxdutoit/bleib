import type { ImportGroup } from '../../wallet/src/provider-reply';
import type { MemoryCategory } from '../../wallet/src/memory-assistance';
import { kindPill, type OwnerView } from './owner-controls';
import { alreadyPill, leftPill, importGroupLabel, importGroupOrder, revealCount, revealLine, revealSentences, revealTitle, unreadHeading, unreadToggle } from './import-reveal-copy';
import { announcer } from './ui/announcer';
import { restageSheet } from './ui/dialog';
import { actions, element, pressButton, quietButton } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { listRows, providerIcon, rowContent, rowList } from './ui/layout';
import type { Site } from './providers';

// `already` marks what the AI kept that bleib already had, `left` what the person left unticked: listed and counted with
// the rest, quietly, so the reveal describes everything the AI kept (loop 3 P1-2).
export type RevealItem = { content: string; group: ImportGroup; category: MemoryCategory; sensitive: boolean; already?: boolean; left?: boolean };
type Reveal = {
  name: string;
  // The AI's own mark leads the sheet (loop 3 P2-7).
  site?: Site;
  items: RevealItem[];
  // Lines of the answer bleib couldn't read and the person didn't add; `complete` is false when anything the AI kept
  // isn't in bleib (an unread line, a row left unticked), so the closing line never says "all" (promise audit 3 N21).
  unread?: string[];
  complete?: boolean;
  // Leading Not Now, then the one primary: Switch Off {AI}'s Memory.
  footer: [HTMLButtonElement, HTMLElement];
  // Anything still to decide about this import, such as private memories from a data export, follows the list.
  after?: HTMLElement[];
  // The import's undo stays one quiet click away beside the count; `back` returns the sheet to the step before.
  undo?: (report: HTMLElement, back: () => void) => Promise<void>;
};

// The peak of an import (founder, 28 Nov): the sheet itself becomes the reveal, drawn as Apple draws a summary moment
// (Safari's Privacy Report, Health's highlights): the AI's mark leads the title on its line, one hero figure says how much
// it kept, the count spells it out, and the founder's line is the headline statement, one sentence per line. The list is
// the last thing before the footer, which offers switching that AI's Memory off, focused, with Not Now leading. Nothing
// moves on alone.
export function showReveal(view: OwnerView, shell: HTMLDialogElement, reveal: Reveal) {
  const t = (en: string, de: string) => view.language === 'de' ? de : en;
  const preferences = reveal.items.filter(item => item.group === 'preferences').length;
  const already = reveal.items.filter(item => item.already).length;
  const title = revealTitle(view.language, reveal.name);
  const count = revealCount(view.language, reveal.items.length - preferences, preferences, already);
  const unread = reveal.unread ?? [];
  const line = revealLine(view.language, reveal.name, reveal.complete !== false && !unread.length);
  const output = alert();
  const spoken = announcer();
  // Escape answers the sheet as Not Now does (HIG: Escape is the dismissal), so it never strands the person mid-tour.
  // Where the browser lets the sheet close anyway (no recent user activation), Not Now still runs.
  const dismiss = (event: Event) => {
    if (!event.defaultPrevented && pressButton(reveal.footer[0], event)) event.preventDefault();
  };
  let restore = () => {};
  const back = () => { shell.classList.remove('import-reveal'); shell.removeEventListener('cancel', dismiss); restore(); };
  const undo = reveal.undo && quietButton(t('Undo Import', 'Import widerrufen'), () => reveal.undo!(output, back));
  const unreadSection = unread.length ? unreadRows(view, unread) : undefined;
  const toggle = unreadSection && quietButton(unreadToggle(view.language, unread.length, false), () => {
    unreadSection.hidden = !unreadSection.hidden;
    toggle!.textContent = unreadToggle(view.language, unread.length, !unreadSection.hidden);
    toggle!.setAttribute('aria-expanded', String(!unreadSection.hidden));
    if (!unreadSection.hidden) unreadSection.scrollIntoView({ block: 'nearest' });
  });
  if (toggle && unreadSection) {
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', unreadSection.id);
  }
  const lead = reveal.site ? providerIcon(reveal.site) : undefined;
  lead?.classList.add('reveal-glyph');
  // The one hero: how much the AI kept, as a figure, with the count spelled out under it. The figure repeats the count,
  // so assistive tech reads the words only.
  const figure = element('p', new Intl.NumberFormat(view.language).format(reveal.items.length), 'reveal-figure');
  figure.setAttribute('aria-hidden', 'true');
  restore = restageSheet(shell, { title, description: count, accessory: undo, note: revealSentences(line), noteAccessory: toggle, lead, figure,
    body: [output, ...revealGroups(view, reveal.items), ...(unreadSection ? [unreadSection] : []), ...reveal.after ?? [], spoken.node],
    footer: reveal.footer });
  shell.classList.add('import-reveal');
  shell.addEventListener('cancel', dismiss);
  // Focus goes to the primary, so the sheet's own title is spoken from the polite status instead.
  spoken.say(`${title} ${count} ${line}`);
  reveal.footer[1].focus();
  // Where the footer's actions report a problem while the reveal shows.
  return output;
}

// What came in, read-only, grouped and ordered as the review showed it: the exact statement, then its category and
// Private pills trailing. What bleib already had follows in each group, in secondary text with one quiet pill.
function revealGroups(view: OwnerView, items: RevealItem[]) {
  return importGroupOrder.flatMap(group => {
    const kept = items.filter(item => item.group === group);
    if (!kept.length) return [];
    const rows = listRows();
    rows.classList.add('text-rows');
    const quiet = (entry: RevealItem) => entry.already || entry.left;
    for (const item of [...kept.filter(entry => !quiet(entry)), ...kept.filter(quiet)]) {
      const text = element('span', item.content, 'cell-copy');
      text.dir = 'auto';
      const pills = item.already ? actions(symbolPill(alreadyPill(view.language))) : item.left ? actions(symbolPill(leftPill(view.language)))
        : actions(kindPill(view, item.category), ...(item.sensitive && item.category !== 'private' ? [symbolPill(view.language === 'de' ? 'Privat' : 'Private')] : []));
      const row = element('li');
      row.append(rowContent(element('div', '', `import-review-row import-reveal-row${item.already ? ' already' : item.left ? ' left' : ''}`), null, text, pills));
      rows.append(row);
    }
    return [rowList(importGroupLabel(view.language, group), rows)];
  });
}

// The lines bleib couldn't read, read-only and hidden until asked for, so nothing the AI kept is out of sight.
function unreadRows(view: OwnerView, lines: string[]) {
  const rows = listRows();
  rows.classList.add('text-rows');
  for (const line of lines) {
    const text = element('span', line, 'cell-copy');
    text.dir = 'auto';
    const row = element('li');
    row.append(rowContent(element('div', '', 'import-review-row import-reveal-row unread'), null, text));
    rows.append(row);
  }
  const section = rowList(unreadHeading(view.language), rows);
  section.id = `reveal-unread-${crypto.randomUUID()}`;
  section.hidden = true;
  return section;
}
