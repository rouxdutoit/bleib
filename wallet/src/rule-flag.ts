import { inspectDraft } from './draft-secrets.js';

// What a working rule holds that shouldn't travel as it is: a secret, a project's own command, or a reference to a
// place (a link, a path, a host). Kept apart from the rule schemas so the chat page can check a rule without them.
const reference = /(?:https?:\/\/|ssh:\/\/|git@|\b(?:localhost|[\w-]{1,63}\.[a-z]{2,24}|(?:\d{1,3}\.){3}\d{1,3})\b|(?:^|[\s(\x60])(?:[A-Za-z]:[\\/]|[~.]?\/|[\w.-]+\/[\w.-]+))/iu;
export const projectCommand = /(?:^|[\s\x60])(?:npm|pnpm|yarn|bun|make|cargo|gradle|mvn|just|git|docker|pytest|uv|go|dotnet)\s+(?:--?\S+\s+)*(?:run|test|build|check|lint|typecheck|status|compose|verify|package|read-tree)\b|\b(?:pytest|cargo test|make test)\b/iu;
const privateKeyHeader = /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/iu;

export function ruleFlag(text: string, scoped: boolean): 'secret' | 'reference' | 'project' | undefined {
  if (inspectDraft(text).some(item => ['token', 'password', 'key'].includes(item.kind)) ||
      /\b(?:api[_ -]?key|access[_ -]?token|client[_ -]?secret|passphrase|password|passwort)\s*[:=]\s*\S+/iu.test(text) ||
      privateKeyHeader.test(text)) return 'secret';
  if (!scoped && projectCommand.test(text)) return 'project';
  if (reference.test(text) || inspectDraft(text).length) return 'reference';
}
