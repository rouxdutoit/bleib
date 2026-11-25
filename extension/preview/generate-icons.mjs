import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { transform } from 'esbuild';

const source = await readFile(new URL('../../site/src/components/markPath.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { MARK_PATH, MARK_VIEWBOX } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const theme = await readFile(new URL('../src/ui/design.css', import.meta.url), 'utf8');
const inks = [...theme.matchAll(/--ink:\s*(#[a-f0-9]{6});/giu)].map(match => match[1]);
assert.equal(inks.length, 2);
const browser = await chromium.launch({ executablePath: process.env.BLEIB_CHROME ?? '/opt/google/chrome/chrome' });
try {
  const page = await browser.newPage();
  for (const size of [16, 19, 32, 38, 48, 96, 128]) {
    await page.setViewportSize({ width: size, height: size });
    const art = size === 128 ? 96 : Math.round(size * 0.875);
    for (const [variant, fill, stroke] of [['', inks[0], inks[1]], ['-light', inks[1], undefined]]) {
      // Compute the view box at each grid size. The contrast stroke follows the mark, with transparent corners.
      const silhouette = stroke ? `stroke="${stroke}" stroke-width="${size <= 38 ? 4 : 1.5}" paint-order="stroke"` : '';
      await page.setContent(`<style>html,body {margin:0} svg {display:block}</style>
        <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
          <svg x="${Math.round((size - art) / 2)}" y="${Math.round((size - art) / 2)}" width="${art}" height="${art}" viewBox="${MARK_VIEWBOX}">
            <path d="${MARK_PATH}" fill="${fill}" fill-rule="evenodd" ${silhouette}/>
          </svg>
        </svg>`);
      await page.screenshot({ path: resolve('assets', size + variant + '.png'), omitBackground: true });
    }
  }
} finally { await browser.close(); }
