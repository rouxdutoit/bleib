import { memoryCategory, type TidySuggestion } from '../../wallet/src/memory-assistance';
import { cleanFact } from '../../wallet/src/local-memory';
import { formatDate, words } from './memory-library-copy';
import { ownerCall } from './owner-transport';
import { actions, button } from './ui/elements';
import { section } from './ui/forms';
import { comparison } from './ui/comparison';
import { kindSymbol, type OwnerView } from './owner-controls';
import { offerOwnerUndo } from './owner-undo';

type Tidy = TidySuggestion & { key: string };
type Choice = 'keep' | 'merge' | 'newest' | 'discard';
const memoriesChanged = () => document.dispatchEvent(new Event('bleib-memories-changed'));

async function applyTidy(view: OwnerView, items: Tidy[], choice: Choice, done: () => Promise<void>, batch = false, quiet = false) {
  const reply = await ownerCall({ action: 'tidy-memory', keys: items.map(item => item.key), choice, batch });
  if (quiet ? reply.state !== 'owner_ok' : !view.report(reply)) return false;
  const { token } = reply.value as { token: string };
  offerOwnerUndo(view, async current => {
    if (!current.report(await ownerCall({ action: 'undo-tidy', token, remember: quiet }))) return false;
    await done();
    memoriesChanged();
    return true;
  });
  await done();
  memoriesChanged();
  return true;
}

const identicalCopies = (item: Tidy) => item.type === 'duplicate' && item.safe &&
  new Set(item.entries.map(row => cleanFact(row.body))).size === 1;

export async function mergeIdenticalCopies(view: OwnerView, all: readonly Tidy[], done: () => Promise<void>) {
  const identical = all.filter(identicalCopies);
  return !!identical.length && applyTidy(view, identical, 'merge', done, true, true);
}

export async function reviewAssistance(view: OwnerView, root: HTMLElement) {
  const { language, copy } = view;
  const t = (en: string, de: string) => words(language, en, de);
  const review = await ownerCall({ action: 'tidy-memories' });
  if (!root.isConnected || review.state !== 'owner_ok') return;
  const all = review.value as Tidy[];
  const refresh = () => reviewAssistance(view, root);
  const apply = (items: Tidy[], choice: Choice, batch = false) => applyTidy(view, items, choice, refresh, batch);

  if (await mergeIdenticalCopies(view, all, refresh)) return;
  const conflicts = all.filter(item => item.type === 'conflict' && item.safe);
  if (conflicts.length && await applyTidy(view, conflicts, 'newest', refresh, true, true)) return;

  root.replaceChildren();
  const safe = all.filter(item => item.type === 'duplicate' && item.safe);
  if (safe.length > 1) {
    const merge = button(t(`Merge ${safe.length} Duplicates`, `${safe.length} Duplikate zusammenführen`), async () => {
      await apply(safe, 'merge', true);
    });
    root.append(actions(merge));
  }
  for (const suggestion of all) {
    const { type, entries } = suggestion;
    const title = type === 'duplicate' ? t('Duplicate memories', 'Doppelte Erinnerungen') :
      type === 'conflict' ? t('These memories may disagree', 'Diese Erinnerungen könnten sich widersprechen') :
        t('Is this still current?', 'Stimmt das noch?');
    const preview = comparison(entries.map(({ body, entry }, index) => ({
      text: body, label: [index ? t('Earlier', 'Früher') : type === 'stale' ? t('Most recent', 'Zuletzt') :
        t('What you’ll keep', 'Was du behältst'), entry.addedAt && formatDate(entry.addedAt, language)].filter(Boolean).join(' · '),
    })));
    const retain = button(t('Keep Both', 'Beide behalten'), async () => { await apply([suggestion], 'keep'); });
    const decision = type === 'stale'
      ? button(t('Still Current', 'Stimmt noch'), async () => { await apply([suggestion], 'keep'); }, true)
      : button(type === 'conflict' ? t('Keep Newest', 'Neueste behalten')
        : t(`Merge ${entries.length} Items`, `${entries.length} Objekte zusammenführen`), async () => {
        await apply([suggestion], type === 'duplicate' && suggestion.safe ? 'merge' : 'newest');
      }, true);
    const discard = button(copy.delete, async () => { await apply([suggestion], 'discard'); });
    const panel = section(title, preview, actions(type === 'stale' ? discard : retain, decision));
    panel.classList.add('tidy-suggestion');
    panel.dataset.reviewGroup = type;
    panel.dataset.reviewSymbol = kindSymbol(memoryCategory(entries[0]!.entry));
    if (type === 'duplicate') {
      panel.dataset.reviewTitle = entries[0]!.body.trim().split(/\r?\n/u)[0]!;
      panel.dataset.reviewDetail = t(`${entries.length} copies`, `${entries.length} Kopien`);
    }
    root.append(panel);
  }
  root.dispatchEvent(new Event('review-updated'));
}
