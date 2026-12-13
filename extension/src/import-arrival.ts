import { memoryDefaults, placedMemory } from '../../wallet/src/memory-assistance';
import { everydayTemplateSlot } from '../../wallet/src/picker';
import type { GuidedSource } from '../../wallet/src/provider-import';
import { replyImportMetadata, type parseProviderReply } from '../../wallet/src/provider-reply';
import type { BrowserVault } from './vault-session';

// Use the wallet's own plan and revision. A late reply cannot bypass lock or overwrite an intervening edit.
export async function saveArrival(vault: BrowserVault, provider: GuidedSource, parsed: ReturnType<typeof parseProviderReply>) {
  const wallet = await vault.ready();
  if (!wallet) return undefined;
  const facts = parsed.facts.map(item => item.content);
  const metadata = replyImportMetadata(parsed.facts);
  const allowed = () => vault.activeNow();
  const plan = await wallet.guidedImportPreview(facts, allowed, [], metadata);
  const selection = plan.rows.filter(row => {
    if (row.choiceNeeded || row.conflicts.length || row.secret || row.steering || row.pastQuestion || row.metadata?.source === 'inferred') return false;
    if (everydayTemplateSlot(row.content)?.startsWith('people.')) return false;
    // The wallet also marks unclassified sentences Private. Preserve those ordinary memories
    // under that protection, but never silently accept an explicit privacy or sensitivity signal.
    return !row.sensitive || !row.metadata?.sensitive && !placedMemory(row.content) && !memoryDefaults(row.content).sensitive;
  }).map(({ index }) => ({ index }));
  const saved = selection.length ? (await wallet.saveGuidedImport(provider, facts, selection,
    plan.revision, allowed, [], metadata)).kept : 0;
  return { count: facts.length, saved, added: selection.map(item => item.index) };
}
