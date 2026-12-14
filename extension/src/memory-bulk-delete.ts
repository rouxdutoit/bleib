import type { OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { offerOwnerUndo } from './owner-undo';

type Updated = (id?: string) => void | Promise<void>;
type Item = { id: string; version: number };

export async function removeMemories(view: OwnerView, items: Item[], update: Updated) {
  if (!items.length) return;
  view.clearStatus();
  const reply = await ownerCall({ action: 'delete-many', items });
  if (!view.report(reply)) return;
  const { token } = reply.value as { token: string };
  offerOwnerUndo(view, async current => {
    if (!current.report(await ownerCall({ action: 'undo-delete', token }))) return false;
    await update(items[0]?.id);
    return true;
  });
  await update();
}

export async function removeImport(view: OwnerView, source: string, update: Updated) {
  const reply = await ownerCall({ action: 'import-sources' });
  if (!view.report(reply)) return;
  const sources = reply.value as { source: string; items: Item[] }[];
  await removeMemories(view, sources.find(item => item.source === source)?.items ?? [], update);
}
