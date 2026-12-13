import type { ImportGroup } from '../../wallet/src/provider-reply';
import type { MemoryCategory } from '../../wallet/src/memory-assistance';
import { kindPill, type OwnerView } from './owner-controls';
import { alreadyPill, askedNote, heldBackLine, leftPill, importGroupLabel, importGroupOrder, revealCaption, revealCount, revealLine, revealSentences, revealTitle, unreadHeading, unreadToggle } from './import-reveal-copy';
import { announcer } from './ui/announcer';
import { focusQuietly } from './ui/focus';
import { restageSheet } from './ui/dialog';
import { actions, element, pressButton, quietButton } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { groupFooter, listRows, providerIcon, rowContent, rowList } from './ui/layout';
import type { Site } from './providers';

// `already` marks what the AI kept that bleib already had, `left` what the person left unticked: listed and counted with
// the rest, quietly, so the reveal describes everything the AI kept.
export type RevealGroup = ImportGroup | 'asked';
export type RevealItem = { content: string; group: RevealGroup; category: MemoryCategory; sensitive: boolean; already?: boolean; left?: boolean;
  // Where the reveal is also the review: the row's own tick or choice in place of its plain text, a
  // secondary line under it (why it waits, what it differs from), and whether it counts in the hero right now (a line bleib
  // left out for safety counts only once the person ticks it, P2-5).
  control?: HTMLElement; extra?: HTMLElement; counted?: () => boolean; asked?: boolean };
// What the import's live state lets the caller change: the count follows the ticks.
export type RevealLive = { refresh(): void; undo?: HTMLButtonElement };
type Reveal = {
  name: string;
  // The AI's own mark leads the sheet.
  site?: Site;
  items: RevealItem[];
  // Lines of the answer bleib couldn't read and the person didn't add; `complete` is false when anything the AI kept
  // isn't in bleib (an unread line, a row left unticked), so the closing line never says "all".
  unread?: string[];
  complete?: boolean;
  // Previewed rows are saved only by an explicit footer action.
  staged?: boolean;
  combined?: boolean;
  // Lines bleib itself left out for safety (a secret, an instruction to an AI), still unticked, and the first one's tick.
  held?: () => { secrets: number; instructions: number; first?: HTMLElement };
  // An editable list of the unread lines (the review's own), shown in place of the read-only one.
  unreadSection?: HTMLElement;
  // Lines the person fixed in that list, counted with the rest.
  fixed?: () => RevealItem[];
  bind?: (live: RevealLive) => void;
  // Leading Not Now, then the one primary: Switch Off {AI}'s Memory.
  footer: [HTMLButtonElement, HTMLElement];
  // Anything still to decide about this import, such as private memories from a data export, follows the list.
  after?: HTMLElement[];
  // The import's undo stays one quiet click away beside the count; `back` returns the sheet to the step before.
  undo?: (report: HTMLElement, back: () => void) => Promise<void>;
};

