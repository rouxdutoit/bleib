import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const design = new URL('../src/ui/design.css', import.meta.url);
const destination = new URL('../../docs/design/tokens.md', import.meta.url);
export const readDesign = () => readFile(design, 'utf8');
export function tokenEntries(css) {
  return [...css.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gmu)].map(([, name, value]) => [name, value.trim()]);
}

async function tokenMarkdown() {
  const entries = new Map();
  for (const [name, value] of tokenEntries(await readDesign())) {
    const values = entries.get(name) ?? [];
    if (!values.includes(value)) values.push(value);
    entries.set(name, values);
  }
  const rows = [...entries].map(([name, values]) => '| `' + name + '` | ' + values.map(value => '`' + value + '`').join(', ') + ' |');
  return [
    '# bleib design tokens', '',
    'Generated from [design.css](../../extension/src/ui/design.css). Run `npm --prefix extension run design:tokens` after changing it.',
    'Additional values are appearance and accessibility overrides in stylesheet order.', '',
    '| Token | Values |', '| --- | --- |', ...rows, '',
  ].join('\n');
}

export async function checkTokenDocs() {
  assert.equal(await readFile(destination, 'utf8'), await tokenMarkdown(), 'Regenerate docs/design/tokens.md');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--check')) await checkTokenDocs();
  else await writeFile(destination, await tokenMarkdown());
}
