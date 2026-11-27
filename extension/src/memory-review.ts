import type { MemoryCategory, SharingChoice, TidySuggestion } from '../../wallet/src/memory-assistance';
import { formatDate, words } from './memory-library-copy';
import { ownerCall } from './owner-transport';
import { actions, button, element } from './ui/elements';
import { alert, input, section, symbolPill } from './ui/forms';
import { comparison } from './ui/comparison';
import { cardPills, pillRemove } from './ui/bleib-card';
import { showDialog } from './ui/dialog';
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
  async function apply(items: Tidy[], choice: 'keep' | 'merge' | 'newest' | 'discard' | 'selected', batch = false, entry?: string) {
    const reply = await ownerCall({ action: 'tidy-memory', keys: items.map(item => item.key), choice, batch, entry });
    if (!view.report(reply, output)) return false;
    const { token } = reply.value as { token: string };
    const label = choice === 'merge' ? t('Duplicates merged.', 'Doppelte Erinnerungen zusammengeführt.') :
      t('Review saved.', 'Deine Auswahl ist gespeichert.');
    const affected = symbolPill(items[0]?.entries[0]?.body ?? label);
    const undo = pillRemove(affected, copy.undo, async () => {
      if (!view.report(await ownerCall({ action: 'undo-tidy', token }))) return;
      await reviewAssistance(view, root);
      view.banner(copy.restored);
    });
    await reviewAssistance(view, root);
    view.banner(label, cardPills(affected));
    undo.focus();
    return true;
  }
  root.replaceChildren();
  if (offer) {
    const label = offer.proposed === 'always' ? t('Always Add', 'Immer hinzufügen') : t('Ask Each Time', 'Jedes Mal fragen');
    const title = t('Use this choice by default?', 'Diese Einstellung als Standard verwenden?');
    const explanation = offer.proposed === 'always'
      ? t(`Always add ${kindLabel(view, offer.kind)} with ${offer.name} when relevant.`,
        `${kindLabel(view, offer.kind)} bei ${offer.name} automatisch hinzufügen, wenn es passt.`)
      : t(`Always ask before sharing ${kindLabel(view, offer.kind)} with ${offer.name}.`,
        `Vor dem Teilen von ${kindLabel(view, offer.kind)} mit ${offer.name} immer fragen.`);
    const confirm = doneAction(view, label, copy.saved, () =>
      ownerCall({ action: 'sharing-default', agent: offer.id, kind: offer.kind, choice: offer.proposed! }), output, async () => {
        const affected = symbolPill(kindLabel(view, offer.kind));
        const undo = pillRemove(affected, copy.undo, async () => {
          if (!view.report(await ownerCall({ action: 'sharing-default', agent: offer.id, kind: offer.kind, choice: null }))) return;
          await reviewAssistance(view, root);
          view.banner(copy.restored);
        });
        await reviewAssistance(view, root);
        view.banner(copy.saved, cardPills(affected));
        undo.focus();
      });
    const dismiss = button(t('Not Now', 'Nicht jetzt'), async () => {
      const reply = await ownerCall({ action: 'dismiss-sharing-default', agent: offer.id, kind: offer.kind });
      if (view.report(reply, output)) await reviewAssistance(view, root);
    });
    const panel = section(title, element('p', explanation), actions(dismiss, confirm));
    panel.classList.add('learned-default-offer');
    panel.dataset.reviewGroup = 'other';
    root.append(panel);
  }
  if (safe.length > 1) root.append(actions(button(t(`Merge ${safe.length} Duplicates…`, `${safe.length} Duplikate zusammenführen …`), () => {
    showDialog(view.stage, t('Merge duplicates?', 'Doppelte Erinnerungen zusammenführen?'), shell => ({
      body: [comparison(safe.map(item => ({ label: t('What you’ll keep', 'Was du behältst'), text: item.entries[0]!.body })))],
      primary: button(t('Merge', 'Zusammenführen'), async () => { if (await apply(safe, 'merge', true)) shell.close(); }, true),
    }), copy.cancel);
  })));
  for (const suggestion of all) {
    const title = suggestion.type === 'duplicate' ? t('Duplicate memories', 'Doppelte Erinnerungen') :
      suggestion.type === 'conflict' ? t('These memories may disagree', 'Diese Erinnerungen könnten sich widersprechen') :
        t('Is this still current?', 'Stimmt das noch?');
    const preview = comparison(suggestion.entries.map(({ body, entry }, index) => ({
      text: body, label: [index ? t('Earlier', 'Früher') : t('Most recent', 'Zuletzt'),
        entry.addedAt && formatDate(entry.addedAt, language)].filter(Boolean).join(' · '),
    })));
    const retain = button(t('Keep Both', 'Beide behalten'), async () => { await apply([suggestion], 'keep'); });
    retain.classList.add('plain');
    const choices = element('fieldset', '', 'stack review-conflict-choice');
    const decision = suggestion.type === 'stale' ? button(t('Still Current', 'Stimmt noch'), async () => { await apply([suggestion], 'keep'); }, true)
      : button(suggestion.safe ? t('Merge', 'Zusammenführen') : suggestion.type === 'conflict' ?
        t('Keep selected', 'Auswahl behalten') : t('Keep newest', 'Neueste behalten'), async () => {
        const selected = choices.querySelector<HTMLInputElement>('input:checked')?.value;
        await apply([suggestion], suggestion.safe ? 'merge' : suggestion.type === 'conflict' ? 'selected' : 'newest', false, selected);
      }, true);
    if (suggestion.type === 'conflict') {
      decision.disabled = true;
      choices.append(element('legend', t('Which should bleib use?', 'Welche Erinnerung soll bleib verwenden?')));
      for (const { entry, body } of suggestion.entries) {
        const pick = input(entry.id, 'radio');
        pick.name = 'review-conflict';
        const label = element('label', '', 'checkbox');
        label.append(pick, element('span', body));
        choices.append(label);
      }
      choices.addEventListener('change', () => { decision.disabled = !choices.querySelector('input:checked'); });
    }
    const discard = button(copy.delete, async () => { await apply([suggestion], 'discard'); });
    discard.classList.add('destructive');
    const kept = suggestion.safe ? [comparison([{ label: t('What you’ll keep', 'Was du behältst'), text: suggestion.entries[0]!.body }])] : [];
    const panel = section(title, preview, ...kept, ...(suggestion.type === 'conflict' ? [choices] : []),
      actions(suggestion.type === 'stale' ? discard : retain, decision));
    panel.classList.add('tidy-suggestion');
    panel.dataset.reviewGroup = suggestion.type;
    // Like Photos → Duplicates, a duplicate's row shows the memory itself and how many copies there are.
    if (suggestion.type === 'duplicate') {
      panel.dataset.reviewTitle = suggestion.entries[0]!.body.trim().split(/\r?\n/u)[0]!;
      panel.dataset.reviewDetail = t(`${suggestion.entries.length} copies`, `${suggestion.entries.length} Kopien`);
    }
    root.append(panel);
  }
  root.append(output);
  root.dispatchEvent(new Event('review-updated'));
}
