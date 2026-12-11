import { sha256 } from '../../wallet/src/primitives';
import type { Reply } from './messages';

type Scope = { tab: number; href: string; recipient?: string; container?: string };
type Dismissals = { salt: string; entries: { scope: string; digest: string; kinds: string[] }[] };
const limit = 16;
export const restoredDraftKey = (tab: number) => `restored-draft:${tab}`;
const scopeOf = ({ href, recipient, container }: Scope) => {
  const url = new URL(href);
  return JSON.stringify([url.origin, url.pathname, url.search, recipient, container]);
};

async function read(target: Scope) {
  const key = restoredDraftKey(target.tab);
  return (await chrome.storage.session.get(key))[key] as Dismissals | undefined;
}

export async function dismissRestoredDraft(target: Scope, draft: string, kinds: string[]) {
  const saved = await read(target) ?? { salt: crypto.randomUUID(), entries: [] };
  const scope = scopeOf(target);
  const digest = sha256(saved.salt + '\0' + draft);
  const previous = saved.entries.find(entry => entry.scope === scope && entry.digest === digest);
  const entries = saved.entries.filter(entry => entry.scope !== scope || entry.digest !== digest);
  entries.push({ scope, digest, kinds: [...new Set([...previous?.kinds ?? [], ...kinds])] });
  await chrome.storage.session.set({ [restoredDraftKey(target.tab)]: { salt: saved.salt, entries: entries.slice(-limit) } });
}

export async function clearRestoredDraft(target: Scope) {
  const saved = await read(target);
  if (!saved) return;
  const entries = saved.entries.filter(entry => entry.scope !== scopeOf(target));
  if (entries.length !== saved.entries.length) await chrome.storage.session.set({ [restoredDraftKey(target.tab)]: { ...saved, entries } });
}

export async function restoredOffer(target: Scope, draft: string, result: Reply) {
  if (result.state !== 'suggested' || !result.pills) return result;
  const saved = await read(target);
  const digest = saved && sha256(saved.salt + '\0' + draft);
  const previous = saved?.entries.find(entry => entry.scope === scopeOf(target) && entry.digest === digest);
  // Provider-restored text has no trusted typing behind it. Keep Private details out of its offer.
  const pills = result.pills.filter(pill => !pill.privateDetail && !previous?.kinds.includes(pill.kind));
  return pills.length ? { ...result, pills, automatic: false, automaticIndices: undefined } : { state: 'no_match' };
}
