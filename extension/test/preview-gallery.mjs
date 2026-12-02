// The components sheet opens in the local preview (npm run preview), in real Chrome, from the switcher and its own URL.
// BLEIB_PREVIEW_PORT picks the port (default 65470); BLEIB_CHROMIUM picks the browser.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const extension = fileURLToPath(new URL('..', import.meta.url));
const port = process.env.BLEIB_PREVIEW_PORT ?? '65470';
const origin = `http://localhost:${port}`;
const server = spawn(process.execPath, ['preview/server.mjs'], { cwd: extension, env: { ...process.env, BLEIB_PREVIEW_PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] });
let browser;
try {
  await new Promise((resolve, reject) => {
    server.on('exit', code => reject(new Error(`The preview stopped (${code})`)));
    server.stdout.on('data', chunk => { if (String(chunk).includes('bleib preview at')) resolve(); });
  });
  browser = await chromium.launch(process.env.BLEIB_CHROMIUM ? { executablePath: process.env.BLEIB_CHROMIUM } : {});
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${origin}/ui-gallery.html?appearance=dark`);
  await page.locator('.gallery-title').waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.gallery-measure[data-match=true]').length >= 100);
  assert.deepEqual(await page.locator('.gallery-measure[data-match=false]').allTextContents(), []);
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(27, 27, 27)');
  // The switcher lists the gallery beside the product states and frames it in German too.
  await page.goto(`${origin}/?state=${encodeURIComponent('Component gallery')}&locale=de-DE`);
  const frame = page.frameLocator('iframe');
  await frame.getByRole('heading', { name: 'Komponenten', exact: true }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Open the Component Gallery', exact: true }).getAttribute('href'), '/ui-gallery.html');
  console.log(`The components sheet opens in the preview at ${origin}/ui-gallery.html.`);
} finally {
  await browser?.close();
  server.kill('SIGTERM');
}
