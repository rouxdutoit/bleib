import { randomUUID } from './primitives.js';
import type { Entry, Preview } from './domain.js';
import { activeMemory, formatMemory } from './memory.js';
import type { JournalStore } from './journal.js';
import { pickWorkingRules, ruleScopeKey, ruleTopic, workingRulesKind, type RuleAudience, type RuleMeta } from './working-rules.js';
import { ruleFlag } from './rule-flag.js';

export async function putWorkingRule(store: JournalStore, text: string, meta: RuleMeta, now: number, old?: Entry) {
  const id = old?.id ?? randomUUID();
  const title = text.slice(0, 120);
  const kind = workingRulesKind;
  const updated = new Date(now).toISOString();
  const created = new Date(old?.addedAt ?? now).toISOString();
  const sensitive = Boolean((old?.sensitive || ruleFlag(text, Boolean(meta.project))) || store.privateKinds.has(kind));
  return store.putEntry({ id, title, kind, sensitive, workingRule: meta, addedAt: old?.addedAt ?? now,
    version: (old?.version ?? 0) + 1 }, formatMemory(text, { source: { origin: meta.pack ? 'import' : 'user' },
    x_working_rule: meta }, { id, title, kind, sensitive, updated, created }));
}

export async function workingRulesFor(store: JournalStore, now: number, target: RuleAudience, projects: string[], limit?: number, localFile = false, agentId?: string) {
  const latest = new Map<string, { revision: number; edition?: string }>();
  const candidates = [];
  for (const entry of store.entries.values()) {
    const meta = entry.workingRule;
    if (entry.kind !== workingRulesKind || !meta || entry.supersededBy || entry.ownerOnly) continue;
    if (meta.pack) {
      const key = packKey(meta);
      if ((latest.get(key)?.revision ?? 0) <= meta.pack.revision) latest.set(key, meta.pack);
    }
  }
  for (const entry of store.entries.values()) {
    const meta = entry.workingRule;
    if (entry.kind !== workingRulesKind || !meta || entry.supersededBy || entry.ownerOnly || meta.disabled ||
        meta.target !== 'all' && meta.target !== target || meta.project && !projects.includes(ruleScopeKey(meta.project)) ||
        meta.from && meta.from !== agentId) continue;
    if (localFile && (meta.pack || meta.project || entry.sensitive || store.privateKinds.has(workingRulesKind))) continue;
    if (meta.pack) {
      const current = latest.get(packKey(meta));
      if (current?.revision !== meta.pack.revision || current.edition !== meta.pack.edition) continue;
    }
    if (target === 'chat' && (entry.sensitive || store.privateKinds.has(workingRulesKind))) continue;
    const text = (await activeMemory(store, entry, now))?.trim();
    if (text && (!localFile && target !== 'chat' || !ruleFlag(text, false))) candidates.push({ text, meta, item: entry });
  }
  return pickWorkingRules(candidates, target, projects, limit);
}

export function packKey(meta: RuleMeta) {
  const pack = meta.pack!;
  return JSON.stringify([pack.publisher, pack.name, pack.signer, meta.project && ruleScopeKey(meta.project)]);
}

export async function projectWorkingRules(store: JournalStore, now: number, projects: string[], target: RuleAudience, localFile = false, agentId?: string): Promise<Preview> {
  const { picked } = await workingRulesFor(store, now, target, projects, undefined, localFile, agentId);
  return {
    content: picked.map(rule => '- ' + rule.text).join('\n'),
    entries: picked.map(({ item }) => ({ id: item.id, version: item.version })),
    releasedKinds: picked.map(() => workingRulesKind),
    sensitiveKinds: picked.some(rule => rule.item.sensitive || ruleFlag(rule.text, Boolean(rule.meta.project))) ||
      store.privateKinds.has(workingRulesKind) ? [workingRulesKind] : [],
  };
}

export async function workingConflict(store: JournalStore, entry: Entry, text: string, now: number) {
  const meta = entry.workingRule;
  if (!meta?.pack) return false;
  const topic = ruleTopic(text, meta.topic);
  if (!topic) return false;
  const projects = meta.project ? [ruleScopeKey(meta.project)] : [];
  for (const channel of ['coding', 'chat'] as const) {
    const { conflicts } = await workingRulesFor(store, now, channel, projects, Number.MAX_SAFE_INTEGER);
    if (conflicts.some(rule => rule.item.id === entry.id)) return true;
  }
  return false;
}

// The skill folders can be read by more than one tool, so they never carry rules an app sent for itself.
export function sharedRuleContent(store: JournalStore, preview: Preview) {
  const lines = preview.content ? preview.content.split('\n') : [];
  if (lines.length !== preview.entries.length) return '';
  return lines.filter((_, index) => !store.entries.get(preview.entries[index]!.id)?.workingRule?.from).join('\n');
}
