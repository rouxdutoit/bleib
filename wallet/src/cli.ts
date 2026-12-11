#!/usr/bin/env node
import { desktopDialog } from './keyring.js';
import { disconnectMcp, installMcp, uninstallMcp } from './mcp-install.js';
import { alreadyConnected, connectInstructions, disconnectMessage, uninstallMessage } from './connect-copy.js';
import { terminalLanguage } from './extension-places.js';
import { runDoctor } from './doctor.js';
import { desktop } from './desktop.js';
import { checkDesktopResources } from './desktop-view.js';
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { readArguments } from './cli-arguments.js';
import { callOwner, startDaemon } from './daemon.js';
import { credentialPattern, UserError, type Receipt } from './domain.js';
import { serveStdio } from './mcp.js';
import { clientConfigLocation, clientName, setupSnippet } from './setup.js';
import { prepareKit } from './store.js';
import { installBrowserHost, serveBrowserHost } from './native-host.js';
import { readRecoveryKitFile, restoreBackupFile } from './owner-files.js';
import { importWorkingRules, syncWorkingRules } from './working-rule-cli.js';

const help = `bleib — a local wallet for what you share with your AI

Usage: bleib [--home <directory>] <command>

  init --recovery-kit <file>            Set up a wallet and save a recovery kit
  serve [--idle-minutes <minutes>]       Run the wallet locally (default 15 minutes)
  unlock                                Unlock with a passphrase
  lock                                  Lock now
  recover <kit-file>                    Set a new passphrase from your recovery kit
  import openclaw|hermes <workspace>      Import workspace notes
  pair <agent> --destination <place> [--model <name>]
                                        Create a one-time pairing code
  connect <client> [--browser chrome|edge|firefox] [--extension-id <id>] [--rotate-key]
                                        Connect an AI app to the browser extension
                                        Add --show-code to see the code of an app
                                        that is already connected
                                        Add --learn-rules to install an opt-in prompt hook
                                        Edge requires --extension-id <id>
  connect                               Redeem a pairing code for an agent credential
  disconnect <client> [--browser chrome|edge|firefox]
                                        Remove bleib, its prompt hook, rules and skill
                                        from an AI app
  doctor                                Check bleib and your AI apps without changing anything
  uninstall                             Remove bleib's connector and browser registration
                                        after disconnecting every app
  sync <client> [--project <path>] [--remove] [--browser chrome|edge|firefox]
                                        Review and update a local working rules file
                                        and the bleib-rules skill
  import-rules <file>|--skills [--project <path>] [--browser chrome|edge|firefox]
                                        Review a rules file, SKILL.md or skill zip in the
                                        browser wallet. --skills reads the skill folders
  setup <client> [--paired]             Print a client config. Enter a credential with --paired
  ui                                    Open the desktop app
  restore <backup-file> <kit-file>       Restore an encrypted backup in a new bleib
  browser-install chrome|firefox <id> [--browser-profile <directory>]
                                        Register the local browser connection
  revoke <agent-or-permission-id>        Revoke access
  summary                               See what your AI saw this week
  receipts [receipt-id]                 List receipts or open one
  verify-receipts                       Verify the receipt chain on disk
  export-receipts [receipt-id]          Export disclosure records as JSON
  mcp                                   Start the paired stdio connection
  --version                             Show which bleib is installed

Places: local, provider:<name>, third-party:<name>
`;

async function prompt<T>(action: (ask: (label: string) => Promise<string>) => Promise<T>) {
  const sink = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const interactive = Boolean(process.stdin.isTTY);
  const reader = createInterface({ input: process.stdin, output: sink, terminal: interactive });
  const lines = reader[Symbol.asyncIterator]();
  try {
    return await action(async label => {
      process.stderr.write(label);
      const result = interactive ? { value: await reader.question(''), done: false } : await lines.next();
      process.stderr.write('\n');
      if (result.done) throw new UserError('Input ended before setup was complete.');
      return result.value;
    });
  } finally {
    reader.close();
  }
}

async function newPassphrase(ask: (label: string) => Promise<string>) {
  const passphrase = await ask('Choose a passphrase (at least 12 characters): ');
  if (passphrase !== await ask('Repeat your passphrase: ')) throw new UserError('The passphrases did not match.');
  return passphrase;
}

