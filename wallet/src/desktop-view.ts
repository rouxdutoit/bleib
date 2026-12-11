import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { callOwner } from './daemon.js';
import { UserError } from './domain.js';
import { desktopFile, desktopPassphrase, Keyring } from './keyring.js';
import { openBrowser } from './open-browser.js';
import { ownerCommand } from './owner-commands.js';
import { ownerError } from './native-host.js';
import { ownerLanguage, saveRecoveryKitFile } from './owner-files.js';

const language = z.enum(['en', 'de']);
const request = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('owner'), command: ownerCommand }),
  z.strictObject({ action: z.literal('owner-file'), file: z.enum(['export-all', 'export-receipts', 'backup']), language }),
  z.strictObject({ action: z.literal('native-unlock') }),
  z.strictObject({ action: z.literal('show-kit') }),
  z.strictObject({ action: z.literal('export-settings'), site: z.enum(['chatgpt', 'claude', 'gemini']) }),
  z.strictObject({ action: z.literal('memory-settings'), site: z.enum(['chatgpt', 'claude', 'gemini']) }),
]);
const filenames = { 'export-all': 'bleib.md', 'export-receipts': 'bleib-receipts.json', backup: 'bleib-backup.age' };
const settings = {
  chatgpt: 'https://chatgpt.com/#settings/Personalization',
  claude: 'https://claude.ai/settings/personalization',
  gemini: 'https://gemini.google.com/personalization-settings',
};

const exports = {
  chatgpt: 'https://chatgpt.com/#settings/DataControls',
  claude: 'https://claude.ai/settings/privacy',
  gemini: 'https://takeout.google.com/',
};

async function presence(home: string) {
  const remembered = process.platform === 'darwin' ? await new Keyring(home).read('unlock').catch(() => '') : '';
  return remembered || await desktopPassphrase();
}

async function desktopRequest(home: string, input: z.infer<typeof request>) {
  if (input.action === 'owner') return callOwner(home, input.command);
  if (input.action === 'memory-settings') { openBrowser(settings[input.site]); return; }
  if (input.action === 'export-settings') { openBrowser(exports[input.site]); return; }
  if (input.action === 'native-unlock') {
    const passphrase = await presence(home).catch(() => '');
    if (!passphrase) return { cancelled: true };
    return callOwner(home, { action: 'unlock', passphrase });
  }
  if (input.action === 'show-kit') {
    const passphrase = await presence(home).catch(() => '');
    if (!passphrase) return { cancelled: true };
    const language = await ownerLanguage(home) ?? (/^de/i.test(process.env.LANG || '') ? 'de' : 'en');
    const kit = await callOwner(home, { action: 'recovery-kit', passphrase, language }) as string;
    return await saveRecoveryKitFile(home, kit, language) ? undefined : { cancelled: true };
  }
  const path = await desktopFile(input.language === 'de' ? 'Datei speichern' : 'Save file', filenames[input.file]).catch(() => '');
  if (!path) return { cancelled: true };
  const passphrase = await presence(home).catch(() => '');
  if (!passphrase) return { cancelled: true };
  return callOwner(home, { action: input.file, passphrase, path });
}

const desktopUnavailable = () => new UserError('The bleib desktop app isn’t available yet; open bleib in the browser extension.');

function desktopResourcePath() {
  const resources = process.env.BLEIB_DESKTOP_RESOURCES;
  if (!resources || !isAbsolute(resources)) throw desktopUnavailable();
  return resources;
}

export async function checkDesktopResources() {
  const resources = desktopResourcePath();
  const files = ['owner/owner.html', 'owner/owner.js', 'owner/design.css', process.platform === 'darwin' ? 'bleib-owner' : 'owner.py'];
  const present = await Promise.all(files.map(file => stat(join(resources, file)).then(info => info.isFile(), () => false)));
  if (present.some(found => !found)) throw desktopUnavailable();
}

export async function desktopView(home: string) {
  const resources = desktopResourcePath();
  const page = join(resources, 'owner', 'owner.html');
  const child = process.platform === 'darwin'
    ? spawn(join(resources, 'bleib-owner'), [page], { stdio: ['pipe', 'pipe', 'ignore'] })
    : spawn('/usr/bin/python3', ['-I', join(resources, 'owner.py'), page], { stdio: ['pipe', 'pipe', 'ignore'] });
  child.stdin.on('error', () => {});
  const lines = createInterface({ input: child.stdout });
  const closed = new Promise<void>((resolve, reject) => {
    child.once('error', () => reject(new UserError('The bleib window could not open.')));
    child.once('close', code => code === 0 ? resolve() : reject(new UserError('The bleib window could not open.')));
  });
  void closed.catch(() => {});
  const packet = z.strictObject({ id: z.number().int().nonnegative(), data: request });
  try {
    for await (const line of lines) {
      if (Buffer.byteLength(line) > 768 * 1024) continue;
      const parsed = packet.safeParse(JSON.parse(line) as unknown);
      if (!parsed.success) continue;
      const { id, data } = parsed.data;
      let reply: { state: string; value?: unknown };
      try {
        const value = await desktopRequest(home, data);
        reply = value && typeof value === 'object' && 'cancelled' in value ? { state: 'cancelled' } : { state: 'owner_ok', value };
      } catch (error) {
        reply = { state: ownerError(error) };
      }
      child.stdin.write(JSON.stringify({ id, ...reply }) + '\n');
    }
    await closed;
  } finally {
    lines.close();
    child.stdin.end();
    if (child.exitCode === null) child.kill();
  }
}
