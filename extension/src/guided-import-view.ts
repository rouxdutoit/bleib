import { recordImported } from './tip-catalog';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import type { ImportFact } from './import-format';
import type { Kind } from '../../wallet/src/domain';
import type { GuidedSource, GuidedSelection, ImportSummary } from '../../wallet/src/provider-import';
import { doneAction, kindPill, type OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { actions, element } from './ui/elements';
import { listRows, notification, rowContent, rowList } from './ui/layout';
import { cardPills, pillRemove } from './ui/bleib-card';
import { alert, field, input, symbolPill } from './ui/forms';

type ReviewRow = { index: number; content: string; kind: Kind; sensitive: boolean; choiceNeeded: boolean; conflicts: string[]; conflictSites: (string | null)[] };
type Plan = { revision: string; rows: ReviewRow[] };
type Saved = ImportSummary & { canUndo: boolean };
type Options = { compact?: boolean; groups?: ImportFact['group'][]; saveLabel?: string; private?: number[]; primary?: (control: HTMLButtonElement) => void; saved(summary: Saved, contents: string[]): void; undone?: () => void;
  // With nothing ticked the trailing button reads Done and finishes the step instead of sitting disabled.
  skipped?: () => void };

export async function showGuidedReview(view: OwnerView, root: HTMLElement, provider: GuidedSource, facts: string[], options: Options) {
  const de = view.language === 'de';
  const t = (en: string, german: string) => de ? german : en;
  const output = alert();
  root.replaceChildren(output);
  const reply = await ownerCall({ action: 'guided-import-preview', facts, private: options.private });
  if (!root.isConnected || !view.report(reply, output)) return;
  const { rows, revision } = reply.value as Plan;
  const selection = new Map<number, GuidedSelection>();
  const list = element('div', '', 'stack');
  const saved = element('div', '', 'stack');
  // The default names what it saves and follows the ticks (Photos' Import 3 Selected); nothing ticked reads Save.
  const saveText = (count: number) => options.saveLabel ?? (!count ? t('Save', 'Speichern') : count === 1
    ? t('Save 1 Memory', '1 Erinnerung speichern') : t(`Save ${count} Memories`, `${count} Erinnerungen speichern`));
  const summary = doneAction(view, saveText(0), view.copy.saved, async () => {
    if (!selection.size) { options.skipped?.(); return { state: 'cancelled' }; }
    const result = await ownerCall({ action: 'guided-import-save', provider, facts, private: options.private, revision, selection: [...selection.values()] });
    if (result.state !== 'review_changed') return result;
    await showGuidedReview(view, root, provider, facts, options);
    const refreshed = root.querySelector('[role=alert]');
    if (refreshed) refreshed.textContent = t('Your bleib changed. Review your selection again.', 'Dein bleib hat sich geändert. Prüfe deine Auswahl noch einmal.');
    return { state: 'cancelled' };
  }, output, result => {
    void recordImported(provider);
    if (!root.isConnected) return;
    list.replaceChildren();
    const value = result.value as Saved;
    const count = value.kept;
    const left = rows.length - count;
    const text = provider === 'bleib' ? t(`Saved ${count} ${count === 1 ? 'memory' : 'memories'}.`, `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'} gespeichert.`) :
      view.copy.importWelcome(count, provider);
    const contents = [...selection.keys()].map(index => facts[index]!);
    const details = [];
    if (value.canUndo) {
      const imported = symbolPill(t(count === 1 ? '1 memory' : `${count} memories`, count === 1 ? '1 Erinnerung' : `${count} Erinnerungen`));
      pillRemove(imported, view.copy.undoImport, async () => {
        if (!view.report(await ownerCall({ action: 'undo-import', id: value.id }), output)) return;
        options.undone?.();
        await showGuidedReview(view, root, provider, facts, options);
      });
      details.push(cardPills(imported));
    }
    if (provider !== 'bleib') {
      const detail = t(`From ${provider} to your bleib${left ? ` · ${left} left out` : ''}`,
        `Von ${provider} in dein bleib${left ? ` · ${left} ausgelassen` : ''}`);
      details.push(element('p', detail, 'secondary'));
    }
    saved.append(notification(text, ...details));
    options.saved(value, contents);
  });
  if (!rows.length) {
    root.append(element('p', t('These memories are already in your bleib.', 'Diese Erinnerungen sind schon in deinem bleib.')));
    options.saved({ id: '', found: facts.length, kept: 0, sensitive: 0, merged: facts.length, canUndo: false }, []);
    return;
  }
  const saveLabel = summary.querySelector('.action-label');
  const count = element('p', '', 'secondary');
  const choose = () => {
    count.textContent = t(`${rows.length} found · ${selection.size} kept`, `${rows.length} gefunden · ${selection.size} behalten`);
    if (saveLabel) saveLabel.textContent = selection.size || !options.skipped ? saveText(selection.size) : t('Done', 'Fertig');
    if (!options.skipped) summary.disabled = !selection.size;
  };
  const groups = new Map<ImportFact['group'], HTMLElement>();
  const sections = new Map<ImportFact['group'], HTMLElement>();
  const labels = {
    about: t('About you', 'Über dich'),
    preferences: t('How AIs should answer', 'Wie KIs antworten sollen'),
    memories: t('Memories', 'Erinnerungen'),
  };
  for (const row of rows) {
    const check = input('', 'checkbox');
    // Everything comes over, as Safari's import does; sensitive kinds are kept Private, never dropped (journey A P0-3).
    // Only a real conflict between two answers waits for the person's choice.
    check.checked = !row.choiceNeeded;
    if (check.checked) selection.set(row.index, { index: row.index });
    if (options.compact && !row.choiceNeeded) continue;
    const category = memoryCategory({ title: row.content, kind: row.kind });
    const group = category === 'food' || category === 'travel' ? 'memories' : options.groups?.[row.index] ?? 'memories';
    let groupRows = groups.get(group);
    if (!groupRows) {
      groupRows = listRows();
      groupRows.classList.add('text-rows');
      groups.set(group, groupRows);
      sections.set(group, rowList(labels[group], groupRows));
    }
    const item = element('li');
    const keep = element('div', '', 'cell-copy');
    keep.append(field(row.content, check, 'checkbox'));
    // The lock pill shows once: a memory with no better category is filed as Private already (journey A P1-13).
    const badges = actions(kindPill(view, category), ...(row.sensitive && category !== 'private' ? [symbolPill(t('Private', 'Privat'))] : []));
    const line = rowContent(element('div', '', 'import-review-row'), null, keep, badges);
    item.append(line);
    const extra = element('div', '', 'import-review-extra');
    const replace = input('', 'checkbox');
    if (row.conflicts.length) {
      // The comparison is plain secondary text under the row, as Passwords shows a duplicate; no card inside the group.
      replace.disabled = !check.checked;
      const carrySeparately = provider !== 'bleib' && row.conflictSites.every(site => site && site !== provider.toLowerCase());
      extra.append(...[...new Set(row.conflicts)].map(content => secondaryLine(t(`Already in your bleib: ${content}`, `Schon in deinem bleib: ${content}`))),
        ...(!carrySeparately ? [] : [secondaryLine(t('Keep both to use different preferences for each AI.',
          'Behalte beide, wenn jede KI anders antworten soll.'))]),
        field(t('Replace the existing memory', 'Bisherige Erinnerung ersetzen'), replace, 'checkbox'));
    } else if (row.choiceNeeded) {
      extra.append(secondaryLine(t('This differs from another answer. Choose what to keep.', 'Eine andere Angabe widerspricht dieser. Wähle aus, was du behalten möchtest.')));
    }
    const update = () => {
      replace.disabled = !check.checked;
      if (!check.checked) { replace.checked = false; selection.delete(row.index); }
      else selection.set(row.index, { index: row.index, replace: replace.checked });
      choose();
    };
    check.addEventListener('change', update);
    replace.addEventListener('change', update);
    if (extra.childElementCount) item.append(extra);
    groupRows.append(item);
  }
  for (const group of ['about', 'preferences', 'memories'] as const) {
    const section = sections.get(group);
    if (section) list.append(section);
  }
  choose();
  if (!options.compact) list.prepend(count);
  root.append(list, ...(!options.primary ? [actions(summary)] : []), saved);
  options.primary?.(summary);
}

function secondaryLine(text: string) {
  const line = element('p', text, 'secondary');
  line.dir = 'auto';
  return line;
}
