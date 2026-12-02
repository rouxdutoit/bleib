import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { transform } from 'esbuild';

const source = await readFile(new URL('../../site/src/components/markPath.ts', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'ts', format: 'esm' });
const { MARK_PATH, MARK_VIEWBOX } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const theme = await readFile(new URL('../src/ui/design.css', import.meta.url), 'utf8');
const mark = /--brand-mark-ink:\s*(#[a-f0-9]{6});/iu.exec(theme)?.[1];
const tile = /--brand-tile:\s*(#[a-f0-9]{6});/iu.exec(theme)?.[1];
assert.ok(mark && tile);

// Hand-hinted masters for the toolbar sizes (16 and 19 px, and 32 px for 2x screens). Scaled down, the mark's
// stem, bar and eyes are thinner than a pixel and blur into its body, so the counter closes. Here the mark's own
// silhouette is scaled so its vertical sides land on whole pixels (x 2–78 of the 80 × 90 drawing maps to
// `left` … `left + width`), and the stem, the bar (a staircase on the pixel grid) and both eyes are redrawn as
// whole-pixel cut-outs with at least a pixel of ink to every edge.
const silhouette = /^M[^Z]+Z/u.exec(MARK_PATH)?.[0];
assert.ok(silhouette, 'The mark path starts with its silhouette');
const hinted = {
  16: { left: 3, width: 10, top: 2, cut: 'M7 7H9V6H11V5H12V6H11V7H9V8H8V12H7ZM9 8H10V10H9ZM11 7H12V9H11Z' },
  19: { left: 3, width: 13, top: 2.2, cut: 'M9 8H11V7H13V6H14V7H13V8H11V9H10V15H9ZM11 10H12V13H11ZM13 8H14V11H13Z' },
  32: { left: 6, width: 20, top: 4.8, cut: 'M15 15H17V14H19V13H21V12H23V13H21V14H19V15H17V16H16V24H15ZM18 16H20V21H18ZM22 14H24V19H22Z' },
};

function art(size) {
  const master = hinted[size];
  if (master) {
    const scale = master.width / 76;
    return `<mask id="mark-cuts" maskUnits="userSpaceOnUse" x="0" y="0" width="${size}" height="${size}">
          <rect width="${size}" height="${size}" fill="white"/><path d="${master.cut}" fill="black"/>
        </mask>
        <g mask="url(#mark-cuts)"><path d="${silhouette}" fill="${mark}" transform="translate(${master.left - 2 * scale} ${master.top - 2.3 * scale}) scale(${scale})"/></g>`;
  }
  const box = Math.round(size * 0.66);
  const inset = Math.round((size - box) / 2);
  return `<svg x="${inset}" y="${inset}" width="${box}" height="${box}" viewBox="${MARK_VIEWBOX}">
          <path d="${MARK_PATH}" fill="${mark}" fill-rule="evenodd"/>
        </svg>`;
}

const browser = await chromium.launch({ executablePath: process.env.BLEIB_CHROME ?? '/opt/google/chrome/chrome' });
try {
  const page = await browser.newPage();
  for (const size of [16, 19, 32, 38, 48, 96, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>html,body {margin:0} svg {display:block}</style>
      <svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
        <rect width="${size}" height="${size}" rx="${Math.round(size * 0.23)}" fill="${tile}"/>
        ${art(size)}
      </svg>`);
    await page.screenshot({ path: resolve('assets', size + '.png'), omitBackground: true });
  }
} finally { await browser.close(); }
