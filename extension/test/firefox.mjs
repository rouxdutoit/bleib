// Launches Playwright's Firefox with Marionette and installs bleib as a temporary add-on.
//
// BLEIB_FIREFOX_PLAYWRIGHT: optional path to a `playwright` package directory
// (with its matching `playwright-core` beside it). The Firefox suites load
// Firefox from that package instead of the pinned one, because each Playwright
// release drives exactly one Juggler-patched Firefox build. Set it when the
// machine has another release's Firefox in ~/.cache/ms-playwright and no
// network, for example
//   BLEIB_FIREFOX_PLAYWRIGHT=~/.local/share/playwright-1.62.1/node_modules/playwright npm run test:firefox
// Chromium suites always use the pinned package.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { marionette } from './marionette.mjs';

const require = createRequire(import.meta.url);
const override = process.env.BLEIB_FIREFOX_PLAYWRIGHT;
const playwright = override ? resolve(override.replace(/^~(?=\/)/u, process.env.HOME)) : 'playwright';
const { firefox } = require(playwright);
const { version } = require(override ? resolve(playwright, 'package.json') : 'playwright/package.json');

function requireFirefox() {
  if (existsSync(firefox.executablePath())) return;
  throw new Error(`Playwright ${version} needs its Firefox at ${firefox.executablePath()}. ` +
    'Run `npx playwright install firefox`, or set BLEIB_FIREFOX_PLAYWRIGHT to a playwright package whose Firefox is installed.');
}

export async function launchFirefox(profile, addonPath, options = {}) {
  requireFirefox();
  const context = await firefox.launchPersistentContext(profile, {
    locale: 'en-US', reducedMotion: 'reduce', args: ['--marionette'],
    proxy: { server: 'http://127.0.0.1:1', bypass: '127.0.0.1' },
    env: { ...process.env, ...options.env, MOZ_MARIONETTE_PREF_STATE_ACROSS_RESTARTS: '{"marionette.port":0}' },
    firefoxUserPrefs: {
      'browser.download.dir': profile,
      'browser.download.folderList': 2,
      'browser.download.useDownloadDir': true,
      'browser.download.alwaysOpenPanel': false,
      ...options.prefs,
    },
  });
  let driver;
  try {
    driver = await marionette(profile);
    await driver.call('WebDriver:NewSession', { capabilities: { alwaysMatch: {} } });
    const authenticator = options.authenticator &&
      await driver.call('WebAuthn:AddVirtualAuthenticator', options.authenticator);
    const installed = await driver.call('Addon:Install', { path: addonPath, temporary: true });
    assert.equal(installed.value ?? installed, 'bleib@bleib.dev');
    return { context, driver, authenticator };
  } catch (error) {
    driver?.close();
    await context.close();
    throw error;
  }
}
