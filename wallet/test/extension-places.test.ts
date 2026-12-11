import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { connectInstructions } from '../src/connect-copy.js';
import { connectSheet, extensionPlaces, terminalLanguage, type Language } from '../src/extension-places.js';
import { mcpClients, type McpClient } from '../src/mcp-protocol.js';

const source = (path: string) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const languages = Object.keys(extensionPlaces) as Language[];

describe('the places the CLI names', () => {
  it('are the extension’s own labels in English and German', async () => {
    const ownerCopy = await source('../../extension/src/owner-copy.ts');
    const mcpView = await source('../../extension/src/mcp-view.ts');
    for (const language of languages) {
      const { settings, ais, connectApp, disconnect } = extensionPlaces[language];
      expect(ownerCopy).toContain(`settings: '${settings}'`);
      expect(ownerCopy).toContain(`ais: '${ais}'`);
      expect(ownerCopy).toContain(`disconnect: '${disconnect}'`);
      expect(mcpView).toContain(`'${connectApp}'`);
    }
    expect(mcpView).toContain(`rowList(de ? '${extensionPlaces.de.connectApp}' : '${extensionPlaces.en.connectApp}'`);
  });

  it('come only from that table, so no CLI source names a Settings place of its own', async () => {
    const folder = new URL('../src/', import.meta.url);
    const files = (await readdir(folder)).filter(name => name.endsWith('.ts') && name !== 'extension-places.ts');
    expect(files).toContain('cli.ts');
    for (const name of files) {
      const text = await readFile(new URL(name, folder), 'utf8');
      expect(text, name).not.toMatch(/\b(?:Settings|Einstellungen)\s*→|→\s*(?:AIs|KIs?|Connect an|App verbinden)\b/u);
    }
  });

  it.each(languages.flatMap(language => (Object.keys(mcpClients) as McpClient[]).map(client => [language, client] as const)))(
    'lead %s readers to %s’s connect sheet', (language, client) => {
      for (const status of ['added', 'updated', 'unchanged'] as const) {
        const { before } = connectInstructions(language, client, { status, file: '~/app.json' });
        expect(before).toContain(connectSheet(language, mcpClients[client]));
      }
      const segments = connectSheet(language, mcpClients[client]).split(' → ');
      const { settings, ais, connectApp } = extensionPlaces[language];
      expect(segments).toEqual([settings, ais, connectApp, mcpClients[client]]);
    });
});

it('reads the message language the way gettext does', () => {
  expect(terminalLanguage({ LANG: 'de_DE.UTF-8' })).toBe('de');
  expect(terminalLanguage({ LC_MESSAGES: 'de_AT.UTF-8', LANG: 'en_US.UTF-8' })).toBe('de');
  expect(terminalLanguage({ LC_ALL: 'C.UTF-8', LANG: 'de_DE.UTF-8' })).toBe('en');
  expect(terminalLanguage({ LC_ALL: '', LANG: 'de_CH.UTF-8' })).toBe('de');
  expect(terminalLanguage({ LANG: 'en_GB.UTF-8' })).toBe('en');
  expect(terminalLanguage({})).toBe('en');
});
