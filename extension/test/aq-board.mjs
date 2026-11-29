import { access, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readDesign } from './design-tokens.mjs';

const artifacts = fileURLToPath(new URL('artifacts/phase07/', import.meta.url));
const root = resolve(process.argv[2] ?? join(artifacts, 'aq'));
const run = ['AR', 'AS', 'AT', 'AU', 'AV'].includes(root.split('/').at(-1)?.toUpperCase()) ? root.split('/').at(-1).toUpperCase() : 'AQ';
const cache = process.env.TMPDIR ?? '/home/roux/.cache/bleib-codex-tmp';
const comparisons = {
  'memories': ['Passwords for Mac', 'passwords.png'], 'memory-detail': ['Passwords for Mac', 'passwords.png'],
  'settings': ['macOS 27 System Settings', 'settings.jpg'], 'ais': ['macOS 27 System Settings', 'settings.jpg'],
  'review': ['Passwords for Mac', 'passwords.png'], 'sharing': ['Passwords for Mac', 'passwords.png'],
  'receipts': ['Passwords for Mac', 'passwords.png'],
};
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const exists = file => access(file).then(() => true, () => false);
const figure = (file, caption) => `<figure><figcaption>${escape(caption)}</figcaption><a href="${escape(file)}"><img src="${escape(file)}" alt="${escape(caption)}" loading="lazy"></a></figure>`;
const groups = new Map();
const folders = ['after/owner', 'after', 'owner', 'chrome', 'chrome/owner', 'chrome/popup', 'chrome/providers',
  'chrome/moments', 'chrome/guard', 'preview', 'desktop', 'gallery'];
if (['AT', 'AU', 'AV'].includes(run)) folders.push('vault', 'en-US/owner', 'en-US/popup', 'en-US/providers',
  'de-DE/owner', 'de-DE/popup', 'de-DE/providers', 'owner-only/owner');
for (const folder of folders) {
  for (const name of (await readdir(join(root, folder)).catch(() => [])).filter(name => name.endsWith('.png')).sort()) {
    const label = name.replace(/^(en-US|de-DE)-(light|dark)-/u, '').replace(/-(1280|1440|360)\.png$/u, '').replace(/\.png$/u, '');
    const key = folder + '/' + label;
    const entries = groups.get(key) ?? [];
    entries.push({ name, file: join(folder, name), label });
    groups.set(key, entries);
  }
}
const rows = [];
for (const [key, pictures] of groups) {
  const views = [];
  for (const { name, file, label } of pictures) {
    let before = join(artifacts, 'ao/after/extension/owner', name);
    let beforeLabel = run === 'AT' ? 'AR' : run === 'AS' ? 'Before AS' : 'AO';
    if (run === 'AS') {
      if (name.includes('-popup-')) before = join(artifacts, 'aq/chrome', name);
      else if (name.includes('-as-pills-') || name.includes('-as-sharing-compact-')) {
        before = join(artifacts, 'aq/after/owner', name.replace(/-as-(?:pills-(?:start|end)|sharing-compact)-/u, '-memory-detail-'));
      } else if (name.includes('-ap-review-') || name.includes('-ap-prompt-')) {
        before = join(artifacts, 'ap/after', basename(dirname(file)), name);
      }
    }
    if (run === 'AT') {
      const oldName = name.replace(/-settings-(?:overview|backup|suggestions|export|providerMemory|unlockMethods|chatAccess)-/u, '-backup-folder-active-');
      before = join(artifacts, 'ar/chrome', key.startsWith('chrome/guard/') ? join('guard', name) : oldName);
      if (oldName !== name) beforeLabel = 'AR · Settings with Backup expanded';
    }
    if (run === 'AU') {
      before = join(artifacts, 'at', dirname(file), name.replace('-au-pills-', '-as-pills-'));
      beforeLabel = 'AT';
    }
    if (run === 'AV') {
      before = name.includes('-av-chat-typing-')
        ? join(artifacts, 'au/owner-only/owner', name.replace('-av-chat-typing-', '-memory-new-'))
        : join(artifacts, 'au', dirname(file), name);
      beforeLabel = name.includes('-av-chat-typing-') ? 'AU · Inline editor' : 'AU';
    }
    const reference = comparisons[label] ??
      ((run === 'AT' || run === 'AU') && label.startsWith('settings-') ? comparisons.settings :
        run === 'AU' && label.startsWith('au-pills-') ? comparisons.memories : undefined);
    const referencePath = reference && join(cache, 'apple-ref', reference[1]);
    views.push(`<details><summary>${escape(name.replace(/\.png$/u, ''))}</summary><div class="board-pair">${[
      await exists(before) ? figure(relative(root, before), beforeLabel) : '',
      figure(file, run),
      referencePath && await exists(referencePath) ? figure(pathToFileURL(referencePath).href, reference[0] + ' · local reference') : '',
    ].join('')}</div></details>`);
  }
  rows.push(`<section><h2>${escape(key.replaceAll('/', ' · ').replaceAll('-', ' '))}</h2>${views.join('')}</section>`);
}
for (const name of ['import-timings', 'moment-timings', 'permission-warnings', 'native-site-prompts', 'detector-low-end', 'web-rp-evaluation']) {
  const data = await readFile(join(root, 'chrome', name + '.json'), 'utf8').catch(() => undefined);
  if (data) rows.unshift(`<section><h2>${escape(name.replaceAll('-', ' '))}</h2><pre>${escape(data)}</pre></section>`);
}
for (const [file, label] of [['memory-stress.json', 'Memory with layout instrumentation'], ['memory-budget.json', 'Low-end memory']]) {
  const data = await readFile(join(root, 'vault', file), 'utf8').catch(() => undefined);
  if (data) rows.unshift(`<section><h2>${label}</h2><pre>${escape(data)}</pre></section>`);
}
const store = relative(root, resolve(artifacts, '../../../assets/128.png'));
rows.push(`<section><h2>Extension artwork</h2><div class="board-icons">${figure(store, 'Store · 128 px')}${figure(store.replace('128.png', '16.png'), 'Toolbar · 16 px')}${figure(store.replace('128.png', '16-light.png'), 'Toolbar · light ink, 16 px')}</div></section>`);
const css = await readDesign();
await writeFile(join(root, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib · ${run} review</title>
<style>${css.replace(/@font-face\s*\{[^}]*\}/u, '')}
main { max-inline-size: var(--window-width); margin: auto; padding: var(--space-6); }
section { margin-block: var(--space-8); padding: var(--panel-inset); border-radius: var(--radius-group); background: var(--card); }
.board-pair, .board-icons { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: var(--section-gap); }
figure { margin: 0; min-inline-size: 0; }
img { display: block; max-inline-size: 100%; }
</style></head><body><main><h1>bleib · ${run} review</h1>
<p>Browser fixtures, English and German, light and dark. Expand a capture to compare.</p>
${run === 'AV' ? '<p><a href="site-parity/index.html">Compare the site’s switch, composer and pills with the extension</a></p><p><a href="av-review/index.html">Review the Chrome chat and switch captures</a></p>' : ''}
${rows.join('\n')}</main></body></html>`);
await writeFile(join(root, 'coverage.json'), JSON.stringify(Object.fromEntries([...groups].map(([key, items]) => [key, items.length])), null, 2) + '\n');
console.log(`Wrote ${join(root, 'index.html')} with ${[...groups.values()].reduce((n, files) => n + files.length, 0)} captures.`);
