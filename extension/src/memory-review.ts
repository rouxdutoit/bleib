import type { MemoryCategory, SharingChoice, TidySuggestion } from '../../wallet/src/memory-assistance';
import { words } from './memory-library-copy';
import { ownerCall } from './owner-transport';
import { actions, button, element } from './ui/elements';
import { alert, section } from './ui/forms';
import { doneAction, kindLabel, type OwnerView } from './owner-controls';

type Tidy = TidySuggestion & { key: string };
export type SharingDefault = { id: string; name: string; kind: MemoryCategory; active?: SharingChoice; proposed?: SharingChoice };

export async function sharingDefaults(view: OwnerView) {
  const response = await ownerCall({ action: 'sharing-defaults' });
  return view.stage.isConnected && response.state === 'owner_ok' ? response.value as SharingDefault[] : [];
}

export async function reviewAssistance(view: OwnerView, root: HTMLElement) {
  const { language, copy } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const [defaults, review] = await Promise.all([sharingDefaults(view), ownerCall({ action: 'tidy-memories' })]);
  if (!root.isConnected || review.state !== 'owner_ok') return;
  const all = review.value as Tidy[];
  const safe = all.filter(item => item.safe);
  const offer = defaults.find(item => item.proposed && !item.active);
  const output = alert();
  async function apply(items: Tidy[], choice: 'keep' | 'merge' | 'newest' | 'discard', batch = false) {
    const reply = await ownerCall({ action: 'tidy-memory', keys: items.map(item => item.key), choice, batch });
    if (!view.report(reply, output)) return;
    const { token } = reply.value as { token: string };
    const undo = doneAction(view, copy.undo, copy.restored, () => ownerCall({ action: 'undo-tidy', token }), output,
      () => reviewAssistance(view, root));
    await reviewAssistance(view, root);
    root.prepend(actions(undo));
    undo.focus();
  }
  root.replaceChildren();
  if (offer) {
    const label = offer.proposed === 'always' ? t('Always add', 'Immer hinzufügen') : t('Ask each time', 'Jedes Mal fragen');
    const title = t('Use this choice by default?', 'Diese Einstellung als Standard verwenden?');
    const explanation = offer.proposed === 'always'
      ? t(`Always add ${kindLabel(view, offer.kind)} with ${offer.name} when relevant.`,
        `${kindLabel(view, offer.kind)} bei ${offer.name} automatisch hinzufügen, wenn es passt.`)
      : t(`Always ask before sharing ${kindLabel(view, offer.kind)} with ${offer.name}.`,
        `Vor dem Teilen von ${kindLabel(view, offer.kind)} mit ${offer.name} immer fragen.`);
    const confirm = doneAction(view, label, copy.saved, () =>
      ownerCall({ action: 'sharing-default', agent: offer.id, kind: offer.kind, choice: offer.proposed! }), output, async () => {
        const undo = doneAction(view, copy.undo, copy.restored, () =>
          ownerCall({ action: 'sharing-default', agent: offer.id, kind: offer.kind, choice: null }), output,
        () => reviewAssistance(view, root));
        await reviewAssistance(view, root);
        root.prepend(actions(undo));
        undo.focus();
      });
    const dismiss = button(t('Not now', 'Jetzt nicht'), async () => {
      const reply = await ownerCall({ action: 'dismiss-sharing-default', agent: offer.id, kind: offer.kind });
      if (view.report(reply, output)) panel.remove();
    });
    const panel = section(title, element('p', explanation), actions(dismiss, confirm));
    panel.classList.add('learned-default-offer');
    root.append(panel);
  }
  if (safe.length > 1) root.append(actions(button(t('Merge all duplicates', 'Alle doppelten Erinnerungen zusammenführen'),
    () => apply(safe, 'merge', true))));
  for (const suggestion of all) {
    const title = suggestion.type === 'duplicate' ? t('Duplicate memories', 'Doppelte Erinnerungen') :
      suggestion.type === 'conflict' ? t('These memories may disagree', 'Diese Erinnerungen könnten sich widersprechen') :
        t('Is this still current?', 'Stimmt das noch?');
    const preview = element('ul', '', 'tidy-preview');
    for (const { body } of suggestion.entries) {
      const line = element('li', body);
      line.dir = 'auto';
      preview.append(line);
    }
    const retain = button(suggestion.type === 'stale' ? t('Still current', 'Stimmt noch') : t('Keep both', 'Beide behalten'),
      () => apply([suggestion], 'keep'));
    const decision = suggestion.type === 'stale' ? button(copy.delete, () => apply([suggestion], 'discard')) :
      button(suggestion.safe ? t('Merge', 'Zusammenführen') : t('Keep newest', 'Neueste behalten'),
        () => apply([suggestion], suggestion.safe ? 'merge' : 'newest'));
    if (suggestion.type === 'stale') decision.classList.add('destructive');
    const panel = section(title, preview, actions(retain, decision));
    panel.classList.add('tidy-suggestion');
    root.append(panel);
  }
  root.append(output);
}
