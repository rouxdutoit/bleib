import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const names = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };
const probe = fileURLToPath(new URL('../../extension/dist/watcher/probe.js', import.meta.url));
const catalog = {
  chatgpt: { origin: 'https://chatgpt.com', chat: '/', memory: '/#settings/Personalization' },
  claude: { origin: 'https://claude.ai', chat: '/new', memory: '/settings/your-claude' },
  gemini: { origin: 'https://gemini.google.com', chat: '/app', memory: '/saved-info' },
};
const draftText = 'bleib compatibility check';
const statusCodes = [401, 403, 429];
const challengeSelectors = [
  'iframe[src*="captcha"]', 'iframe[src*="challenges.cloudflare.com"]', '[id*="turnstile"]',
  'form[action*="challenge"]', 'input[type="password"]',
];

async function blocked(page, response, origin) {
  if (new URL(page.url()).origin !== origin || statusCodes.includes(response?.status())) return true;
  if (/(?:^|\/)(?:login|log-in|signin|sign-in|auth|challenge)(?:\/|$)/i.test(new URL(page.url()).pathname)) return true;
  if (await page.locator(challengeSelectors.join(',')).count()) return true;
  const text = /^(?:just a moment[.…!]*|verify (?:that )?you are human|unusual traffic|access denied|sign in|log in)$/i;
  return await page.getByRole('heading', { name: text }).first().isVisible() ||
    await page.getByRole('button', { name: /^(?:sign in|log in)$/i }).first().isVisible() ||
    await page.getByRole('link', { name: /^(?:sign in|log in)$/i }).first().isVisible();
}

async function load(page, url, origin) {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded' });
  return { response, blocked: await blocked(page, response, origin) };
}

async function ready(page, mode) {
  return page.waitForFunction(mode => BleibProbe.surface(BleibProbe.destination(location.href)).state === mode,
    mode, { timeout: 9000 }).then(() => true, () => false);
}

async function checkChat(page, site, { origin, chat }) {
  const navigation = await load(page, origin + chat, origin);
  if (navigation.blocked) return 'blocked';
  if (!await ready(page, 'chat')) return await blocked(page, navigation.response, origin) ? 'blocked' : 'composer';
  if (await blocked(page, navigation.response, origin)) return 'blocked';
  const insertion = await page.evaluate(({ site, text }) => {
    const result = BleibProbe.surface(BleibProbe.destination(location.href));
    if (result.state !== 'chat' || BleibProbe.destination(location.href)?.site !== site ||
        !BleibProbe.emptyDraft(result.editor)) return false;
    const edited = BleibProbe.insertDraft(result.editor, text);
    if (!edited || document.activeElement !== result.editor || BleibProbe.draft(result.editor) !== text) return false;
    document.execCommand('selectAll');
    document.execCommand('delete');
    return BleibProbe.emptyDraft(result.editor);
  }, { site, text: draftText });
  return insertion ? 'passed' : 'insert';
}

async function checkMemory(page, site, { origin, memory }) {
  const navigation = await load(page, origin + memory, origin);
  if (navigation.blocked) return 'blocked';
  const task = site === 'chatgpt' ? /^(?:manage memories|manage saved memories|manage)$/i
    : /^(?:manage|view and manage memory)$/i;
  if (site !== 'gemini') {
    const state = await page.evaluate(() => BleibProbe.surface(BleibProbe.destination(location.href)).state);
    const dialog = site === 'chatgpt' ? page.getByRole('dialog') : page.locator('main');
    const button = dialog.getByRole('button', { name: task });
    if (state !== 'memory' && !await blocked(page, navigation.response, origin) &&
        await button.first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false) &&
        await button.count() === 1) {
      if (await blocked(page, navigation.response, origin)) return 'blocked';
      await button.click({ timeout: 2500 });
      if (await blocked(page, navigation.response, origin)) return 'blocked';
    }
  }
  if (!await ready(page, 'memory')) return await blocked(page, navigation.response, origin) ? 'blocked' : 'memory';
  if (await blocked(page, navigation.response, origin)) return 'blocked';
  const seeded = await page.evaluate(() => {
    const route = BleibProbe.destination(location.href);
    return route && (BleibProbe.memories(route.site, route)?.length ?? 0) >= 1;
  });
  return seeded ? 'passed' : 'memory';
}

