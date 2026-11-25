import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? 'test/artifacts/phase07');
const design = await readFile(new URL('../src/ui/design.css', import.meta.url), 'utf8');
const sections = [
  ['Composer suggestions', 'extension', ['first-share', 'share-offer', 'added', 'always-on'],
    'Floating card near the draft; One prominent action; Undo after adding'],
  ['About me', 'extension', ['automatic-chip'],
    'Single-line attachment label; Trailing remove control; Composer stays editable'],
  ['Saving in chat', 'extension', ['quiet-save', 'save-offer', 'saved'],
    'Quiet everyday save with Undo; Sensitive save asks in place; Saved action shows the tick'],
  ['Toolbar popup', 'extension', ['popup'],
    'Menu-bar module; Status above shortcuts; Leading symbols and trailing disclosures'],
  ['Memory guide and import', 'extension', ['memory-guide', 'import-summary'],
    'Grouped information; Live status; Identifiable private rows'],
  ['Owner app', 'extension/owner', ['memories', 'review', 'memory-detail', 'ais', 'settings', 'locked', 'passphrase-recovery'],
    'Wide sidebar and narrow navigation; Leading large titles; Search and grouped lists'],
  ['Receipts', 'extension/owner', ['receipts'],
    'Weekly count leads the widget; Visible filter selection; Exact details remain accessible'],
  ['Passkey setup and recovery', 'vault', ['first-passkey', 'passkey-fallback', 'passkey-lock', 'recovery-unlock'],
    'One prominent action; Passphrase fallback in place; Recovery opens in a separate dialog with Cancel'],
  ['Welcome and passphrase', 'vault', ['first-run', 'first-passphrase'],
    'Standalone ink mark and three feature rows; Full-width Continue; Separate credential step'],
  ['Backup and restore', 'vault', ['first-backup', 'first-recovery-kit', 'first-confirmation', 'first-ready', 'restore'],
    'One primary action per step; Separate recovery kit and confirmation; Native file inputs'],
  ['Sharing and deletion alerts', 'extension/owner', ['sharing-card', 'sharing-allowed-card', 'delete-card'],
    'Leading title and short message; Stacked actions and hairlines; Red deletion and required proof'],
  ['Desktop renderer', 'desktop', ['native-unlock', 'settings-and-recovery', 'typed-deletion-confirmation', 'sensitive-sharing-alert', 'receipt-and-summary', 'memories'],
    'Same owner CSS and hierarchy; Native bridge and system dialogs'],
];

function image(phase, folder, locale, color, state, width) {
  const tag = folder === 'desktop' ? locale.slice(0, 2) : locale;
  const names = [
    [tag, color, state, width].join('-'),
    [tag, color, state === 'memories' && width === 360 ? 'memories-mobile' : state].join('-'),
    [tag, state].join('-'),
  ];
  return names.map(name => join(phase, folder, name + '.png')).find(path => existsSync(join(root, path)));
}

function pairs(folder, state) {
  const variants = [];
  for (const locale of ['en-US', 'de-DE']) for (const color of ['light', 'dark']) for (const width of [360, 1280]) {
    const after = image('after', folder, locale, color, state, width);
    if (!after) continue;
    const earlierSetup = state === 'first-passphrase' ? 'first-run' :
      ['first-recovery-kit', 'first-confirmation', 'first-ready'].includes(state) ? 'first-backup' : state;
    const before = image('before', folder, locale, color, earlierSetup, width);
    const preview = (file, label) => file
      ? '<a href="' + file + '"><img alt="' + label + '" loading="lazy" src="' + file + '"></a>'
      : '<p>See the related screen on this board.</p>';
    variants.push('<details><summary>' + locale + ' · ' + color + ' · ' + width + ' px</summary>' +
      '<div class="pair"><figure><figcaption>Before</figcaption>' + preview(before, 'Before') +
      '</figure><figure><figcaption>After</figcaption>' + preview(after, 'After') + '</figure></div></details>');
  }
  return variants.join('');
}

const content = sections.map(([title, folder, states, checks], index) => {
  const checklist = checks.split('; ').map(check => '<li>' + check + '</li>').join('');
  const frames = states.map(state => {
    const entries = pairs(folder, state);
    return entries ? '<h3>' + state.replaceAll('-', ' ') + '</h3>' + entries : '';
  }).join('');
  return '<section id="surface-' + index + '"><h2>' + title + '</h2><ul>' + checklist + '</ul>' + frames + '</section>';
}).join('');
const index = sections.map(([title], part) => '<li><a href="#surface-' + part + '">' + title + '</a></li>').join('');
const css = [
  'body{font:16px/1.5 system-ui,sans-serif;max-width:76rem;margin:auto;padding:2rem}',
  'main{inline-size:100%;padding:0}',
  'section{margin:2rem 0;padding:1.5rem;border-radius:1rem;background:var(--card)}',
  'details{padding:.5rem} summary{cursor:pointer}',
  '.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem}',
  'figure{margin:0} figcaption{font-weight:600;margin:.5rem 0} img{display:block;max-width:100%;max-height:44rem;object-fit:contain;object-position:top left}',
  '@media(max-width:40rem){body{padding:1rem}.pair{grid-template-columns:1fr}}',
].join('\n');
await writeFile(join(root, 'index.html'), '<!doctype html><html lang="en"><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib before and after</title>' +
  '<style>' + design + '\n' + css + '</style><main><h1>bleib before and after</h1><p>Open a row to inspect the offline fixture captures.</p>' +
  '<nav aria-label="Surfaces"><ul>' + index + '</ul></nav>' + content + '</main></html>');
console.log('Wrote ' + join(root, 'index.html'));
