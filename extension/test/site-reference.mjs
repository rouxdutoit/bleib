import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { brandedChrome } from './chrome-session.mjs';
import { desktopSizes } from './design-check.mjs';

const [site, output] = process.argv.slice(2);
assert.ok(site && output, 'Pass the site checkout and output directory');
const read = (...path) => readFile(resolve(site, ...path), 'utf8');
const global = (await read('src/styles/global.css')).replace('/fonts/inter-latin-variable.woff2',
  'data:font/woff2;base64,' + (await readFile(resolve(site, 'src/assets/fonts/inter-latin-variable.woff2'))).toString('base64'));
const blocks = await Promise.all(['Composer', 'BleibCard', 'Window'].map(async component =>
  (await read(`src/components/${component}.astro`)).match(/<style>([\s\S]*?)<\/style>/u)[1].replace(/:global\(([^()]+)\)/gu, '$1')
    .replace(':global(.s1:not(.s2))', '.s1:not(.s2)')));
const gallery = new URL('../dist/ui-dev/ui-gallery.html', import.meta.url);
const material = resolve(site, 'node_modules/@material-symbols/svg-400/rounded');
const [flight, send] = await Promise.all(['flight-fill', 'arrow_upward'].map(async name =>
  (await readFile(resolve(material, name + '.svg'), 'utf8')).replace(/\s(width|height)="[^"]*"/gu, '')
    .replace('<svg ', '<svg fill="currentColor" aria-hidden="true" ')));
const commonType = ['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'];
const dimensions = ['width', 'height'];
const geometry = ['borderTopLeftRadius', 'backgroundColor'];
const switchStyle = [
  ['', [...dimensions, ...geometry]],
  ['::after', [...dimensions, ...geometry, 'top', 'left', 'transform', 'boxShadow']],
];
const css = `${global}\n${blocks.join('\n')}\nmain{display:grid;gap:24px;padding:24px;margin:auto;width:min(100%,608px)} .toggle{margin:0} .reference-switches{display:flex;gap:24px}`;
const metrics = (node, spec) => node.evaluate((node, spec) => spec.flatMap(([pseudo, properties]) => {
  const style = getComputedStyle(node, pseudo || null);
  return properties.map(property => [pseudo + property, style[property]]);
}), spec);
const paired = [];
await mkdir(output, { recursive: true });
for (const locale of ['en-US', 'de-DE']) for (const theme of ['light', 'dark']) {
  const chrome = await brandedChrome(locale, theme);
  try {
    const de = locale.startsWith('de');
    const product = await chrome.context.newPage();
    const reference = await chrome.context.newPage();
    await product.goto(gallery + '?language=' + (de ? 'de' : 'en'));
    const open = product.getByRole('button', { name: de ? 'Eingabe öffnen' : 'Open Composer' });
    await open.waitFor();
    const caption = de ? 'Gangplatz' : 'Aisle seat';
    const typed = de ? 'Ich bevorzuge einen Gangplatz.' : 'I prefer an aisle seat.';
    await reference.setContent(`<style>${css}</style><main class="s1 window">
      <div class="reference-switches"><span class="toggle at-1"></span><span class="toggle"></span></div>
      <div class="composer"><p class="input t-body"><span class="field"><span class="typed">${typed}</span></span><span class="send">${send}</span></p></div>
      <div class="fill"><ul class="facts"><li class="t-foot"><span class="sym">${flight}</span>${caption}</li></ul></div>
      </main>`);
    for (const page of [product, reference]) await page.evaluate(() => document.fonts.ready);
    for (const [width, height] of desktopSizes) {
      for (const page of [product, reference]) await page.setViewportSize({ width, height });
      const prefix = `${locale}-${theme}-${width}`;
      const rows = [];
      async function compare(name, siteSelector, productSelector, properties, parent) {
        const source = reference.locator(siteSelector);
        const built = product.locator(productSelector);
        assert.deepEqual(await metrics(built, properties), await metrics(source, properties), `${prefix} ${name}`);
        if (parent) return;
        const referenceFile = `${prefix}-${name}-site.png`;
        const productFile = `${prefix}-${name}-product.png`;
        await source.screenshot({ path: resolve(output, referenceFile), animations: 'disabled' });
        await built.screenshot({ path: resolve(output, productFile), animations: 'disabled' });
        rows.push(`<tr><th>${name}</th><td><img alt="Site ${name}" src="${referenceFile}"></td><td><img alt="Extension ${name}" src="${productFile}"></td></tr>`);
      }
      await compare('switch-off', '.toggle.at-1', '#fields input[role=switch]:not(:checked) + .switch-track', switchStyle);
      await compare('switch-on', '.toggle:not(.at-1)', '#fields input[role=switch]:checked:not(:disabled) + .switch-track', switchStyle);
      await compare('pill', '.facts li', '#display .pill', [['', [...commonType, 'gap', 'padding', 'height', ...geometry, 'color']]]);
      await compare('pill-symbol', '.sym svg', '#display .pill svg', [['', dimensions]], true);
      await open.click();
      const chat = product.locator('dialog.chat-sheet[open]');
      await chat.locator('textarea').fill(typed);
      await chat.locator('textarea').evaluate(field => field.blur());
      await compare('compose-text', '.input', '.site-composer textarea', [['', commonType]], true);
      await compare('compose-layout', '.input', '.site-composer', [['', ['minHeight', 'padding', 'gap']]], true);
      await compare('send', '.send', '.composer-send', [['', [...dimensions, ...geometry, 'color']]], true);
      await compare('send-icon', '.send svg', '.composer-send svg', [['', dimensions]], true);
      await compare('composer', '.composer', '.site-composer', [['', ['borderTopLeftRadius', 'boxShadow']]]);
      await compare('window', '.window', 'dialog.chat-sheet[open]',
        [['', ['borderTopLeftRadius', 'cornerShape', 'borderTopWidth', 'boxShadow', 'backgroundColor']]], true);
      await product.keyboard.press('Escape');
      await chat.waitFor({ state: 'hidden' });
      paired.push(`<h2>${prefix}</h2><table><thead><tr><th>Control</th><th>bleib.dev</th><th>Extension</th></tr></thead><tbody>${rows.join('')}</tbody></table>`);
    }
  } finally { await chrome.close(); }
}
await writeFile(resolve(output, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>bleib site controls</title><style>${global} table{width:100%;text-align:left}td{width:42%}img{max-width:100%;height:auto;display:block}th,td{padding:12px}</style><main><h1>bleib site controls</h1>${paired.join('')}</main></html>`);
console.log(`Site and extension matched across ${paired.length} locale, theme and width combinations.`);
