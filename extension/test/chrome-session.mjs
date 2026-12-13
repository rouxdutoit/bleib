import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

// `contextOptions` go to Playwright as they are, e.g. `{ viewport: null }` so windows bleib opens keep their own size.
export async function brandedChrome(locale = 'en-US', colorScheme = 'light', headless = true,
  profileRoot = process.env.BLEIB_CHROME_PROFILE_ROOT ?? tmpdir(), extraArgs = [], contextOptions = {}) {
  await mkdir(profileRoot, { recursive: true });
  const profile = await mkdtemp(join(profileRoot, 'bleib-chrome-'));
  let context;
  try {
    await mkdir(join(profile, 'Default'));
    await writeFile(join(profile, 'Default', 'Preferences'), JSON.stringify({
      intl: { accept_languages: locale + ',' + locale.split('-')[0] },
    }));
    context = await chromium.launchPersistentContext(profile, {
      executablePath: process.env.BLEIB_CHROME ?? '/opt/google/chrome/chrome',
      env: { ...process.env, LANGUAGE: locale.split('-')[0] },
      headless, locale, colorScheme, reducedMotion: 'reduce',
      ignoreDefaultArgs: ['--disable-extensions'],
      args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost', '--no-proxy-server', '--enable-unsafe-extension-debugging', '--disable-background-networking', ...(!headless ? ['--ozone-platform=x11'] : []),
        ...(colorScheme === 'dark' ? ['--force-dark-mode'] : []), ...extraArgs],
      ...contextOptions,
    });
    // Passkey suites opt into the local HTTPS fixture. Everything else
    // exercises the extension fallback without reaching the production RP.
    await context.route('https://bleib.dev/key/**', route => route.abort());
    const protocol = await context.browser().newBrowserCDPSession();
    return {
      context, protocol, profile,
      async install(path) {
        return (await protocol.send('Extensions.loadUnpacked', { path })).id;
      },
      async close() { await context.close(); await rm(profile, { recursive: true, force: true }); },
    };
  } catch (error) {
    await context?.close();
    await rm(profile, { recursive: true, force: true });
    throw error;
  }
}

// chrome://extensions shows an Errors button for anything in Chrome's extension error console.
export async function developerMode(context) {
  const page = await context.newPage();
  try {
    await page.goto('chrome://extensions/');
    await page.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  } finally { await page.close(); }
}

export async function extensionErrors(context, id) {
  const page = await context.newPage();
  try {
    await page.goto('chrome://extensions/?id=' + id);
    return await page.evaluate(id => new Promise(resolve => chrome.developerPrivate.getExtensionInfo(id, info =>
      resolve([...info.manifestErrors, ...info.runtimeErrors].map(item => item.message)))), id);
  } finally { await page.close(); }
}

// Playwright delivers keys to the page. Invoke the extension's tab message for the browser-level command.
export function invokeAddDetails(extension, page) {
  return extension.evaluate(async href => {
    const tab = (await chrome.tabs.query({})).find(item => item.url === href);
    return chrome.tabs.sendMessage(tab.id, { action: 'add-shortcut', href }, { frameId: 0 });
  }, page.url());
}

export async function attachPopup(protocol, url) {
  const matches = (await protocol.send('Target.getTargets')).targetInfos.filter(target => target.url === url && !target.attached);
  if (matches.length !== 1) throw new Error('Expected one native action popup');
  const { sessionId } = await protocol.send('Target.attachToTarget', { targetId: matches[0].targetId, flatten: false });
  let sequence = 0;
  return async (method, params = {}) => {
    const id = ++sequence;
    const response = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        protocol.off('Target.receivedMessageFromTarget', receive);
        reject(new Error('Native popup did not answer ' + method));
      }, 5000);
      function receive(event) {
        if (event.sessionId !== sessionId) return;
        const message = JSON.parse(event.message);
        if (message.id !== id) return;
        clearTimeout(timer);
        protocol.off('Target.receivedMessageFromTarget', receive);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      }
      protocol.on('Target.receivedMessageFromTarget', receive);
    });
    await protocol.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) });
    return response;
  };
}