// The peak of an import (founder, 28 Nov): the sheet itself becomes the reveal, drawn as Apple draws a summary moment
// (Safari's Privacy Report, Health's highlights): the AI's mark leads the title and the figure says how much it kept,
// and the founder's line is the headline statement, one sentence per line. The list is
// the last thing before the footer, which offers switching that AI's Memory off, focused, with Not Now leading. Nothing
// moves on alone.
export function showReveal(view: OwnerView, shell: HTMLDialogElement, reveal: Reveal) {
  const counted = () => [...reveal.items.filter(item => item.counted?.() ?? true), ...reveal.fixed?.() ?? []];
  // A row bleib left out for safety is listed but not counted until it is ticked; the geometry gate reads the mark.
  const markCounted = () => {
    for (const item of reveal.items) if (item.counted) item.control?.closest('.import-reveal-row')?.toggleAttribute('data-uncounted', !item.counted());
  };
  const counts = (): [number, number, number] => {
    const items = counted();
    const preferences = items.filter(item => item.group === 'preferences').length;
    return [items.length - preferences, preferences, items.filter(item => item.already).length];
  };
  const countText = () => revealCount(view.language, ...counts()) || t(view, '0 memories', '0 Erinnerungen');
  const captionText = () => revealCaption(view.language, ...counts());
  const title = reveal.combined ? t(view, 'Memories from ' + reveal.name, 'Erinnerungen von ' + reveal.name) : revealTitle(view.language, reveal.name);
  const count = countText();
  const unread = reveal.unread ?? [];
  const line = reveal.staged ? t(view, 'Either button saves your selection.', 'Beide Schaltflächen speichern deine Auswahl.')
    : reveal.held ? t(view, 'Saved memories are in your bleib.', 'Deine gespeicherten Erinnerungen sind in deinem bleib.')
    : revealLine(view.language, reveal.complete !== false && !unread.length, !counted().length);
  const output = alert();
  const spoken = announcer();
  // For a completed import, Escape leaves provider Memory as it is. A staged review simply closes.
  const dismiss = (event: Event) => {
    if (!event.defaultPrevented && pressButton(reveal.footer[0], event)) event.preventDefault();
  };
  let restore = () => {};
  const back = () => { shell.classList.remove('import-reveal'); shell.removeEventListener('cancel', dismiss); restore(); };
  const undo = reveal.undo && quietButton(t(view, 'Undo Import', 'Import widerrufen'), () => reveal.undo!(output, back));
  const unreadSection = reveal.unreadSection ?? (unread.length ? unreadRows(view, unread) : undefined);
  const toggle = unreadSection && unread.length ? quietButton(unreadToggle(view.language, unread.length, false), () => {
    unreadSection.hidden = !unreadSection.hidden;
    toggle!.textContent = unreadToggle(view.language, unread.length, !unreadSection.hidden);
    toggle!.setAttribute('aria-expanded', String(!unreadSection.hidden));
    if (!unreadSection.hidden) unreadSection.scrollIntoView({ block: 'nearest' });
  }) : undefined;
  if (toggle && unreadSection) {
    unreadSection.id ||= `reveal-unread-${crypto.randomUUID()}`;
    unreadSection.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', unreadSection.id);
  }
  // "1 secret left out · Show": quiet, under the founder's line, gone once nothing bleib held back is still left out.
  const heldText = element('span', '', 'secondary');
  const showHeld = quietButton(t(view, 'Show', 'Anzeigen'), () => {
    const first = reveal.held?.().first;
    first?.scrollIntoView({ block: 'center' });
    first?.focus();
  });
  const held = reveal.held ? element('span', '', 'reveal-held-back') : undefined;
  held?.append(heldText, showHeld);
  const paintHeld = () => {
    if (!held || !reveal.held) return;
    const { secrets, instructions } = reveal.held();
    heldText.textContent = heldBackLine(view.language, secrets, instructions);
    held.hidden = !heldText.textContent;
  };
  paintHeld();
  const accessories = [toggle, held].filter((node): node is HTMLElement => Boolean(node));
  const noteAccessory = accessories.length > 1 ? element('span', '', 'reveal-note-accessories') : accessories[0];
  if (accessories.length > 1) noteAccessory!.append(...accessories);
  const lead = reveal.site ? providerIcon(reveal.site) : undefined;
  lead?.classList.add('reveal-glyph');
  // The accessible description spells out the breakdown, so the visual total is not read twice.
  const figure = element('p', new Intl.NumberFormat(view.language).format(counted().length), 'reveal-figure');
  figure.setAttribute('aria-hidden', 'true');
  restore = restageSheet(shell, { title, description: captionText(), descriptionLabel: count, accessory: undo, note: revealSentences(line), noteAccessory, lead, figure,
    body: [output, ...revealGroups(view, reveal.items, reveal.name), ...(unreadSection ? [unreadSection] : []), ...reveal.after ?? [], spoken.node],
    footer: reveal.footer });
  shell.classList.add('import-reveal');
  if (!reveal.staged) shell.addEventListener('cancel', dismiss);
  markCounted();
  // Focus goes to the primary, so the sheet's own title is spoken from the polite status instead. bleib moved it, so it
  // shows no ring until the keyboard is used (founder item 6), even when the reveal follows an Escape on the last one.
  spoken.say([title, count, line, heldText.textContent].filter(Boolean).join(' '));
  focusQuietly(reveal.footer[1]);
  reveal.bind?.({ undo, refresh() {
    markCounted();
    paintHeld();
    figure.textContent = new Intl.NumberFormat(view.language).format(counted().length);
    const description = shell.querySelector('.sheet-description-row > p');
    if (description) description.textContent = captionText();
    const spokenDescription = shell.querySelector('.sheet-accessible-description');
    if (spokenDescription) spokenDescription.textContent = countText();
  } });
  // Where the footer's actions report a problem while the reveal shows.
  return output;
}

