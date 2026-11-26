import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { transform } from 'esbuild';

const source = await readFile(new URL('../../site/src/components/markPath.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { MARK_PATH, MARK_VIEWBOX } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const theme = await readFile(new URL('../src/ui/design.css', import.meta.url), 'utf8');
const ink = /--brand-ink:\s*(#[a-f0-9]{6});/iu.exec(theme)?.[1];
const yellow = /--bleib:\s*(#[a-f0-9]{6});/iu.exec(theme)?.[1];
assert.ok(ink && yellow);
const browser = await chromium.launch({ executablePath: process.env.BLEIB_CHROME ?? '/opt/google/chrome/chrome' });
try {
  const page = await browser.newPage();
  for (const size of [16, 19, 32, 38, 48, 96, 128]) {
    await page.setViewportSize({ width: size, height: size });
    const art = Math.round(size * 0.66);
    const inset = Math.round((size - art) / 2);
    await page.setContent(`<style>html,body {margin:0} svg {display:block}</style>
      <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${size}" height="${size}" rx="${Math.round(size * 0.23)}" fill="${yellow}"/>
        <svg x="${inset}" y="${inset}" width="${art}" height="${art}" viewBox="${MARK_VIEWBOX}">
          <path d="${MARK_PATH}" fill="${ink}" fill-rule="evenodd"/>
        </svg>
      </svg>`);
    await page.screenshot({ path: resolve('assets', size + '.png'), omitBackground: true });
  }
} finally { await browser.close(); }
