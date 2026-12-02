import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { create } from 'fontkit';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';
import woff2 from 'wawoff2';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const source = join(root, 'site');
const check = process.argv.includes('--check');
const inks = { '': '#0a0a0a', '-yellow': '#f6e79a', '-current': 'currentColor' };
const markWidth = 22;
const markHeight = 25;
const gap = 8;
const size = 21;
const tracking = -0.04 * size;
const round = n => Number(n.toFixed(4));
const path = data => `<path d="${data}"/>`;
const svg = (width, height, content, ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" fill="${ink}">${content}</svg>\n`;

const fontBytes = await readFile(join(source, 'src/assets/fonts/inter-latin-variable.woff2'));
const font = create(await woff2.decompress(fontBytes)).getVariation({ wght: 600, opsz: size });
const run = font.layout('bleib', ['ss01', 'cv11']);
const scale = size / font.unitsPerEm;
const baseline = (markHeight + (font.ascent + font.descent) * scale) / 2;
let advance = 0;
const word = run.glyphs.map((glyph, index) => {
  const position = run.positions[index];
  const data = glyph.path.scale(scale, -scale)
    .translate(advance + position.xOffset * scale, baseline - position.yOffset * scale)
    .toSVG().replace(/-?\d+(?:\.\d+)?/gu, number => String(round(Number(number))));
  advance += position.xAdvance * scale + tracking;
  return path(data);
}).join('');
const wordWidth = round(advance - tracking);
const width = round(markWidth + gap + wordWidth);
const markSource = await readFile(join(source, 'src/components/markPath.ts'), 'utf8');
const markData = [...markSource.matchAll(/'(M[\d.][^']+)'/gu)].map(match => match[1]);
assert.ok(markData.length === 1 || markData.length === 3, 'Expected the canonical mark body and both eyes');
// The icon punches out its eyes. Inter’s overlapping glyph contours use the SVG nonzero default.
const mark = `<path fill-rule="evenodd" d="${markData.join('')}" transform="translate(0 .125) scale(.275)"/>`;
const lockup = mark + `<g transform="translate(${markWidth + gap} 0)">${word}</g>`;

async function save(file, data) {
  const destination = join(root, file);
  if (check) {
    assert.deepEqual(await readFile(destination), Buffer.from(data), `Regenerate ${file} with npm run brand:build`);
  } else {
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, data);
  }
}

for (const [name, data, wide] of [['lockup', lockup, width], ['wordmark', word, wordWidth]]) {
  for (const [suffix, ink] of Object.entries(inks)) {
    const vector = svg(wide, markHeight, data, ink);
    await save(`brand/bleib-${name}${suffix}.svg`, vector);
    if (ink === 'currentColor') continue;
    for (const density of [1, 2, 4]) {
      const raster = new Resvg(vector, { fitTo: { mode: 'width', value: Math.ceil(wide) * density } });
      await save(`brand/bleib-${name}${suffix}@${density}x.png`, raster.render().asPng());
    }
  }
}

function renderArt(wide, height, content, { background, ink }) {
  const markup = svg(wide, height, `<rect width="${wide}" height="${height}" fill="${background}"/>${content}`, ink);
  const rendered = new Resvg(markup).render();
  return PNG.sync.write({ width: wide, height, data: rendered.pixels }, { colorType: 2 });
}

function promoArt(wide, height, palette) {
  const factor = wide * 0.44 / width;
  const x = (wide - width * factor) / 2;
  const y = (height - markHeight * factor) / 2;
  return renderArt(wide, height, `<g transform="translate(${x} ${y}) scale(${factor})">${lockup}</g>`, palette);
}

const storePalette = { background: '#191919', ink: '#ffffff' };
for (const [kind, wide, height] of [['large', 1400, 560], ['small', 440, 280]]) {
  await save(`extension/store/art/promo-${kind}-${wide}x${height}.png`, promoArt(wide, height, storePalette));
}
const edgeMark = `<path fill-rule="evenodd" d="${markData.join('')}" transform="translate(62 51) scale(2.2)"/>`;
await save('extension/store/edge/logo-300.png', renderArt(300, 300, edgeMark, storePalette));
await save('brand/site/og.png', promoArt(1200, 630, { background: inks['-yellow'], ink: inks[''] }));
await save('brand/site/bleib-lockup-current.svg', svg(width, markHeight, lockup, inks['-current']));
