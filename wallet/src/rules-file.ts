import { constants } from 'node:fs';
import { lstat, mkdir, open, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { CodingClient } from './mcp-protocol.js';
import { UserError } from './domain.js';
import { rulesDeliveryLimit } from './working-rules.js';

const maxFile = 256 * 1024;
const cursorHeader = '---\nalwaysApply: true\n---\n';
const marker = /<!--\s*bleib:(?:start|end)\b/giu;
const block = /(^|\n)(<!-- bleib:start( inline)? -->\r?\n[\s\S]*?^<!-- bleib:end -->)(\r?\n|$)/mu;
const paths: Record<CodingClient, [string, string]> = {
  'claude-code': ['.claude/CLAUDE.md', 'CLAUDE.md'],
  codex: ['.codex/AGENTS.md', 'AGENTS.md'],
  cursor: ['.cursor/rules/bleib.mdc', '.cursor/rules/bleib.mdc'],
  gemini: ['.gemini/GEMINI.md', 'GEMINI.md'],
};

export function ruleFilePath(client: CodingClient, home: string, project?: string) {
  return join(project ?? home, paths[client][project ? 1 : 0]);
}

export function replaceRuleBlock(original: string, rules: string | undefined, freshCursor = false) {
  const mentions = [...original.matchAll(marker)];
  const match = block.exec(original);
  if (mentions.length !== (match ? 2 : 0) || (match?.[3] && !match[1])) throw new UserError('Repair the existing bleib markers before changing this file.');
  if (rules && (/<!--|[\u0000-\u0008\u001b\p{Cf}]/u.test(rules) || !rules.split('\n').every(line => line.startsWith('- ')))) {
    throw new UserError('The approved rules could not be written safely.');
  }
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const format = (inline: boolean) =>
    ['<!-- bleib:start' + (inline ? ' inline' : '') + ' -->', rules!.replaceAll('\n', newline), '<!-- bleib:end -->', ''].join(newline);
  if (match) {
    const left = match.index + match[1]!.length;
    const right = match.index + match[0].length;
    const before = original.slice(0, left);
    const inlinePrefix = match[3] ? (before.endsWith('\r\n') ? 2 : 1) : 0;
    return rules ? before + format(Boolean(match[3])) + original.slice(right)
      : before.slice(0, before.length - inlinePrefix) + original.slice(right);
  }
  if (!rules) return original;
  const before = freshCursor ? cursorHeader : original;
  const inline = before.length > 0 && !before.endsWith('\n');
  return before + (inline ? newline : '') + format(inline);
}

export async function readRuleFile(file: string, limit = maxFile) {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return undefined;
    throw new UserError('Choose a regular file.');
  });
  if (!handle) return undefined;
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > limit || (process.getuid && stat.uid !== process.getuid())) throw new UserError('Choose a small file you own.');
    const bytes = Buffer.alloc(limit + 1);
    let length = 0;
    while (length <= limit) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > limit) throw new UserError('Choose a smaller file.');
    // Preserve the BOM as well as line endings and every byte outside the marked block.
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length)), mode: stat.mode & 0o777 };
  } finally { await handle.close(); }
}

export async function writeRuleFile(path: string, before: Awaited<ReturnType<typeof readRuleFile>>, text: string) {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (await realpath(directory) !== directory) throw new UserError('The rules folder must be a regular local directory.');
  const lock = join(directory, '.' + basename(path) + '.bleib-lock');
  const lease = await open(lock, 'wx', 0o600);
  const temp = join(directory, '.' + randomUUID() + '.bleib');
  try {
    const existing = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return undefined;
      throw error;
    });
    const matches = async () => (await readRuleFile(path))?.text === before?.text;
    if (existing && !existing.isFile() || !await matches()) throw new UserError('The file changed. Review the diff again.');
    await writeFile(temp, text, { flag: 'wx', mode: before?.mode ?? 0o600 });
    if (!await matches()) throw new UserError('The file changed. Review the diff again.');
    await rename(temp, path);
  } finally {
    await lease.close();
    await Promise.all([unlink(lock), unlink(temp).catch(() => {})]);
  }
}

// Plans to take bleib's marked block out of a rule file, leaving every byte of the person's text. A bleib.mdc
// left with only the header bleib wrote goes whole. undefined when the file has no bleib block.
export async function planRuleBlockRemoval(path: string, shown: string) {
  const before = await readRuleFile(path).catch(() => { throw new UserError(`bleib can’t read ${shown}, so fix it or move it aside and try again.`); });
  if (!before) return undefined;
  let after: string;
  try { after = replaceRuleBlock(before.text, undefined); }
  catch { throw new UserError(`Repair the bleib markers in ${shown}, then run this command again.`); }
  if (after === before.text) return undefined;
  const whole = basename(path) === 'bleib.mdc' && (after === cursorHeader || after === cursorHeader.replaceAll('\n', '\r\n'));
  return {
    file: shown,
    apply: async () => {
      if (!whole) return writeRuleFile(path, before, after);
      if ((await readRuleFile(path))?.text !== before.text) throw new UserError('The file changed. Review the diff again.');
      await unlink(path);
    },
  };
}

export async function syncManagedRuleFile(client: CodingClient, home: string, content: string) {
  if (Buffer.byteLength(content) > rulesDeliveryLimit) throw new UserError('Use a shorter set of rules.');
  const file = ruleFilePath(client, await realpath(home));
  const before = await readRuleFile(file);
  const original = before?.text ?? '';
  const updated = replaceRuleBlock(original, content || undefined, !before && client === 'cursor');
  if (updated === original) return 'unchanged';
  await writeRuleFile(file, before, updated);
  return 'written';
}

function safeLine(text: string) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, '');
}

export function managedDiff(before: string, after: string) {
  const lines = (value: string) => (block.exec(value)?.[2] ?? '').split(/\r?\n/u).filter(Boolean).map(safeLine);
  return [...lines(before).map(line => '- ' + line), ...lines(after).map(line => '+ ' + line)].join('\n');
}
