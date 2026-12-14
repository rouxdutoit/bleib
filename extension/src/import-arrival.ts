import { everydayTemplateSlot } from '../../wallet/src/picker';
import type { MemoryApp } from '../../wallet/src/paste';
import { replyImportMetadata, type parseProviderReply } from '../../wallet/src/provider-reply';
import type { BrowserVault } from './vault-session';

// Use the wallet's own plan and revision. A late reply cannot bypass lock or overwrite an intervening edit.
export async function saveArrival(vault: BrowserVault, provider: MemoryApp, parsed: ReturnType<typeof parseProviderReply>) {
  const wallet = await vault.ready();
  if (!wallet) return undefined;
  const facts = parsed.facts.map(item => item.content);
  const metadata = replyImportMetadata(parsed.facts);
  const allowed = () => vault.activeNow();
  const plan = await wallet.guidedImportPreview(facts, allowed, [], metadata);
  const selection = plan.rows.filter(row => !row.secret && !row.steering && !row.pastQuestion).map(row => {
    const review = row.choiceNeeded || row.conflicts.length || row.metadata?.source === 'inferred' ||
      everydayTemplateSlot(row.content)?.startsWith('people.') || row.sensitive;
    return review ? { index: row.index, review: true } : { index: row.index };
  });
  if (!selection.length) return { saved: 0, review: 0, known: plan.already.length };
  const result = await wallet.saveGuidedImport(provider, facts, selection, plan.revision, allowed, [], metadata);
  // A repeated proposal is already in Review. Only the newly committed rows count as additions.
  const repeated = selection.length - result.kept - result.sensitive;
  return { saved: result.kept, review: result.sensitive, known: plan.already.length + repeated };
}
