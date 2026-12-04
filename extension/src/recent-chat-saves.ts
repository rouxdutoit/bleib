import { reply, type Reply } from './messages';
import type { Site } from './providers';

export const recentChatSavesKey = 'recentChatSavesV1';
const undoTime = 10 * 60_000;
const maxRecent = 5;

type Scope = { site: Site; recipient?: string; container?: string };
export type RecentSave = { id: string; ticket?: string; ruleScope?: string; scope: Scope; expires: number; generation: string };

export function recentChatSaves(storage: Pick<chrome.storage.StorageArea, 'get' | 'set' | 'remove'>, now = () => Date.now()) {
  async function current(generation: string) {
    const saves = (await storage.get(recentChatSavesKey))[recentChatSavesKey] as RecentSave[] | undefined;
    return (saves ?? []).filter(save => save.generation === generation && save.expires > now());
  }
  return {
    async add(id: string, ticket: string | undefined, { site, recipient, container }: Scope, generation: string, ruleScope?: string) {
      // Only a reference and the existing scoped Undo capability go into extension-only session storage.
      const saves = (await current(generation)).filter(save => save.id !== id).slice(0, maxRecent - 1);
      await storage.set({ [recentChatSavesKey]: [{ id, ticket, ruleScope, scope: { site, recipient, container }, expires: now() + undoTime, generation }, ...saves] });
    },
    async read(generation: string, detail: (id: string) => Promise<string | undefined>): Promise<Reply> {
      const saves = await current(generation);
      const items = await Promise.all(saves.map(async ({ id }) => ({ id, text: await detail(id).catch(() => undefined) })));
      return { state: 'owner_ok', value: items.filter(item => item.text) };
    },
    async undo(id: unknown, generation: string, run: (save: RecentSave) => Promise<Reply>) {
      const saves = await current(generation);
      const saved = saves.find(item => item.id === id);
      if (!saved) return reply('stale');
      const result = await run(saved);
      if (result.state === 'undone' || result.state === 'stale') await storage.set({ [recentChatSavesKey]: saves.filter(item => item !== saved) });
      return result;
    },
    // Locking or erasing bleib ends the session these references belong to.
    clear: () => storage.remove(recentChatSavesKey),
  };
}

type OwnerEntry = { version: number; supersededBy?: string; sensitive?: boolean; automaticCapture?: boolean; kind?: string;
  workingRule?: { pack?: unknown } };
type OwnerChange = { action: string; entry: { id: string }; previous?: unknown };
export type OwnerUndo = {
  entry(id: string): Promise<OwnerEntry | undefined>;
  changes(): Promise<OwnerChange[]>;
  remove(id: string): Promise<unknown>;
};

// The wallet keeps a Private save's and a chat rule's one-time Undo ticket in memory, so a service worker that stopped
// while idle comes back without it. The trusted popup or bleib's window, in the same session and within the ten minutes
// (`recentChatSaves` checks both), then undoes it with the owner's own Delete: only the first version, never one edited
// or replaced since, and never a capture that replaced an older memory, which only its ticket can put back.
export async function ownerUndo(save: RecentSave, owner: OwnerUndo): Promise<Reply> {
  if (!save.ticket) return reply('stale');
  const entry = await owner.entry(save.id).catch(() => undefined);
  if (!entry || entry.version !== 1 || entry.supersededBy) return reply('stale');
  if (save.ruleScope) {
    if (!entry.workingRule || entry.workingRule.pack) return reply('stale');
  } else {
    if (!entry.sensitive || entry.automaticCapture) return reply('stale');
    const changes = (await owner.changes()).filter(change => change.entry.id === save.id);
    if (changes.some(change => change.previous || change.action === 'undo')) return reply('stale');
  }
  try { await owner.remove(save.id); } catch { return reply('stale'); }
  return reply('undone');
}
