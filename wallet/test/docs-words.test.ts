import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const read = (path: string) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const guides = ['../../docs/pilot/mcp-en.md', '../../docs/pilot/mcp-de.md', '../README.md', '../docs/setup.md', '../../docs/architecture/mcp.md'];

// Places and buttons the extension no longer has, or never had.
const retired = /AIs and tools|KI und Programme|Settings → AIs(?! and Tools)|\*\*Automatic\*\*|turn on Automatic|approval link|\*\*Receipts\*\*|\*\*Sharing requests\*\*/u;

it.each(guides)('%s uses the extension’s own place names', async path => {
  expect(await read(path)).not.toMatch(retired);
});

it('the pilot guides name the package npm pack makes and the Node.js version the package needs', async () => {
  const { version, engines } = JSON.parse(await read('../package.json')) as { version: string; engines: { node: string } };
  const node = /\d+\.\d+/u.exec(engines.node)![0];
  for (const guide of ['mcp-en.md', 'mcp-de.md']) {
    const text = await read(`../../docs/pilot/${guide}`);
    expect(text).toContain(`bleib-wallet-${version}.tgz`);
    expect(text).toContain(`Node.js ${guide === 'mcp-de.md' ? 'ab Version ' : ''}${node}`);
  }
});

// Same-account apps can act for one another (security review F-03), and a repeat connect hides the code (F-07).
it('the guides say apps on one account can act for one another and how to see a code again', async () => {
  const english = 'Apps on the same computer account can act for one another: an app that runs commands could use another app’s ' +
    'connection. Keep apps that run commands, like Claude Code, Codex, Cursor and Gemini CLI, on Ask.';
  const german = 'Apps unter demselben Benutzerkonto auf deinem Computer können füreinander handeln: Eine App, die Befehle ausführt, ' +
    'könnte die Verbindung einer anderen App nutzen. Lass bleib deshalb bei Apps, die Befehle ausführen, wie Claude Code, Codex, ' +
    'Cursor und Gemini CLI, jedes Mal fragen.';
  expect(await read('../../docs/pilot/mcp-en.md')).toContain(english);
  expect(await read('../docs/setup.md')).toContain(english);
  expect(await read('../../docs/pilot/mcp-de.md')).toContain(german);
  for (const guide of ['../../docs/pilot/mcp-en.md', '../../docs/pilot/mcp-de.md', '../docs/setup.md', '../../docs/architecture/mcp.md']) {
    expect(await read(guide), guide).toContain('--show-code');
  }
});

// After --rotate-key the app uses the new code at once (review fix), and uninstall leaves Windows registry entries.
it('the guides describe --rotate-key and uninstall as they work', async () => {
  for (const guide of ['../../docs/pilot/mcp-en.md', '../../docs/pilot/mcp-de.md', '../../docs/architecture/mcp.md']) {
    const text = await read(guide);
    expect(text, guide).not.toMatch(/--rotate-key` (?:to reconnect|und füge den neuen Code ein)|run the install command with `--rotate-key` and paste/u);
  }
  expect(await read('../../docs/pilot/mcp-en.md')).toContain('The app uses the new code at once');
  expect(await read('../../docs/pilot/mcp-de.md')).toContain('Die App verwendet den neuen Code sofort');
  for (const guide of ['../../docs/pilot/mcp-en.md', '../README.md', '../docs/setup.md']) {
    expect(await read(guide), guide).toContain('On Windows it leaves the browser entries in the registry for now.');
  }
  expect(await read('../../docs/pilot/mcp-de.md')).toContain('Unter Windows bleiben die Browser-Einträge in der Registrierung vorerst stehen.');
});
