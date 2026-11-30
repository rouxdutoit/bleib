import * as z from 'zod';
import type { Entry } from './domain.js';
import type { JournalStore as Store } from './journal.js';
import { activeMemory, availableToProvider, keptFromAIs } from './memory.js';
import { memoryCategory, privateMemory } from './memory-assistance.js';
import { aboutDetail } from './about-line.js';
import { browserFacts, type BrowserSite } from './browser-memory.js';
import { browserPicks, chosenBrowser, type BrowserPick } from './browser-suggestions.js';
import { workingRulesKind } from './working-rules.js';

// The words typed into Search Your bleib at a composer: plain text, as long as the field allows.
export const browserSearchQuery = z.string().max(120).refine(value => !/[\p{Cc}\p{Cf}]/u.test(value));
const browserSearchLimit = 8;

// Matching ignores case, accents and ß as a person types: "knie" finds "Knie", "cafe" finds "Café".
const fold = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('de').replace(/ß/gu, 'ss');
const words = (query: string) => fold(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function recentUse(store: Store, agentId: string) {
  const used = new Map<string, number>();
  for (const receipt of store.receipts.values()) {
    if (receipt.agent_id !== agentId) continue;
    for (const ref of receipt.entries) used.set(ref.id, Math.max(used.get(ref.id) ?? 0, Date.parse(receipt.time) || 0));
  }
  return used;
}

// A match as Use from bleib lists it, from the same projection a choice adds, so every row can be added.
async function asPick(store: Store, entry: Entry, now: number, site?: BrowserSite): Promise<BrowserPick | undefined> {
  const { projection, privateEntries } = await chosenBrowser(store, { purpose: '', kinds: [entry.kind] }, now, entry.id, site);
  const fact = browserFacts(projection)[0];
  if (!projection.content || !fact) return;
  const hidden = privateEntries.has(entry.id);
  return { id: entry.id, kind: entry.kind, category: memoryCategory(entry), ...(!hidden && { detail: aboutDetail(fact) }), private: hidden };
}

// Search Your bleib at the composer: each memory this AI may be offered whose words contain every typed word,
// in the order Use from bleib lists its picks (Always Add, then shared with this AI most recently, then newest). With
// nothing typed it is that list. A Private memory is found by its words but shown by its category only, and adds through
// the approval window like any Private detail.
// `privateHidden`: a Private memory matched but can't be offered here, so the sheet says Private details don't show
// here instead of "No memories match" alone (0.9.11 P2).
export async function searchBrowser(store: Store, now: number, agentId: string, pinFor: (entry: Entry) => boolean, query: string,
  site?: BrowserSite): Promise<{ picks: BrowserPick[]; privateHidden: boolean }> {
  const wanted = words(query);
  if (!wanted.length) return { picks: await browserPicks(store, now, agentId, pinFor, site), privateHidden: false };
  let privateHidden = false;
  const used = recentUse(store, agentId);
  const found: { pick: BrowserPick; rank: number }[] = [];
  for (const entry of store.entries.values()) {
    if (keptFromAIs(entry) || entry.supersededBy || entry.workingRule || entry.kind === workingRulesKind || !availableToProvider(entry, site)) continue;
    const body = (await activeMemory(store, entry, now))?.trim();
    if (!body || /[\r\n]/u.test(body) || body.length > 240) continue;
    const text = fold(`${entry.title} ${body}`);
    if (!wanted.every(word => text.includes(word))) continue;
    const pick = await asPick(store, entry, now, site);
    if (pick) found.push({ pick, rank: (pinFor(entry) ? 4e15 : 0) + (used.get(entry.id) ?? 0) * 2 + (entry.addedAt ?? 0) / 1e6 });
    else if (privateMemory(entry, store.privateKinds)) privateHidden = true;
  }
  return { picks: found.sort((a, b) => b.rank - a.rank).slice(0, browserSearchLimit).map(({ pick }) => pick), privateHidden };
}
