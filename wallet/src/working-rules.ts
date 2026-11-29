import * as z from 'zod';
import { inspectDraft } from './draft-secrets.js';
import { byteLength, sha256 } from './primitives.js';

export const workingRulesKind = 'working-rules' as const;
export const ruleFileLimit = 24_576;
export const rulesDeliveryLimit = 1800;
const maxRules = 120;
const bounded = (limit: number) => z.string().trim().min(1).max(limit).regex(/^[^\p{Cc}\p{Cf}<>]+$/u);
const topic = z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/u);
const digest = z.string().regex(/^[0-9a-f]{64}$/u);
export const ruleScope = z.strictObject({ kind: z.enum(['folder', 'remote', 'workspace']), value: bounded(350) });
export const ruleFields = z.strictObject({ target: z.enum(['all', 'coding', 'chat']), project: ruleScope.optional(), topic: topic.optional() });
const origin = z.strictObject({ name: bounded(100), publisher: bounded(100), revision: z.int().positive(),
  signer: digest.optional(), edition: digest.optional() });
// `from` names the connected app that sent the rule; only that app receives it until the owner edits it.
export const ruleMeta = ruleFields.extend({ pack: origin.optional(), disabled: z.literal(true).optional(), from: bounded(100).optional() });
const packSchema = z.strictObject({
  format: z.literal('bleib-rules'), version: z.literal(1), ...origin.omit({ signer: true, edition: true }).shape,
  project: ruleScope.optional(),
  rules: z.array(ruleFields.partial({ target: true }).extend({ text: bounded(500) })).min(1).max(maxRules),
  signature: z.strictObject({ key: z.base64url().length(43), value: z.base64url().length(86) }).optional(),
});
export type RuleMeta = z.infer<typeof ruleMeta>;
export type RuleScope = z.infer<typeof ruleScope>;
export type RuleFields = z.infer<typeof ruleFields>;
export type RuleRow = { text: string; meta: RuleMeta; flag?: 'secret' | 'reference' | 'project' };
export type WorkingRule<T> = { text: string; meta: RuleMeta; item: T };
const canonicalText = (text: string) => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ');
const reference = /(?:https?:\/\/|ssh:\/\/|git@|\b(?:localhost|[\w-]{1,63}\.[a-z]{2,24}|(?:\d{1,3}\.){3}\d{1,3})\b|(?:^|[\s(\x60])(?:[A-Za-z]:[\\/]|[~.]?\/|[\w.-]+\/[\w.-]+))/iu;
const command = /(?:^|[\s\x60])(?:npm|pnpm|yarn|bun|make|cargo|gradle|mvn|just|git|docker|pytest|uv|go|dotnet)\s+(?:--?\S+\s+)*(?:run|test|build|check|lint|typecheck|status|compose|verify|package|read-tree)\b|\b(?:pytest|cargo test|make test)\b/iu;
const markers = /<!--\s*bleib:(?:start|end)\b/iu;
const privateKeyHeader = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/iu;
const secretBlock = /-----BEGIN ([A-Z ]*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?(?:-----END \1-----|$)/giu;

export function normalizeRuleScope(project: RuleScope): RuleScope {
  const value = project.value.normalize('NFC').trim();
  if (ruleFlag(value.normalize('NFKC'), true) === 'secret') throw new Error('Remove secrets from the project scope.');
  if (project.kind === 'workspace') {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _.:-]{0,99}$/u.test(value)) throw new Error('Use a workspace name without a path.');
    return { ...project, value };
  }
  if (project.kind === 'folder') {
    const path = value.replaceAll('\\', '/').replace(/\/+$/u, '');
    if (!/^(?:\/|[a-z]:\/).+/iu.test(path) || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(path)) {
      throw new Error('Enter an absolute project folder.');
    }
    return { ...project, value: path.replace(/^[A-Z]:/u, prefix => prefix.toLowerCase()) };
  }
  const scp = /^git@([a-z0-9.-]+):([^?#]+)$/iu.exec(value);
  const url = scp ? new URL('ssh://' + scp[1] + '/' + scp[2]) : new URL(value.includes('://') ? value : 'https://' + value);
  if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) || url.password || url.search || url.hash ||
      (url.username && !(url.protocol === 'ssh:' && url.username === 'git')) || !url.hostname.includes('.') || url.port) {
    throw new Error('Enter a Git remote without credentials, port or query.');
  }
  const path = url.pathname.replace(/\/+$/u, '').replace(/\.git$/u, '');
  if (!/^\/[\w.-]+(?:\/[\w.-]+)+$/u.test(path)) throw new Error('Enter a repository Git remote.');
  return { ...project, value: url.hostname + path };
}

