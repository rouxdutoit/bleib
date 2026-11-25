import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const directory = fileURLToPath(new URL('../dist/chrome/', import.meta.url));
const browser = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, offline: true,
  args: ['--disable-gpu', '--disable-background-networking',
    `--disable-extensions-except=${directory}`, `--load-extension=${directory}`],
});
try {
  const background = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker');
  const page = await browser.newPage();
  await page.goto(new URL('owner.html', background.url()).href);
  const result = await page.evaluate(() => new Promise((resolve, reject) => {
    const launched = performance.now();
    let warmMilliseconds;
    const worker = new Worker(chrome.runtime.getURL('picker-worker.js'), { type: 'module' });
    const timeout = setTimeout(() => { worker.terminate(); reject(new Error('MiniLM fixture timed out')); }, 20_000);
    worker.onerror = event => { clearTimeout(timeout); worker.terminate(); reject(new Error(event.message)); };
    worker.onmessage = ({ data }) => {
      if (data.ready === false) {
        clearTimeout(timeout);
        worker.terminate();
        reject(new Error('The packaged MiniLM worker failed to initialize'));
      } else if (data.ready) {
        warmMilliseconds = performance.now() - launched;
        worker.postMessage({ id: 1, draft: 'Plan a weekend in Lisbon', language: 'en' });
      } else {
        clearTimeout(timeout);
        worker.terminate();
        resolve({ warmMilliseconds, scores: data.scores });
      }
    };
  }));
  assert.equal(result.scores.length, 51);
  assert.ok(result.scores.every(({ score }) => score >= 0 && score <= 1));
  console.log(JSON.stringify({ browser: browser.browser().version(), warmMilliseconds: result.warmMilliseconds,
    categories: result.scores.length, qualifiesForWarmBudget: result.warmMilliseconds <= 2500 }));
} finally { await browser.close(); }
