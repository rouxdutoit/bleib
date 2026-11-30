import { memoryCategory, type MemoryCategory, type SharingChoice, type TidySuggestion } from '../../wallet/src/memory-assistance';
import { cleanFact } from '../../wallet/src/local-memory';
import { formatDate, sharingLabel, words } from './memory-library-copy';
import { ownerCall } from './owner-transport';
import { actions, button, element } from './ui/elements';
import { alert, input, section, symbolPill } from './ui/forms';
import { comparison } from './ui/comparison';
import { cardPills, pillRemove } from './ui/bleib-card';
import { showDialog } from './ui/dialog';
import { doneAction, kindLabel, kindSymbol, type OwnerView } from './owner-controls';

type Tidy = TidySuggestion & { key: string };
export type SharingDefault = { id: string; name: string; kind: MemoryCategory; active?: SharingChoice; proposed?: SharingChoice; allowed?: boolean };

export async function sharingDefaults(view: OwnerView) {
  const response = await ownerCall({ action: 'sharing-defaults' });
  return view.stage.isConnected && response.state === 'owner_ok' ? response.value as SharingDefault[] : [];
}

// The sidebar's counts follow any change made outside Your bleib, such as a merge here.
const memoriesChanged = () => document.dispatchEvent(new Event('bleib-memories-changed'));

const identicalCopies = (item: Tidy) => item.type === 'duplicate' && item.safe && new Set(item.entries.map(row => cleanFact(row.body))).size === 1;

// Identical copies need no decision, as Photos merges exact duplicates: bleib merges them by itself and says so once.
// The tell's × undoes the merge and keeps both copies, so bleib never merges them again.
export async function mergeIdenticalCopies(view: OwnerView, all: readonly Tidy[], done: () => Promise<void>) {
  const identical = all.filter(identicalCopies);
  if (!identical.length) return false;
  const reply = await ownerCall({ action: 'tidy-memory', keys: identical.map(item => item.key), choice: 'merge', batch: true });
  if (reply.state !== 'owner_ok') return false;
  const { token } = reply.value as { token: string };
  const t = (en: string, de: string) => words(view.language, en, de);
  const ids = new Set(identical.flatMap(item => item.entries.map(row => row.entry.id)));
  const pill = symbolPill(identical.length === 1 ? identical[0]!.entries[0]!.body.trim()
    : t(`${identical.length} memories`, `${identical.length} Erinnerungen`));
  pillRemove(pill, view.copy.undo, async () => {
    if (!view.report(await ownerCall({ action: 'undo-tidy', token }))) return;
    const fresh = await ownerCall({ action: 'tidy-memories' });
    const restored = fresh.state === 'owner_ok' ? (fresh.value as Tidy[]).filter(item => item.entries.some(row => ids.has(row.entry.id))) : [];
    for (const item of restored) await ownerCall({ action: 'tidy-memory', keys: [item.key], choice: 'keep' });
    await done();
    memoriesChanged();
    view.banner(view.copy.restored);
  });
  await done();
  memoriesChanged();
  view.banner(t('Identical copies merged.', 'Gleiche Kopien zusammengeführt.'), cardPills(pill));
  return true;
}

export async function reviewAssistance(view: OwnerView, root: HTMLElement) {
  const { language, copy } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const [defaults, review] = await Promise.all([sharingDefaults(view), ownerCall({ action: 'tidy-memories' })]);
  if (!root.isConnected || review.state !== 'owner_ok') return;
  const all = review.value as Tidy[];
  if (await mergeIdenticalCopies(view, all, () => reviewAssistance(view, root))) return;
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
      memoriesChanged();
      view.banner(copy.restored);
    });
    await reviewAssistance(view, root);
    memoriesChanged();
    view.banner(label, cardPills(affected));
    undo.focus();
    return true;
  }
  root.replaceChildren();
  if (offer) {
    const label = sharingLabel(view.language, offer.proposed!);
    const title = t('Use this choice by default?', 'Diese Einstellung als Standard verwenden?');
    const explanation = offer.proposed === 'always'
      ? t(`Always add ${kindLabel(view, offer.kind)} with ${offer.name} when relevant.`,
        `${kindLabel(view, offer.kind)} bei ${offer.name} automatisch hinzufügen, wenn es passt.`)
      : t(`Suggest ${kindLabel(view, offer.kind)} with ${offer.name}, and add it only when you tap Add.`,
        `${kindLabel(view, offer.kind)} bei ${offer.name} vorschlagen und erst hinzufügen, wenn du auf „Hinzufügen“ tippst.`);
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
      // Duplicates have one verb, Merge (Photos), whether the copies merge as they are or into the newest.
      : button(suggestion.type === 'conflict' ? t('Keep Selected', 'Auswahl behalten')
        : t(`Merge ${suggestion.entries.length} Items`, `${suggestion.entries.length} Objekte zusammenführen`), async () => {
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
    // The row carries the memory's own category glyph, as the library row does (Photos shows the item, not a tool).
    panel.dataset.reviewSymbol = kindSymbol(memoryCategory(suggestion.entries[0]!.entry));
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
