import { reply, type Reply } from './messages';
import type { Site } from './providers';

const key = 'recentChatSavesV1';
const undoTime = 10 * 60_000;
const maxRecent = 5;

type Scope = { site: Site; recipient?: string; container?: string };
type Save = { id: string; ticket?: string; ruleScope?: string; scope: Scope; expires: number; generation: string };

export function recentChatSaves(storage: Pick<chrome.storage.StorageArea, 'get' | 'set'>) {
  async function current(generation: string) {
    const saves = (await storage.get(key))[key] as Save[] | undefined;
    return (saves ?? []).filter(save => save.generation === generation && save.expires > Date.now());
  }
  return {
    async add(id: string, ticket: string | undefined, { site, recipient, container }: Scope, generation: string, ruleScope?: string) {
      // Only a reference and the existing scoped Undo capability go into extension-only session storage.
      const saves = (await current(generation)).filter(save => save.id !== id).slice(0, maxRecent - 1);
      await storage.set({ [key]: [{ id, ticket, ruleScope, scope: { site, recipient, container }, expires: Date.now() + undoTime, generation }, ...saves] });
    },
    async read(generation: string, detail: (id: string) => Promise<string | undefined>): Promise<Reply> {
      const saves = await current(generation);
      const items = await Promise.all(saves.map(async ({ id }) => ({ id, text: await detail(id).catch(() => undefined) })));
      return { state: 'owner_ok', value: items.filter(item => item.text) };
    },
    async undo(id: unknown, generation: string, run: (save: Save) => Promise<Reply>) {
      const saves = await current(generation);
      const saved = saves.find(item => item.id === id);
      if (!saved) return reply('stale');
      const result = await run(saved);
      if (result.state === 'undone' || result.state === 'stale') await storage.set({ [key]: saves.filter(item => item !== saved) });
      return result;
    },
  };
}
