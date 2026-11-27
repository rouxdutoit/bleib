import { memoryCategory, type MemoryCategory } from '../../wallet/src/memory-assistance';
import { kindLabel, kindSymbol, type OwnerView, type Page } from './owner-controls';
import { kindLabels } from './owner-copy';
import { ownerCall } from './owner-transport';
import { words, type MemoryIndex } from './memory-library-copy';
import type { SidebarItem } from './ui/sidebar';

export type Category = 'all' | MemoryCategory;

// Your bleib's categories as Passwords lists its own: All first, then each represented category in the
// locale's order, with Private as a scope across kinds. An empty category is left out, never shown dimmed.
export function categoryItems(view: OwnerView, entries: readonly MemoryIndex[]): (SidebarItem & { key: Category })[] {
  if (!entries.length) return [];
  const counts = new Map<Category, number>([['all', entries.length]]);
  for (const entry of entries) {
    const key = memoryCategory(entry);
    if (key !== 'private') counts.set(key, (counts.get(key) ?? 0) + 1);
    if (entry.privateEntry) counts.set('private', (counts.get('private') ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a === 'all' ? -1 : b === 'all' ? 1 :
    kindLabel(view, a).localeCompare(kindLabel(view, b), view.language)).map(([key, count]) => ({
    key, count, label: key === 'all' ? words(view.language, 'All', 'Alle') : kindLabel(view, key),
    // All carries the stacked-collections symbol; Your bleib above it carries the bleib mark.
    symbol: key === 'all' ? 'collections_bookmark' : kindSymbol(key),
  }));
}

export function categoryKey(value: string | undefined): Category | undefined {
  return value === 'all' || value && Object.hasOwn(kindLabels, value) ? value as Category : undefined;
}

// The URL keeps the selected category, so a reload or a new tab opens the same view.
export function categoryHref(key: Category) {
  return key === 'all' ? 'owner.html' : 'owner.html#your/' + key;
}

// The whole index, for the sidebar's counts on a pane that is not Your bleib.
export async function indexEntries(view: OwnerView) {
  const entries: MemoryIndex[] = [];
  let offset: number | null = 0;
  do {
    const reply = await ownerCall({ action: 'memory-index', offset });
    if (reply.state !== 'owner_ok') return undefined;
    const page = reply.value as Page<MemoryIndex>;
    entries.push(...page.items);
    offset = page.next;
  } while (offset !== null && view.stage.isConnected);
  return entries;
}
