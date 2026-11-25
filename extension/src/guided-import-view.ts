import type { ImportFact } from './import-format';
import type { Kind } from '../../wallet/src/domain';
import type { GuidedSource, GuidedSelection, ImportSummary } from '../../wallet/src/provider-import';
import { doneAction, kindPill, type OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { actions, button, element } from './ui/elements';
import { alert, field, input, section, symbolPill } from './ui/forms';

type ReviewRow = { index: number; content: string; kind: Kind; sensitive: boolean; choiceNeeded: boolean; conflicts: string[]; conflictSites: (string | null)[] };
type Plan = { revision: string; rows: ReviewRow[] };
type Saved = ImportSummary & { canUndo: boolean };
type Options = { compact?: boolean; groups?: ImportFact['group'][]; saved(summary: Saved, contents: string[], node: HTMLElement): void; undone?: () => void };

export async function showGuidedReview(view: OwnerView, root: HTMLElement, provider: GuidedSource, facts: string[], options: Options) {
  const de = view.language === 'de';
  const t = (en: string, german: string) => de ? german : en;
  const output = alert();
  root.replaceChildren(output);
  const reply = await ownerCall({ action: 'guided-import-preview', facts });
  if (!root.isConnected || !view.report(reply, output)) return;
  const { rows, revision } = reply.value as Plan;
  const selection = new Map<number, GuidedSelection>();
  const list = element('div', '', 'stack');
  const saved = element('div', '', 'stack');
  const summary = doneAction(view, t('Save to bleib', 'In bleib speichern'), view.copy.saved, async () => {
    if (!selection.size) return { state: 'cancelled' };
    const result = await ownerCall({ action: 'guided-import-save', provider, facts, revision, selection: [...selection.values()] });
    if (result.state !== 'review_changed') return result;
    await showGuidedReview(view, root, provider, facts, options);
    const refreshed = root.querySelector('[role=alert]');
    if (refreshed) refreshed.textContent = t('Your bleib changed. Review your selection again.', 'Dein bleib hat sich geändert. Prüfe deine Auswahl noch einmal.');
    return { state: 'cancelled' };
  }, output, result => {
    if (!root.isConnected) return;
    list.replaceChildren();
    const value = result.value as Saved;
    const count = value.kept;
    const left = rows.length - count;
    const text = provider === 'bleib' ? t(`Saved ${count} ${count === 1 ? 'memory' : 'memories'}.`, `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'} gespeichert.`) :
      t(`Imported ${count} ${count === 1 ? 'memory' : 'memories'} from ${provider}${left ? ` · ${left} left out` : ''}`,
        `${count} ${count === 1 ? 'Erinnerung' : 'Erinnerungen'} aus ${provider} importiert${left ? ` · ${left} ausgelassen` : ''}`);
    const status = element('p', text);
    status.setAttribute('role', 'status');
    const contents = [...selection.keys()].map(index => facts[index]!);
    saved.append(status);
    if (provider !== 'bleib' && count) saved.append(element('p',
      t('These memories are with you now, in your bleib.', 'Diese Erinnerungen bleiben jetzt bei dir, in deinem bleib.'), 'secondary'));
    if (value.canUndo) {
      saved.append(actions(button(view.copy.undoImport, async () => {
        if (!view.report(await ownerCall({ action: 'undo-import', id: value.id }), output)) return;
        saved.replaceChildren(element('p', view.copy.importUndone), actions(button(t('Review again', 'Noch einmal prüfen'),
          () => showGuidedReview(view, root, provider, facts, options))));
        summary.hidden = true;
        options.undone?.();
      })));
    }
    options.saved(value, contents, saved);
  });
  if (!rows.length) {
    root.append(element('p', t('These memories are already in your bleib.', 'Diese Erinnerungen sind schon in deinem bleib.')));
    options.saved({ id: '', found: facts.length, kept: 0, sensitive: 0, merged: facts.length, canUndo: false }, [], root);
    return;
  }
  let previousGroup: ImportFact['group'] | undefined;
  for (const row of rows) {
    const check = input('', 'checkbox');
    check.checked = !row.choiceNeeded && (provider === 'bleib' || !row.sensitive);
    if (check.checked) selection.set(row.index, { index: row.index });
    if (options.compact && !row.choiceNeeded) continue;
    const group = options.groups?.[row.index];
    if (group && group !== previousGroup) {
      previousGroup = group;
      const labels = {
        about: t('About you', 'Über dich'),
        preferences: t('How AIs should answer', 'Wie KI antworten soll'),
        memories: t('Memories', 'Erinnerungen'),
      };
      list.append(element('h3', labels[group]));
    }
    const item = element('div', '', 'stack');
    const keep = field(row.content, check, 'checkbox');
    const labels = actions(kindPill(view, row.kind), ...(row.sensitive ? [symbolPill(t('Private', 'Privat'))] : []));
    item.append(keep, labels);
    const replace = input('', 'checkbox');
    if (row.conflicts.length) {
      const previous = element('ul');
      previous.append(...row.conflicts.map(content => element('li', content)));
      replace.disabled = !check.checked;
      const carrySeparately = provider !== 'bleib' && row.conflictSites.every(site => site && site !== provider.toLowerCase());
      item.append(section(t('Already in your bleib', 'Schon in deinem bleib'), previous,
        ...(!carrySeparately ? [] : [element('p', t('Keep both to use different preferences for each AI.',
          'Behalte beide, wenn du unterschiedliche Vorlieben für die KI-Dienste möchtest.'), 'secondary')]),
        field(t('Replace the existing memory', 'Bisherige Erinnerung ersetzen'), replace, 'checkbox')));
    } else if (row.choiceNeeded) {
      item.append(element('p', t('This differs from another answer. Choose what to keep.', 'Eine andere Angabe widerspricht dieser. Wähle aus, was du behalten möchtest.'), 'secondary'));
    }
    const update = () => {
      replace.disabled = !check.checked;
      if (!check.checked) { replace.checked = false; selection.delete(row.index); }
      else selection.set(row.index, { index: row.index, replace: replace.checked });
      summary.disabled = !selection.size;
    };
    check.addEventListener('change', update);
    replace.addEventListener('change', update);
    list.append(item);
  }
  summary.disabled = !selection.size;
  const itemsToCheck = rows.filter(row => row.sensitive || row.choiceNeeded).length;
  if (!options.compact && itemsToCheck) list.prepend(element('p', t(`${itemsToCheck} to check`, `${itemsToCheck} zum Prüfen`), 'secondary'));
  root.append(list, actions(summary), saved);
}