const t = (view: OwnerView, en: string, de: string) => view.language === 'de' ? de : en;

const foldAfter = 12;
const foldShow = 8;

// What came in, read-only, grouped and ordered as the review showed it: the exact statement, then its category and
// Private pills trailing. What bleib already had follows in each group, in secondary text with one quiet pill.
function revealGroups(view: OwnerView, items: RevealItem[], name: string) {
  return importGroupOrder.flatMap(group => {
    const kept = items.filter(item => item.group === group);
    if (!kept.length) return [];
    const rows = listRows();
    rows.classList.add('text-rows');
    const quiet = (entry: RevealItem) => entry.already || entry.left;
    // A long answer (ChatGPT keeps 300 and more, spike 29 Nov 2026) reads by category, and a long group shows its first
    // rows with Show All; a row that waits for the person (a reason, a choice) always shows (founder).
    const byCategory = (list: RevealItem[]) => kept.length > foldAfter ? [...list].sort((a, b) => a.category.localeCompare(b.category)) : list;
    const ordered = [...byCategory(kept.filter(entry => !quiet(entry))), ...kept.filter(quiet)];
    let shown = 0;
    const folded: HTMLElement[] = [];
    for (const item of ordered) {
      const text = item.control ?? element('span', item.content, 'cell-copy');
      text.dir = 'auto';
      // A past question carries no category chip: it isn't a memory of that kind.
      const pills = item.already ? actions(symbolPill(alreadyPill(view.language))) : item.left ? actions(symbolPill(leftPill(view.language)))
        : item.asked ? undefined : actions(kindPill(view, item.category), ...(item.sensitive && item.category !== 'private' ? [symbolPill(view.language === 'de' ? 'Privat' : 'Private')] : []));
      const row = element('li');
      row.append(rowContent(element('div', '', `import-review-row import-reveal-row${item.already ? ' already' : item.left ? ' left' : ''}`), null, text, pills));
      if (item.extra) row.append(item.extra);
      // A past question waits unticked but folds with the rest: its group says why, once.
      const waits = Boolean(item.extra || item.counted && !item.asked);
      if (kept.length > foldAfter && !waits && shown >= foldShow) { row.hidden = true; folded.push(row); } else if (!waits) shown++;
      rows.append(row);
    }
    if (folded.length) {
      const all = quietButton(view.language === 'de' ? `Alle ${kept.length} anzeigen` : `Show All ${kept.length}`, () => {
        for (const row of folded) row.hidden = false;
        more.remove();
      });
      all.classList.add('reveal-show-all');
      const more = element('li', '', 'reveal-more');
      more.append(all);
      rows.append(more);
    }
    const list = rowList(importGroupLabel(view.language, group, name), rows);
    if (group === 'asked') list.append(groupFooter(askedNote(view.language)));
    return [list];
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