export function ruleScopeKey(project: RuleScope) {
  const item = normalizeRuleScope(project);
  return sha256(item.kind + '\0' + item.value);
}

export function ruleFlag(text: string, scoped: boolean): RuleRow['flag'] {
  if (inspectDraft(text).some(item => ['token', 'password', 'key'].includes(item.kind)) ||
      /\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|passphrase|password|passwort)\s*[:=]\s*\S+/iu.test(text) ||
      privateKeyHeader.test(text)) return 'secret';
  if (!scoped && command.test(text)) return 'project';
  if (reference.test(text) || inspectDraft(text).length) return 'reference';
}

export function cleanRule(text: string) {
  return bounded(500).parse(text.normalize('NFC').replace(/\s+/gu, ' '));
}

export function parsePersonalRule(text: string, input: RuleFields) {
  const meta = ruleFields.parse(input);
  const clean = cleanRule(text);
  if (markers.test(text) || /[\p{Cf}\u0000-\u0008]/u.test(text) || ruleFlag(text, Boolean(meta.project)) === 'secret') {
    throw new Error('Remove the secret or file marker before saving this rule.');
  }
  return { text: clean, meta: { ...meta, project: meta.project && normalizeRuleScope(meta.project) } };
}

function lineFacts(input: string) {
  const lines: string[] = [];
  let fenced = false;
  let heading = '';
  const visible = input.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*\r?\n/u, '')
    .replace(/<!--\s*bleib:start(?: inline)?\s*-->[\s\S]*?<!--\s*bleib:end\s*-->/giu, '')
    .replace(secretBlock, '-----BEGIN PRIVATE KEY-----');
  for (const line of visible.split(/\r?\n/u)) {
    if (/^\s*(?:```|~~~)/u.test(line)) { fenced = !fenced; continue; }
    const section = /^\s*#{1,6}\s+(.+)/u.exec(line);
    if (section && !fenced) { heading = section[1]!; continue; }
    const text = line.trim().replace(/^(?:[-*+] |\d+[.)] |> )/u, '');
    if (!text || text.startsWith('|') || /^[-*_]{3,}$/u.test(text) || fenced && !command.test(text) && ruleFlag(text, false) !== 'secret') continue;
    if (heading && /^(?:use|prefer|avoid|always|never|run|keep|write|do)\b/iu.test(text) && /^(?:design|copy|tone|testing|stil|sprache)$/iu.test(heading)) {
      lines.push(heading + ': ' + text);
    } else {
      lines.push(text);
    }
  }
  return lines;
}

const encoder = new TextEncoder();
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort()
    .map(key => JSON.stringify(key) + ':' + canonical((value as Record<string, unknown>)[key])).join(',') + '}';
  return JSON.stringify(value);
}

async function parsePack(text: string): Promise<RuleRow[]> {
  const original: unknown = JSON.parse(text);
  const { name, publisher, revision, project, signature, rules } = packSchema.parse(original);
  if (ruleFlag(name, true) === 'secret' || ruleFlag(publisher, true) === 'secret') throw new Error('Remove secrets from the pack details.');
  const unsigned = { ...original as Record<string, unknown> };
  delete unsigned.signature;
  const payload = canonical(unsigned);
  const edition = sha256(payload);
  let signer: string | undefined;
  if (signature) {
    const key = await crypto.subtle.importKey('raw', decode(signature.key), 'Ed25519', false, ['verify']);
    if (!await crypto.subtle.verify('Ed25519', key, decode(signature.value), encoder.encode(payload))) {
      throw new Error('The rule pack signature is invalid.');
    }
    signer = sha256(signature.key);
  }
  const shared = project && normalizeRuleScope(project);
  return rules.map(({ text, project, ...fields }) => {
    const own = project && normalizeRuleScope(project);
    if (own && shared && ruleScopeKey(own) !== ruleScopeKey(shared)) throw new Error('A rule must stay within its pack project.');
    return row(text, { target: fields.target ?? 'all', topic: fields.topic, project: own ?? shared,
      pack: { name, publisher, revision, signer, edition } });
  });
}

function row(text: string, meta: RuleMeta): RuleRow {
  const flag = ruleFlag(text, Boolean(meta.project));
  return { text: flag === 'secret' ? '' : cleanRule(text), flag, meta };
}

export function isRuleFile(name: string) {
  return /^(?:CLAUDE\.md|AGENTS\.md|GEMINI\.md|SKILL\.md|\.cursorrules|[\w.-]{1,100}\.mdc|bleib-rules\.(?:json|md))$/iu.test(name);
}

export async function importRuleRows(name: string, text: string, project?: RuleScope) {
  if (!isRuleFile(name) || byteLength(text) > ruleFileLimit) throw new Error('Choose a supported rules file up to 24 KiB.');
  if (/^bleib-rules\.json$/iu.test(name)) return parsePack(text);
  const scope = project && normalizeRuleScope(project);
  const pack = /^bleib-rules\.md$/iu.test(name) ? /^# ([^\r\n]+)\r?\nPublisher: ([^\r\n]+)\r?\nVersion: (\d+)\r?\n/u.exec(text) : undefined;
  if (/^bleib-rules\.md$/iu.test(name) && !pack) throw new Error('The rule pack needs a name, publisher and version.');
  const provenance = pack && origin.parse({ name: pack[1], publisher: pack[2], revision: Number(pack[3]), edition: sha256(text) });
  if (provenance && [provenance.name, provenance.publisher].some(value => ruleFlag(value, true) === 'secret')) throw new Error('Remove secrets from the pack details.');
  if (pack) text = text.slice(pack[0].length);
  return [...new Set(lineFacts(text))].slice(0, maxRules).flatMap(text => {
    if (ruleFlag(text, Boolean(scope)) === 'secret') return [{ text: '', meta: { target: 'coding' }, flag: 'secret' } satisfies RuleRow];
    if (text.length > 500 || /[<>\p{Cc}\p{Cf}]/u.test(text)) return [];
    return [row(text, { target: pack ? 'all' : 'coding', project: scope, pack: provenance || undefined })];
  });
}

export function ruleTopic(text: string, explicit?: string) {
  return explicit ?? /^([a-z][a-z -]{1,32}):/u.exec(canonicalText(text))?.[1]?.replace(/ /gu, '-');
}

export type RuleAudience = 'coding' | 'chat' | 'desktop';

export function pickWorkingRules<T>(rules: WorkingRule<T>[], target: RuleAudience, projects: readonly string[] = [], limit = rulesDeliveryLimit) {
  const eligible = rules.filter(({ text, meta }) => !meta.disabled && (meta.target === 'all' || meta.target === target) &&
    (!meta.project || projects.includes(ruleScopeKey(meta.project))) && ruleFlag(text, Boolean(meta.project)) !== 'secret');
  const personal = new Set(eligible.filter(({ meta }) => !meta.pack).map(({ text, meta }) => ruleTopic(text, meta.topic)).filter(Boolean));
  const picked: WorkingRule<T>[] = [];
  const conflicts: WorkingRule<T>[] = [];
  const unique = new Set<string>();
  let size = 0;
  for (const rule of eligible.sort((a, b) => Number(Boolean(a.meta.pack)) - Number(Boolean(b.meta.pack)))) {
    const { text, meta } = rule;
    const key = canonicalText(text);
    if (unique.has(key)) continue;
    if (meta.pack && personal.has(ruleTopic(text, meta.topic))) { conflicts.push(rule); continue; }
    const bytes = byteLength(text) + 3;
    if (size + bytes > limit || picked.length >= 16) continue;
    size += bytes;
    unique.add(key);
    picked.push(rule);
  }
  return { picked, conflicts };
}

// A rule offered at the message box must fit the task (journey loop 4 P2-15): "When I ask for code, always use
// TypeScript." belongs on "Write a function that…", never on a cover letter. A rule about code, or one whose "when I
// ask for…" names code, fits only a coding task; one whose condition names another subject needs that subject in the
// task; any other rule fits every task bleib adds rules to.
const codeTopic = /\b(?:code|coding|coder|program\w*|typescript|javascript|python|rust|golang|java|kotlin|swift|php|ruby|sql|regex\w*|css|html|apis?|bugs?|debug\w*|refactor\w*|repos?|repositor\w*|commits?|compil\w*|snippets?|functions?|bash|shell|terminal|frontend|backend|programmier\w*|quellcode|funktion\w*)\b|```|[{};]\s*$/imu;
const conditionClause = /^(?:when(?:ever)?|if|wenn|sobald|falls)\s+(?:i|you|ich|du)\b([^,;:.!?]{2,80}),/iu;
const conditionFiller = /^(?:i|you|ich|du|me|mich|mir|ask|asking|asks|need|want|write|am|are|work|working|for|about|to|with|a|an|the|some|any|nach|um|über|für|frage|fragst|brauche|will|möchte|schreibe|arbeite|bin|eine?n?|der|die|das|etwas)$/iu;

export function ruleFitsTask(rule: string, task: string) {
  const condition = conditionClause.exec(rule.normalize('NFKC').trim())?.[1];
  const subject = condition ?? rule;
  if (codeTopic.test(subject)) return codeTopic.test(task);
  if (!condition) return true;
  const stems = condition.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 2 && !conditionFiller.test(word))
    .map(word => word.slice(0, Math.max(4, word.length - 2)));
  if (!stems.length) return true;
  const words = task.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return stems.some(stem => words.some(word => word.startsWith(stem)));
}
