import assert from 'node:assert/strict';
import { firefox } from 'playwright';
import { marionette } from './marionette.mjs';

export async function launchFirefox(profile, addonPath, options = {}) {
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