function settings(home: string, credential: string) {
  return { stdio: { type: 'stdio', command: 'bleib', args: ['mcp'], env: { BLEIB_HOME: home, BLEIB_AGENT_TOKEN: credential } } };
}

async function packageVersion() {
  const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  return version;
}

async function main(argv: string[]) {
  const { values, positionals } = readArguments(argv);
  const [command, first, second] = positionals;
  if (values.version) return console.log(`bleib ${await packageVersion()}`);
  if (values.help || !command) return console.log(help);
  const directory = resolve(values.home ?? process.env.BLEIB_HOME ?? join(homedir(), '.bleib'));
  const home = await realpath(directory).catch(() => directory);
  switch (command) {
    case 'init': {
      if (!values['recovery-kit']) throw new UserError('Choose a separate recovery file with --recovery-kit.');
      const kit = resolve(values['recovery-kit']);
      const setup = await prepareKit(home, kit);
      console.log(`Recovery kit saved to ${kit}. Save a separate copy now.`);
      await prompt(async ask => {
        const word = await ask('Type the confirmation word from the kit: ');
        await setup.confirm(word, await newPassphrase(ask));
      });
      console.log('Wallet created. Start bleib serve, then run bleib unlock.');
      break;
    }
    case 'serve': {
      const idle = Number(values['idle-minutes'] ?? '15');
      if (!Number.isFinite(idle) || idle <= 0 || idle > 1440) throw new UserError('Set an idle time above zero and at most 1,440 minutes.');
      const daemon = await startDaemon(home, { idleMs: Math.max(1, Math.round(idle * 60_000)), localOnly: true });
      console.log('Wallet available on this device · locked');
      const stop = () => { void daemon.close().then(() => { process.exitCode = 0; }); };
      process.once('SIGINT', stop);
      process.once('SIGTERM', stop);
      break;
    }
    case 'unlock':
      await prompt(async ask => { await callOwner(home, { action: 'unlock', passphrase: await ask('Passphrase: ') }); });
      console.log('Wallet unlocked.');
      break;
    case 'lock':
      await callOwner(home, { action: 'lock' });
      console.log('Wallet locked.');
      break;
    case 'recover': {
      if (!first) throw new UserError('Usage: bleib recover <kit-file>');
      const identity = await readRecoveryKitFile(resolve(first));
      await prompt(async ask => { await callOwner(home, { action: 'recover', identity, passphrase: await newPassphrase(ask) }); });
      console.log('Passphrase reset. Run bleib unlock to open the wallet.');
      break;
    }
    case 'import': {
      if ((first !== 'openclaw' && first !== 'hermes') || !second) throw new UserError('Usage: bleib import openclaw|hermes <workspace>');
      const report = await callOwner(home, { action: 'import', dialect: first, path: resolve(second) }) as { imported: number; skipped: number };
      console.log(`Imported ${report.imported} notes. ${report.skipped} already in the wallet.`);
      break;
    }
    case 'pair': {
      if (!first || !values.destination) throw new UserError('Usage: bleib pair <agent> --destination <place> [--model <name>]');
      if (values['via-proxy'] !== undefined) throw new UserError('The model proxy needs an authenticated transport. Use a local app connection instead.');
      const result = await prompt(async ask => callOwner(home, {
        action: 'pair', name: first, destination: values.destination!, model: values.model, passphrase: await ask('Passphrase: '),
      })) as { code: string; expiresInMinutes: number };
      console.log(`Pairing code (one use, ${result.expiresInMinutes} minutes): ${result.code}\nRun bleib connect with the same wallet home to redeem it.`);
      console.log(JSON.stringify(settings(home, '<credential from bleib connect>'), null, 2));
      break;
    }
    case 'connect': {
      if (first) {
        const { client, code, change, replacedKey, alreadyConnected: repeat, hookAdded } = await installMcp(first, { browser: values.browser,
          extensionId: values['extension-id'], profile: values['browser-profile'], rotate: values['rotate-key'], learnRules: values['learn-rules'] });
        // The code is the app's long-term key, so a repeat run doesn't print it again unless asked to.
        if (repeat && !values['show-code']) {
          process.stderr.write(alreadyConnected(terminalLanguage(), client, hookAdded));
          break;
        }
        // The instructions go to standard error, so standard output carries the code alone.
        const words = connectInstructions(terminalLanguage(), client, change, replacedKey);
        process.stderr.write(words.before);
        console.log(code);
        process.stderr.write(words.after);
        break;
      }
      const code = await prompt(async ask => (await ask('Pairing code: ')).trim());
      const result = await callOwner(home, { action: 'redeem', code }) as { credential: string };
      console.log(JSON.stringify(settings(home, result.credential), null, 2));
      break;
    }
    case 'disconnect': {
      const result = await disconnectMcp(first, values.browser);
      const browser = values.browser === 'edge' || values.browser === 'firefox' ? values.browser : 'chrome';
      console.log(disconnectMessage(terminalLanguage(), result.client, result, browser));
      break;
    }
    case 'uninstall':
      process.stdout.write(uninstallMessage(terminalLanguage(), await uninstallMcp()));
      break;
    case 'doctor': {
      const { lines, needsCheck } = await runDoctor({ home, version: await packageVersion() });
      console.log(lines.join('\n'));
      if (needsCheck) process.exitCode = 1;
      break;
    }
    case 'sync':
      await prompt(ask => syncWorkingRules(first, values, ask));
      break;
    case 'import-rules':
      await importWorkingRules(first, values);
      break;
    case 'setup': {
      const client = clientName(first);
      const credential = values.paired ? await prompt(ask => ask('Agent credential: ')) : '<credential from bleib connect>';
      if (values.paired && !credentialPattern.test(credential)) throw new UserError('Enter the credential from bleib connect.');
      const location = await clientConfigLocation(client, homedir());
      const snippet = setupSnippet(client, home, credential, process.execPath, await realpath(process.argv[1]!));
      process.stderr.write(`Merge the bleib entry into ${location}. Keep your other entries and store the credential privately.\n`);
      console.log(snippet);
      break;
    }
    case 'restore':
      if (!first || !second) throw new UserError('Usage: bleib restore <backup-file> <kit-file>');
      await prompt(async ask => restoreBackupFile(home, resolve(first), resolve(second), await newPassphrase(ask)));
      console.log('Your bleib was restored.');
      break;
    case 'ui':
    case 'desktop':
      if (command === 'ui') await checkDesktopResources();
      try {
        await desktop(home, await realpath(process.argv[1]!), values.background);
      } catch (error) {
        const message = error instanceof UserError ? error.message : 'bleib could not open your wallet.';
        await desktopDialog(['--error', '--title', 'bleib', '--text', message]).catch(() => {});
        process.exitCode = 1;
      }
      break;
    case 'browser-install':
      console.log(await installBrowserHost(home, first, second, await realpath(process.argv[1]!), values['browser-profile']));
      break;
    case 'browser-host':
      await serveBrowserHost(home, first, positionals.slice(2));
      break;
    case 'mcp':
      await serveStdio(home, process.env.BLEIB_AGENT_TOKEN ?? '');
      break;
    case 'revoke':
      if (!first) throw new UserError('Usage: bleib revoke <agent-or-permission-id>');
      await callOwner(home, { action: 'revoke', target: first });
      console.log('Access revoked.');
      break;
    case 'summary': {
      const result = await callOwner(home, { action: 'summary' }) as { summary: string; health: string };
      console.log(`${result.summary} ${result.health}`);
      break;
    }
    case 'verify-receipts': {
      const report = await callOwner(home, { action: 'verify-receipts' }) as { count: number; head: string | null };
      console.log(`Verified ${report.count} ${report.count === 1 ? 'receipt' : 'receipts'}.`);
      if (report.head) console.log(`Latest receipt fingerprint ${report.head}`);
      break;
    }
    case 'export-receipts':
      console.log(JSON.stringify(await prompt(async ask => callOwner(home, { action: 'export-receipts', id: first, passphrase: await ask('Passphrase: ') })), null, 2));
      break;
    case 'receipts': {
      const receipts = await callOwner(home, { action: 'receipts', id: first }) as Receipt[];
      if (first) console.log(JSON.stringify(receipts[0], null, 2));
      else if (!receipts.length) console.log('No receipts yet.');
      else for (const receipt of receipts) console.log([receipt.receipt_id, receipt.time, JSON.stringify(receipt.agent),
        JSON.stringify(receipt.purpose), JSON.stringify(receipt.destination)].join('\t'));
      break;
    }
    default: throw new UserError('Unknown command. Run bleib --help for the command list.');
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${error instanceof UserError ? error.message : 'bleib could not complete that command. Check the command with bleib --help.'}\n`);
  process.exitCode = 1;
}
