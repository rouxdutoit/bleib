import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source = fileURLToPath(new URL('../../docs/design/blueprints/', import.meta.url));
const decisions = join(source, '00-founder-decisions.md');
const output = resolve(process.argv[2] ?? fileURLToPath(new URL('artifacts/phase07/ax/', import.meta.url)));
const escape = value => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escape(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:105rem;margin:2rem auto;padding:0 1rem}main{display:grid;grid-template-columns:minmax(18rem,1fr) minmax(0,2fr);gap:2rem}section{min-width:0}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}figure{margin:0 0 1.5rem}img{display:block;max-width:100%;height:auto}figcaption{overflow-wrap:anywhere}@media(max-width:62rem){main{grid-template-columns:1fr}}</style>
<h1>${escape(title)}</h1>${body}</html>`;

async function screenshots(dir) {
  const items = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const entries = await Promise.all(items.map(async entry => {
    const file = join(dir, entry.name);
    return entry.isDirectory() ? screenshots(file) : file.endsWith('.png') ? [file] : [];
  }));
  return entries.flat().sort();
}

const evidence = {
  '06': [['chrome-final', /-lock-(?:passkey|recovery)-[0-9]+\.png$/u]],
  '07': [['chrome-final', /-(?:passkey|backup-saved|ready|site-permission)-[0-9]+\.png$/u]],
  '08': [['chrome-final/owner', /-(?:ap-|as-paste-answer-).*\.png$/u],
    ['chrome-final/providers', /-(?:ap-|import-(?:slow|occupied|signed-out)).*\.png$/u],
    ['chrome-final/popup', /-ap-popup-.*\.png$/u]],
  '09': [['chrome-final', /-popup-(?:setup|ready|locked|site-permission)\.png$/u]],
  '15': [['02', /-memory-(?:dirty-edit|delete|context)-[0-9]+\.png$/u],
    ['06', /-lock-recovery-[0-9]+\.png$/u]],
  '16': [['02', /-memory-deleted-[0-9]+\.png$/u],
    ['07', /-setup-ready-[0-9]+\.png$/u],
    ['10/moments', /-added\.png$/u], ['11/moments', /-(?:saved|quiet-save)\.png$/u],
    ['chrome-final', /-(?:backup-saved|ready|owner|lock-passkey)-[0-9]+\.png$/u]],
};

function anatomy(text) {
  const blocks = text.split(/^## /mu);
  return blocks.find(block => /^Anatomy\b/u.test(block))?.replace(/^[^\n]+\n+/u, '').trim() ?? text;
}

await mkdir(output, { recursive: true });
const index = [];
for (const name of (await readdir(source)).filter(file => /^(?:0[1-9]|1[0-6])-.*\.md$/u.test(file)).sort()) {
  const blueprint = join(source, name);
  const spec = await readFile(blueprint, 'utf8');
  const title = spec.split('\n')[0].replace(/^# /u, '');
  const number = name.slice(0, 2);
  const related = await Promise.all((evidence[number] ?? []).map(async ([directory, match]) =>
    (await screenshots(join(output, directory))).filter(file => match.test(basename(file)))));
  const files = [...new Map([...(await screenshots(join(output, number))), ...related.flat()]
    .map(file => [basename(file), file])).values()].sort((left, right) => basename(left).localeCompare(basename(right)));

  const pictures = files.map(file => {
    const caption = escape(basename(file, '.png'));
    const link = escape(relative(output, file));
    return `<figure><a href="${link}"><img src="${link}" alt="${caption}" loading="lazy"></a><figcaption>${caption}</figcaption></figure>`;
  });
  const filename = name.replace(/\.md$/u, '.html');
  const body = `<p><a href="index.html">All blueprints</a> · <a href="${pathToFileURL(blueprint).href}">Full blueprint</a> · <a href="${pathToFileURL(decisions).href}">Founder decisions</a></p>
<main><section><h2>Blueprint anatomy</h2>
<p>The founder decisions take precedence. Decision 6 uses the website’s BleibCard and a × on each removable pill. Decision 7 keeps the site’s switch styling at a 36 × 16 px desktop size.</p>
<pre>${escape(anatomy(spec))}</pre></section>
<section><h2>Real Chrome captures</h2>${pictures.join('\n') || '<p>Awaiting verified Chrome captures.</p>'}</section></main>`;
  await writeFile(join(output, filename), page(title, body));
  index.push(`<li><a href="${filename}">${escape(title)}</a> <small>${files.length} captures</small></li>`);
}
await writeFile(join(output, 'index.html'), page('bleib · AX blueprint review', `<ol>${index.join('\n')}</ol>`));
