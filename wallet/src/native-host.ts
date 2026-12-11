import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { hybridFileRequired, hybridIdentityRequired, hybridWalletRequired, oldTestBackup, oldTestWallet } from './age.js';
import { browserCommand } from './browser-memory.js';
import { callBrowser, callBrowserOwner } from './daemon.js';
import { UserError } from './domain.js';
import { desktopFile, Keyring } from './keyring.js';
import { browserOwnerRequest } from './owner-commands.js';
import { requirePrivateHome, verifyHome } from './store.js';
import { restoreWithDialogs } from './owner-files.js';

const name = 'dev.bleib.wallet';
const firefoxId = 'bleib@bleib.dev';
const maxFrame = 768 * 1024;
const shellWord = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

export async function installBrowserHost(home: string, browser: string | undefined, id: string | undefined, cli: string, browserProfile?: string) {
  if (browser !== 'chrome' && browser !== 'firefox') throw new UserError('Choose Chrome or Firefox for the local connection.');
  if (!id || (browser === 'chrome' ? !/^[a-p]{32}$/.test(id) : id !== firefoxId)) {
    throw new UserError('Enter the extension ID shown by your browser.');
  }
  if (browserProfile && browser !== 'chrome') throw new UserError('A custom browser directory is available for Chrome only.');
  if (process.platform !== 'linux' && process.platform !== 'darwin') {
    throw new UserError('This wallet installer supports macOS and Linux.');
  }
  await mkdir(home, { recursive: true, mode: 0o700 });
  await requirePrivateHome(home);
  const local = homedir();
  const config = process.platform === 'darwin' ? join(local, 'Library', 'Application Support')
    : resolve(process.env.XDG_CONFIG_HOME || join(local, '.config'));
  const folders = browserProfile ? [resolve(browserProfile)] : browser === 'firefox'
    ? [process.platform === 'darwin' ? join(config, 'Mozilla') : join(local, '.mozilla')]
    : process.platform === 'darwin' ? [join(config, 'Google', 'Chrome'), join(config, 'Google', 'ChromeForTesting'), join(config, 'Chromium')]
      : [join(config, 'google-chrome'), join(config, 'google-chrome-for-testing'), join(config, 'chromium')];
  const hostDir = join(home, 'browser-connection');
  const exe = join(hostDir, browser);
  const caller = browser === 'chrome' ? `chrome-extension://${id}/` : id;
  await mkdir(hostDir, { recursive: true, mode: 0o700 });
  const command = [process.execPath, cli, '--home', home, 'browser-host', caller].map(shellWord).join(' ');
  const resources = process.env.BLEIB_DESKTOP_RESOURCES;
  const environment = resources ? `export BLEIB_DESKTOP_RESOURCES=${shellWord(resources)}\n` : '';
  await writeFile(exe, `#!/bin/sh\n${environment}exec ${command} "$@"\n`, { mode: 0o700 });
  const manifest = {
    name, description: 'Connect bleib to its local wallet', path: exe, type: 'stdio',
    ...(browser === 'chrome' ? { allowed_origins: [caller] } : { allowed_extensions: [caller] }),
  };
  for (const folder of folders) {
    const dir = join(folder, browser === 'firefox' && process.platform === 'linux' ? 'native-messaging-hosts' : 'NativeMessagingHosts');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${name}.json`), JSON.stringify(manifest), { mode: 0o600 });
  }
  return 'The local browser connection is ready.';
}

async function readFrame() {
  let frame: Buffer<ArrayBufferLike> = Buffer.alloc(0);
  for await (const chunk of process.stdin) {
    if (frame.length + chunk.length > maxFrame + 4) return;
    frame = Buffer.concat([frame, chunk as Buffer]);
    if (frame.length < 4) continue;
    const size = frame.readUInt32LE();
    if (!size || size > maxFrame || frame.length > size + 4) return;
    if (frame.length === size + 4) return JSON.parse(frame.subarray(4).toString('utf8')) as unknown;
  }
}

export async function serveBrowserHost(home: string, caller: string | undefined, args: string[]) {
  const valid = caller === firefoxId ? args.length === 2 && args[1] === caller : Boolean(
    caller && /^chrome-extension:\/\/[a-p]{32}\/$/.test(caller) && args.length === 1 && args[0] === caller,
  );
  if (!valid || !caller) throw new UserError('This browser connection is blocked.');
  const frame = await readFrame().catch(() => undefined);
  const request = browserCommand.safeParse(frame);
  const owner = browserOwnerRequest.safeParse(frame);
  let response: unknown = { state: 'invalid' };
  if (request.success) {
    try {
      const command = request.data;
      // Older extension builds must also stop at the explicit-save offer.
      response = await callBrowser(home, command.action === 'propose' ? { ...command, capture: 'offer' } : command, caller);
    } catch (error) {
      response = { state: error instanceof UserError && /^(Start bleib serve|Create a wallet)/.test(error.message)
        ? 'offline' : 'unavailable' };
    }
  }
  if (owner.success) response = await ownerReply(home, caller, owner.data);
  const payload = Buffer.from(JSON.stringify(response));
  const header = Buffer.alloc(4);
  header.writeUInt32LE(payload.length);
  process.stdout.write(Buffer.concat([header, payload]));
}

async function ownerReply(home: string, caller: string, request: ReturnType<typeof browserOwnerRequest.parse>) {
  try {
    if (request.action === 'owner-restore') {
      return { state: await restoreWithDialogs(home, request.language) ? 'owner_ok' : 'cancelled' };
    }
    if (request.action === 'owner-device-unlock') {
      if (process.platform !== 'darwin') return { state: 'denied' };
      await verifyHome(home);
      const passphrase = await new Keyring(home).read('unlock').catch(() => '');
      if (!passphrase) return { state: 'cancelled' };
      const value = await callBrowserOwner(home, caller, { action: 'unlock', passphrase });
      return { state: 'owner_ok', value };
    }
    if (request.action === 'owner') {
      if ('path' in request.command) return { state: 'denied' };
      const value = await callBrowserOwner(home, caller, request.command, request.session);
      return { state: 'owner_ok', value };
    }
    const status = await callBrowserOwner(home, caller, { action: 'owner-status' }, request.session) as { unlocked: boolean };
    if (!status.unlocked) return { state: 'owner_locked' };
    const filenames = { 'export-all': 'bleib.md', 'export-receipts': 'bleib-receipts.json', backup: 'bleib-backup.age' };
    const path = await desktopFile(request.language === 'de' ? 'Datei speichern' : 'Save file', filenames[request.file]).catch(() => '');
    if (!path) return { state: 'cancelled' };
    await callBrowserOwner(home, caller, { action: request.file, path, passphrase: request.passphrase }, request.session);
    return { state: 'owner_ok', value: null };
  } catch (error) {
    return { state: ownerError(error) };
  }
}

export function ownerError(error: unknown) {
  if (!(error instanceof UserError)) return 'unavailable';
  if (/^Start bleib serve|^Create a wallet/.test(error.message)) return 'offline';
  if (/^Unlock/.test(error.message)) return 'owner_locked';
  if (/^Wait/.test(error.message)) return 'wait';
  if (/^The passphrase|^Use a passphrase/.test(error.message)) return 'wrong_passphrase';
  if (/^Choose a (?:new file|file outside)/.test(error.message)) return 'choose_file';
  if (/^Share something/.test(error.message)) return 'share_first';
  if (/^Restore your backup in a new bleib/.test(error.message)) return 'restore_new';
  if (error.message === hybridWalletRequired || error.message === oldTestWallet) return 'wallet_format';
  if (error.message === hybridFileRequired || error.message === hybridIdentityRequired.en ||
      error.message === hybridIdentityRequired.de || error.message === oldTestBackup.en || error.message === oldTestBackup.de ||
      error.message.startsWith('This backup could not be opened')) return 'restore_invalid';
  return 'unavailable';
}
