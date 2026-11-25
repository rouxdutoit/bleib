import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const [siteDirectory, artifactDirectory] = process.argv.slice(2);
assert.ok(siteDirectory && artifactDirectory, 'Pass the local site dist and extension screenshot directories.');
const comparisons = resolve(artifactDirectory, 'compare');
await mkdir(comparisons, { recursive: true });
const site = resolve(siteDirectory);
const design = await readFile(new URL('../src/design.css', import.meta.url), 'utf8');
const base = 'https://bleib-screenshot.invalid';
const mime = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp',
};
const browser = await chromium.launch();

const rows = [
  ['Share offer', 'share-offer'],
  ['Added', 'added', '.hero .fill', 3],
  ['Quiet save', 'quiet-save', '.sv .fill:has(.b.quiet)', 3],
  ['Save offer', 'save-offer'],
  ['Saved', 'saved'],
  ['Allow once', 'owner/sharing-card', '.card.alert', 1],
  ['Allowed', 'owner/sharing-allowed-card', '.card.alert', 2],
];

try {
  for (const locale of ['en-US', 'de-DE']) for (const color of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: color, reducedMotion: 'reduce', viewport: { width: 800, height: 780 } });
    await context.route('**/*', async route => {
      const address = new URL(route.request().url());
      const file = resolve(site, '.' + decodeURIComponent(address.pathname) + (address.pathname.endsWith('/') ? 'index.html' : ''));
      const contentType = mime[extname(file)];
      if (address.origin !== base || !file.startsWith(site + '/') || !contentType) return route.abort();
      return route.fulfill({ body: await readFile(file), contentType });
    });
    const page = await context.newPage();
    await page.goto(base + (locale === 'de-DE' ? '/de/' : '/'));
    await page.evaluate(({ rows, color }) => {
      document.documentElement.dataset.theme = color;
      const cards = rows.flatMap(([, , selector, step], index) => {
        if (!selector) return [];
        const matches = Array.from(document.querySelectorAll(selector));
        const source = selector === '.hero .fill' ? matches[0] : matches.at(-1);
        if (!source) throw new Error('Missing website reference ' + selector);
        const state = source.closest('.sv')?.cloneNode(false) ?? document.createElement('div');
        state.removeAttribute('style');
        state.className = 'sv ' + Array.from({ length: step }, (_, index) => 's' + (index + 1)).join(' ');
        state.dataset.reference = String(index);
        state.style.width = '320px';
        state.style.margin = '14px 0';
        state.style.padding = '8px';
        state.style.background = 'var(--cell)';
        const card = source.cloneNode(true);
        card.style.margin = '0';
        state.append(card);
        if (index === 1) {
          const attachment = source.closest('[role=tabpanel]')?.querySelector('.attach');
          if (attachment) state.append(attachment.cloneNode(true));
        }
        return [state];
      });
      document.body.replaceChildren(...cards);
    }, { rows, color });
    await page.evaluate(() => document.fonts.ready);
    const rendered = await page.locator('[data-reference="1"] .b').evaluate(node => {
      const css = getComputedStyle(node);
      return [node.getBoundingClientRect().height, css.paddingInlineStart, css.fontSize, css.fontWeight, css.borderRadius];
    });
    assert.deepEqual(rendered, [28, '12px', '13px', '600', '999px']);
    const fileName = (artifact, suffix = '.png') => {
      const name = artifact.split('/').at(-1);
      const folder = artifact.includes('/') ? join(artifactDirectory, 'owner') : artifactDirectory;
      return join(folder, locale + '-' + color + '-' + name + suffix);
    };
    const images = [];
    for (const [index, [title, artifact, selector]] of rows.entries()) {
      const reference = selector && await page.locator('[data-reference="' + index + '"]').screenshot({ animations: 'disabled' });
      const fixture = await readFile(fileName(artifact));
      images.push({ title, reference: reference?.toString('base64'), fixture: fixture.toString('base64') });
    }
    await page.setViewportSize({ width: 770, height: 900 });
    await page.goto('about:blank');
    await page.setContent(`<!doctype html><html lang="${locale}"><style>${design}
      body{font:15px/1.5 system-ui;margin:18px}
      h1{margin:0 0 12px;font-size:20px} table{width:100%;table-layout:fixed;border-spacing:10px}
      th{text-align:left} td{vertical-align:top} img{display:block;max-width:100%;border-radius:8px}
      tbody tr + tr td{border-top:1px solid var(--line);padding-top:8px}
      h2{margin:0 0 6px;font-size:14px}
      p{color:var(--muted)}
    </style><h1>${locale} · ${color}</h1><table><thead><tr><th>bleib.dev</th><th>Browser extension</th></tr></thead><tbody>
    ${images.map(({ title, reference, fixture }) => `<tr><td><h2>${title}</h2>${reference
      ? `<img src="data:image/png;base64,${reference}">`
      : `<p>${locale === 'de-DE' ? 'Auf der Startseite gibt es dafür kein Beispiel.' : 'The homepage has no demo for this step.'}</p>`}</td><td>
      <h2>${title}</h2><img src="data:image/png;base64,${fixture}"></td></tr>`).join('')}</tbody></table>`);
    await page.screenshot({ fullPage: true, path: join(comparisons, locale + '-' + color + '.png') });
    await context.close();
  }
} finally {
  await browser.close();
}
console.log('Wrote four light/dark boards in English and German, each covering seven extension states and their available website references.');
