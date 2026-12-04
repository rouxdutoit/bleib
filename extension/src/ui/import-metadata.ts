import { importDateRange, type ImportMetadata } from '../../../wallet/src/import-metadata';
import { appendCardPill, cardPills, pillRemove } from './bleib-card';
import { element, quietButton } from './elements';
import { symbolPill } from './forms';

type Language = 'en' | 'de';

export function shortImportDate(since: string, language: Language) {
  const range = importDateRange(since);
  if (!range) return since;
  return new Intl.DateTimeFormat(language, { year: 'numeric', timeZone: 'UTC',
    ...(since.length >= 7 && { month: 'short' }), ...(since.length === 10 && { day: 'numeric' }) }).format(range[0]);
}

export function importReviewNotes(metadata: ImportMetadata | undefined, newer: boolean | undefined, language: Language) {
  const de = language === 'de';
  const notes: HTMLElement[] = [];
  if (metadata?.source === 'inferred') notes.push(element('p', de ? 'Vermutung der KI' : 'AI’s guess', 'secondary'));
  if (metadata?.since) {
    const time = element('time', shortImportDate(metadata.since, language));
    time.dateTime = metadata.since;
    const date = element('p', '', 'secondary');
    date.append(de ? 'Seit ' : 'Since ', time);
    notes.push(date);
  }
  if (newer) notes.push(element('p', de ? 'Neuer als dein gespeicherter Stand' : 'Newer than what you saved', 'secondary'));
  return notes;
}

// The collapsed line names the cues. The disclosure holds the existing removable pills and one undo action.
export function importHintDisclosure(hints: readonly string[], language: Language, changed: (hints: string[]) => void) {
  const de = language === 'de';
  const removed: string[] = [];
  const root = element('details', '', 'import-hints');
  const summary = element('summary', '', 'secondary');
  const line = element('span');
  summary.append(line);
  const pills = cardPills();
  const undo = quietButton(de ? 'Rückgängig' : 'Undo', () => {
    const hint = removed.pop();
    if (hint !== undefined) render(hint);
  });
  const status = element('span', '', 'visually-hidden');
  status.setAttribute('role', 'status');
  root.append(summary, pills, undo, status);
  function render(restored?: string) {
    const active = hints.filter(hint => !removed.includes(hint));
    line.textContent = active.length ? (de ? `Angeboten, wenn es um ${active.join(', ')} geht`
      : `Offered when you talk about: ${active.join(', ')}`) : (de ? 'Keine Stichwörter' : 'No hints');
    let restoredControl: HTMLButtonElement | undefined;
    pills.replaceChildren();
    for (const hint of active) {
      const pill = symbolPill(hint);
      const remove = pillRemove(pill, de ? `„${hint}“ entfernen` : `Remove “${hint}”`, () => {
        removed.push(hint);
        render();
        undo.focus();
        status.textContent = de ? `„${hint}“ entfernt.` : `Removed “${hint}”.`;
      });
      if (hint === restored) restoredControl = remove;
      appendCardPill(pills, pill);
    }
    undo.hidden = removed.length === 0;
    restoredControl?.focus();
    if (restored) status.textContent = de ? `„${restored}“ wiederhergestellt.` : `Restored “${restored}”.`;
    changed(active);
  }
  render();
  return root;
}
