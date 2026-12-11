import { button } from './ui/elements';
import { alert, symbolPill } from './ui/forms';
import { cardPills, pillRemove } from './ui/bleib-card';
import { showAlert } from './ui/dialog';
import type { OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { words } from './memory-library-copy';
import { clientDisplayName } from '../../wallet/src/client-names';

type Updated = (id?: string) => void | Promise<void>;
type Item = { id: string; version: number };
type Wording = { title: string; message: string; action: string };

const memories = (language: 'en' | 'de', count: number) =>
  words(language, count === 1 ? '1 memory' : `${count} memories`, count === 1 ? '1 Erinnerung' : `${count} Erinnerungen`);

// Delete for a selection, as Passwords deletes several: one alert names how many, one Delete takes them all
// out, and the tell's × or ⌘Z brings back exactly those. `items` is read when Delete is pressed, so a memory edited
// elsewhere meanwhile goes as it is now.
export function removeMemories(view: OwnerView, count: number, items: () => Promise<Item[]>, update: Updated, wording?: Wording) {
  const { copy, language } = view;
  const shown = wording ?? {
    title: words(language, `Delete ${memories(language, count)}?`, `${memories(language, count)} löschen?`),
    message: words(language, 'They leave your bleib. You can undo this right after.', 'Sie verlassen dein bleib. Du kannst das direkt danach widerrufen.'),
    action: copy.delete,
  };
  return showAlert(view.stage, shown.title, dialog => {
    const output = alert();
    const remove = button(shown.action, async () => {
      const current = await items();
      const reply = current.length ? await ownerCall({ action: 'delete-many', items: current }) : undefined;
      if (reply && !view.report(reply, output)) return;
      dialog.close();
      await update();
      if (!reply) return;
      const { token, count: removed } = reply.value as { token: string; count: number };
      const summary = symbolPill(memories(language, removed));
      pillRemove(summary, copy.undo + ': ' + memories(language, removed), async () => {
        if (!view.report(await ownerCall({ action: 'undo-delete', token }))) return;
        await update(current[0]?.id);
        view.banner(copy.restored);
      });
      view.banner(copy.gone, cardPills(summary));
    });
    remove.classList.add('destructive');
    return { message: shown.message, body: [output], cancel: button(copy.cancel, () => dialog.close()), actions: [remove] };
  });
}

async function importedFrom(source: string) {
  const reply = await ownerCall({ action: 'import-sources' });
  const items = reply.state === 'owner_ok' ? (reply.value as { source: string; items: Item[] }[]).find(item => item.source === source)?.items : undefined;
  return { reply, items: items ?? [] };
}

// "Remove everything from ChatGPT's import" on the source: every memory that import brought, in one Delete with one Undo.
export async function removeImport(view: OwnerView, source: string, update: Updated) {
  const { language } = view;
  const { reply, items } = await importedFrom(source);
  if (!view.report(reply) || !items.length) return;
  const count = memories(language, items.length);
  const displaySource = clientDisplayName(source);
  removeMemories(view, items.length, async () => (await importedFrom(source)).items, update, {
    title: words(language, `Remove everything from ${displaySource}’s import?`, `Alles aus dem Import von ${displaySource} entfernen?`),
    message: words(language, `${count} imported from ${displaySource} ${items.length === 1 ? 'leaves' : 'leave'} your bleib. You can undo this right after.`,
      `${count} aus ${displaySource} ${items.length === 1 ? 'verlässt' : 'verlassen'} dein bleib. Du kannst das direkt danach widerrufen.`),
    action: words(language, 'Remove', 'Entfernen'),
  });
}
