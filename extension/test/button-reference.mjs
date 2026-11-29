import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { desktopSizes } from './design-check.mjs';

const [sitePath, output] = process.argv.slice(2);
assert.ok(sitePath && output, 'Pass the site checkout directory and output directory');
const site = resolve(sitePath);
const gallery = new URL('../dist/ui-dev/ui-gallery.html', import.meta.url);
const font = await readFile(resolve(site, 'src/assets/fonts/inter-latin-variable.woff2'));
const css = (await readFile(resolve(site, 'src/styles/global.css'), 'utf8'))
  .replace('/fonts/inter-latin-variable.woff2', `data:font/woff2;base64,${font.toString('base64')}`);
const crops = ['add', 'always-add', 'undo'];
const metrics = ['minHeight', 'padding', 'borderRadius', 'gap', 'fontSize', 'lineHeight', 'fontWeight',
  'letterSpacing', 'fontFeatureSettings', 'color', 'backgroundColor', 'backdropFilter'];

for (const kind of ['site', 'product']) await mkdir(resolve(output, kind), { recursive: true });
const browser = await chromium.launch();
let compared = 0;
try {
  for (const [width, height] of desktopSizes) for (const language of ['en', 'de']) for (const colorScheme of ['light', 'dark']) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme, reducedMotion: 'reduce' });
    await context.route(/^https?:/u, route => route.abort());
    const product = await context.newPage();
    await product.goto(gallery + '?language=' + language);
    const productButtons = product.locator('#button-reference button');
    const labels = await productButtons.allTextContents();
    assert.equal(labels.length, crops.length);
    const reference = await context.newPage();
    await reference.setContent(`<style>${css}</style><main></main>`);
    await reference.locator('main').evaluate((main, labels) => {
      main.style.cssText = 'display:flex;gap:8px;padding:20px;background:var(--card)';
      labels.forEach((label, index) => {
        const control = document.createElement('button');
        control.className = index < 2 ? 'btn btn-primary' : 'btn btn-secondary';
        control.textContent = label;
        main.append(control);
      });
    }, labels);
    for (const page of [product, reference]) await page.evaluate(() => document.fonts.ready);
    const style = (controls, index) => controls.nth(index).evaluate((control, properties) => {
      const style = getComputedStyle(control);
      return properties.map(name => [name, style[name]]);
    }, metrics);
    const references = reference.locator('button');
    for (const [index, crop] of crops.entries()) {
      const file = `${language}-${colorScheme}-${crop}-${width}.png`;
      assert.deepEqual(await style(productButtons, index), await style(references, index), file);
      const frames = [references.nth(index), productButtons.nth(index)];
      for (const [index, kind] of ['site', 'product'].entries()) {
        await frames[index].screenshot({ path: resolve(output, kind, file) });
      }
      compared++;
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`Matched ${compared} site and product button pairs across ${metrics.length} computed properties.`);