const selectors = [
  ['ChatGPT editor ID', 'main #prompt-textarea'],
  ['ProseMirror editor', '.ProseMirror[contenteditable="true"]'],
  ['Gemini editor wrapper', 'rich-textarea'],
  ['Quill editor', '.ql-editor[contenteditable="true"]'],
  ['textareas', 'textarea'],
  ['editable fields', '[contenteditable="true"]'],
  ['textboxes', '[role="textbox"]'],
  ['dialogs', 'dialog[open], [role="dialog"]'],
  ['headings', 'h1, h2, h3, [role="heading"]'],
  ['list rows', 'li, [role="listitem"]'],
];
const expectations = {
  composer: 'one recognized writable composer on a known chat route',
  insert: 'known empty composer accepts and clears the unsent synthetic draft',
  memory: 'recognized memory surface with at least one synthetic entry',
  blocked: 'provider opens the authenticated surface without a login or bot challenge',
  runner: 'browser and provider navigation complete normally',
  invalid_session: 'secret contains a valid Playwright storage-state object',
};

export function session(raw) {
  if (!raw) return;
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value.cookies) && value.cookies.length && Array.isArray(value.origins)) {
      return { cookies: value.cookies, origins: value.origins };
    }
  } catch {
    // Parsing errors may contain session contents.
  }
  return null;
}

async function evidence(browser, page, site, status, dir) {
  await mkdir(dir, { recursive: true });
  const snapshot = page && !['blocked', 'runner'].includes(status) ? await page.evaluate(selectors => selectors.map(
    ([name, selector]) => ({ name, count: document.querySelectorAll(selector).length,
      boxes: [...document.querySelectorAll(selector)].slice(0, 28).flatMap(node => {
        const box = node.getBoundingClientRect();
        const x = Math.max(0, box.left);
        const y = Math.max(0, box.top);
        const w = Math.min(innerWidth, box.right) - x;
        const h = Math.min(innerHeight, box.bottom) - y;
        return w > 1 && h > 1 ? [[x, y, w, h].map(Math.round)] : [];
      }) }),
  ), selectors).catch(() => []) : [];
  const lines = [`- Expected: ${expectations[status]}`, `+ Observed: ${status}`,
    ...snapshot.map(({ name, count }) => `+ ${name}: ${count}`)];
  await writeFile(`${dir}/dom.diff`, lines.join('\n') + '\n');

  if (!browser) return;
  const screenshot = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await screenshot.setContent(`<!doctype html><html lang="en"><head><title>bleib watcher</title></head>
<body style="margin:0;background:#f7f4ea;font:17px system-ui"><aside style="position:relative;width:1280px;height:752px"></aside>
<footer style="padding:12px">${names[site]} · ${status} · Provider page structure with private content removed</footer></body></html>`);
    await screenshot.evaluate(items => {
      const canvas = document.querySelector('aside');
      for (const { boxes } of items) for (const [x, y, w, h] of boxes) {
        const box = document.createElement('div');
        box.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border:1px solid #5d584c;background:#f6e79a50`;
        canvas.append(box);
      }
    }, snapshot);
    await screenshot.screenshot({ path: `${dir}/screenshot.png` });
  } finally {
    await screenshot.close();
  }
}

async function main(site) {
  if (!Object.hasOwn(catalog, site)) throw new Error('Choose a supported provider.');
  const state = session(process.env.BLEIB_WATCH_SESSION);
  if (state === undefined) {
    console.log(`${names[site]} skipped because the session secret is absent.`);
    return;
  }
  const directory = process.env.BLEIB_WATCH_EVIDENCE ?? 'extension-watch-evidence';
  const { chromium } = await import('../../extension/node_modules/playwright/index.mjs');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => key !== 'BLEIB_WATCH_SESSION'));
  let browser;
  let page;
  let status = 'invalid_session';
  try {
    browser = await chromium.launch({ env });
    if (state) {
      const context = await browser.newContext({ storageState: state, viewport: { width: 1280, height: 752 }, locale: 'en-US' });
      page = await context.newPage();
      page.setDefaultNavigationTimeout(25_000);
      await page.addInitScript({ path: probe });
      status = await checkChat(page, site, catalog[site]);
      if (status === 'passed') status = await checkMemory(page, site, catalog[site]);
    }
  } catch {
    status = 'runner';
  }
  try {
    if (status !== 'passed') await evidence(browser, page, site, status, directory);
    if (process.env.GITHUB_OUTPUT) {
      await writeFile(process.env.GITHUB_OUTPUT, `status=${status}\n`, { flag: 'a' });
    }
    console.log(`${names[site]}: ${status}`);
  } finally {
    await browser?.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv[2]);
