import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';
import { firefox } from 'playwright';

async function localPort() {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}

// Firefox's local DevTools protocol supports temporary add-ons without signing.
async function* readPackets(socket) {
  let pending = Buffer.alloc(0);
  for await (const chunk of socket) {
    pending = Buffer.concat([pending, chunk]);
    while (pending.includes(58)) {
      const boundary = pending.indexOf(58);
      const size = Number(pending.subarray(0, boundary).toString());
      if (pending.length <= boundary + size) break;
      const end = boundary + size + 1;
      yield JSON.parse(pending.subarray(boundary + 1, end).toString());
      pending = pending.subarray(end);
    }
  }
}

async function addTemporary(port, addonPath) {
  const socket = createConnection({ host: '127.0.0.1', port });
  socket.setTimeout(8000, () => socket.destroy(new Error('Firefox DevTools timed out.')));
  const packets = readPackets(socket);
  async function request(body) {
    const packet = JSON.stringify(body);
    socket.write(`${Buffer.byteLength(packet)}:${packet}`);
    while (true) {
      const { value: result, done } = await packets.next();
      if (done) throw new Error('Firefox DevTools disconnected.');
      if (result.from !== body.to) continue;
      assert.equal(result.error, undefined, result.message);
      return result;
    }
  }

  try {
    const hello = (await packets.next()).value;
    assert.equal(hello.from, 'root');
    const root = await request({ to: 'root', type: 'getRoot' });
    const loaded = await request({ to: root.addonsActor, type: 'installTemporaryAddon', addonPath });
    assert.equal(loaded.addon.id, 'bleib@bleib.dev');
    const { addons } = await request({ to: 'root', type: 'listAddons' });
    const addon = addons.find(item => item.id === loaded.addon.id);
    assert.equal(addon.persistentBackgroundScript, false);
    assert.deepEqual(addon.warnings, []);
    assert.equal(new URL(addon.manifestURL).protocol, 'moz-extension:');
  } finally {
    socket.destroy();
  }
}

export async function launchFirefox(profile, addonPath, consented = false) {
  // Playwright cannot navigate to Firefox extension-owned pages in this harness.
  // A second profile starts with the saved setting in Firefox's JSON storage backend.
  if (consented) {
    const settings = join(profile, 'browser-extension-data', 'bleib@bleib.dev');
    await mkdir(settings, { recursive: true });
    await writeFile(join(settings, 'storage.js'), JSON.stringify({ providerTextConsentV1: true }));
  }
  const port = await localPort();
  const context = await firefox.launchPersistentContext(profile, {
    locale: 'en-US', reducedMotion: 'reduce',
    args: ['-start-debugger-server', String(port)],
    firefoxUserPrefs: {
      'devtools.debugger.remote-enabled': true,
      'devtools.debugger.prompt-connection': false,
      'extensions.webextensions.ExtensionStorageIDB.enabled': false,
    },
  });
  try {
    await addTemporary(port, addonPath);
    return context;
  } catch (error) {
    await context.close();
    throw error;
  }
}
