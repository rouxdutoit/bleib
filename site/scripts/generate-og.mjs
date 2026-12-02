// SPDX-License-Identifier: AGPL-3.0-or-later
// Run after npm run build with Playwright and its Chromium installed.
// An isolated Playwright install can be supplied via PLAYWRIGHT_MODULE, and a Chromium binary via CHROMIUM_PATH.
//
// Writes the language-neutral logo card, the localized cards from layouts/Base.astro, and the Apple touch icon.
// The generator reads the headings, captions, and outlined logo from the built pages.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const dist = new URL('../dist/', import.meta.url);
const output = new URL('../public/', import.meta.url);
const origin = 'https://bleib.invalid';
const viewport = { width: 1200, height: 630 };
const MAX_BYTES = 100_000;
const cardCss = await readFile(new URL('share-card.css', import.meta.url), 'utf8');

/** The cards, keyed as in Base.astro. `from` says where the title comes from on the built page. */
const cards = [
  { name: 'home', from: 'hero', paths: { en: '/', de: '/de/' } },
  { name: 'privacy', from: 'h1', paths: { en: '/privacy/', de: '/de/datenschutz/' } },
  { name: 'app-privacy', from: 'h1', paths: { en: '/privacy/app/', de: '/de/datenschutz/app/' } },
  { name: 'receipts', from: 'h1', paths: { en: '/receipts/', de: '/de/belege/' } },
  // Every other page uses the product name from the localized homepage title.
  { name: 'site', from: 'tagline', paths: { en: '/', de: '/de/' } },
];
const pagePaths = new Set(cards.flatMap(({ paths }) => Object.values(paths)));

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

try {
  const page = await browser.newPage({
    viewport, colorScheme: 'dark', reducedMotion: 'reduce', deviceScaleFactor: 1, javaScriptEnabled: false,
  });
  await page.route('**/*', async (route) => {
    const { origin: host, pathname } = new URL(route.request().url());
    const isAsset = /^\/_astro\/[\w.-]+\.(?:css|woff2)$/.test(pathname);
    if (host !== origin || (!isAsset && pathname !== '/favicon.svg' && !pagePaths.has(pathname))) {
      await route.abort();
      return;
    }
    const file = pathname.endsWith('/') ? `${pathname.slice(1)}index.html` : pathname.slice(1);
    await route.fulfill({ path: fileURLToPath(new URL(file, dist)) });
  });

  const open = async (path) => {
    const response = await page.goto(origin + path);
    if (!response?.ok()) throw new Error(`Build the site before generating the images (${path} is missing).`);
  };
  const save = async (url) => {
    const png = await page.screenshot();
    if (png.length >= MAX_BYTES) throw new Error(`${url.pathname} must be under 100 KB.`);
    await writeFile(url, png);
  };

  const render = async (path, from) => {
    await open(path);
    await page.evaluate(({ from, css }) => {
      const logo = document.querySelector('a.logo .logo-art svg');
      if (!logo) throw new Error(`The header logo is missing on ${location.pathname}.`);

      const card = document.createElement('article');
      card.className = from ? 'share-card glass-card' : 'share-card glass-card share-mark-only';
      const glass = document.createElement('div');
      glass.className = 'glass-card-optics';
      glass.setAttribute('aria-hidden', 'true');
      logo.classList.add('share-logo');
      card.append(glass, logo);

      if (from) {
        const text = (selector) => document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
        const heading = document.createElement('h1');
        heading.className = 'share-heading';
        const tagline = document.title.replace(/^bleib:\s*/, '');
        heading.textContent = from === 'hero' ? text('#hero-title')
          : from === 'h1' ? text('main h1')
          : tagline.charAt(0).toLocaleUpperCase(document.documentElement.lang) + tagline.slice(1);

        const caption = document.createElement('p');
        caption.className = 'share-caption';
        caption.textContent = from === 'h1' ? document.querySelector('meta[name="description"]')?.content
          : text('.hero .sub > span');
        if (!heading.textContent || !caption.textContent) throw new Error(`Share copy is missing on ${location.pathname}.`);
        card.append(heading, caption);
      }

      document.documentElement.dataset.theme = 'dark';
      document.body.className = 'bleib-site bleib-editorial share-page';
      document.body.replaceChildren(card);
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    }, { from, css: cardCss });
    await page.evaluate(async () => {
      if (document.querySelector('.share-heading') && !(await document.fonts.load('500 62px Inter')).length) {
        throw new Error('The Inter webfont could not be loaded.');
      }
      await document.fonts.ready;
    });
  };

  await render('/', null);
  await save(new URL('og.png', output));

  await mkdir(new URL('og/', output), { recursive: true });
  for (const { name, from, paths } of cards) {
    for (const [lang, path] of Object.entries(paths)) {
      await render(path, from);
      await save(new URL(`og/${name}-${lang}.png`, output));
    }
  }

  await page.setViewportSize({ width: 180, height: 180 });
  await open('/');
  await page.evaluate(async () => {
    const icon = new Image(180, 180);
    icon.src = '/favicon.svg';
    await icon.decode();
    document.documentElement.dataset.theme = 'light';
    document.body.className = '';
    document.body.style.backgroundColor = '#fff';
    document.body.replaceChildren(icon);
  });
  await writeFile(new URL('apple-touch-icon.png', output), await page.screenshot());
} finally {
  await browser.close();
}
