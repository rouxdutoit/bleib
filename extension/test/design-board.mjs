import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { basename, join, relative, resolve } from 'node:path';
import { readDesign } from './design-tokens.mjs';

const root = resolve(process.argv[2] ?? 'test/artifacts/phase07/ak');
const historical = resolve(root, '..', 'after');
const comparison = process.argv[3] ? resolve(process.argv[3]) : undefined;
const run = path => basename(path).toUpperCase();
const baselineLabel = comparison ? `Before · Run ${run(resolve(comparison, '..'))}` : 'Before';
const currentLabel = comparison ? `After · Run ${run(root)}` : 'After';
const hig = 'https://developer.apple.com/design/human-interface-guidelines/';
const sections = [
  ['From first run to your bleib', 'vault', ['first-run', 'first-passkey', 'other-options', 'first-passphrase', 'passkey-fallback', 'first-backup',
    'first-recovery-kit', 'first-confirmation'], 'setup',
  '22/26 Bold heading; 15/20 instructions; One primary and one Other Options trigger; 8 px action gap; Separate backup and kit'],
  ['Lock and recovery', 'vault', ['passkey-lock', 'recovery-unlock', 'recovery-unlock-error', 'recovery-unlock-selected', 'settings-recovery-kit', 'restore', 'restore-selected'], 'sheets',
  'Constrained dialog; 24 px inset; Capsule push buttons; Native file chooser and selected name; Cancel leads'],
  ['Composer and About me', 'extension', ['first-share', 'share-offer', 'added', 'always-on', 'automatic-chip',
    'chatgpt-offer', 'claude-offer', 'gemini-offer'], 'popovers',
  'Anchored to the draft; 13/16 title; 12/15 pills; 24 px remove target; Yellow completion tick'],
  ['Saving in chat', 'extension', ['quiet-save', 'save-offer', 'saved', 'chatgpt-quiet-save', 'claude-quiet-save', 'gemini-quiet-save', 'chatgpt-save-offer', 'claude-save-offer', 'gemini-save-offer'], 'notifications',
  '16 px radius; 12 px inset; Everyday Undo in place; Private and uncertain save ask first'],
  ['Toolbar module', 'extension', ['popup', 'options'], 'toolbar',
  '368 px maximum popup; One status region; Leading symbols and labelled shortcuts'],
  ['Import and Memory', 'extension', ['import-summary', 'import-chatgpt', 'import-claude', 'import-gemini', 'memory-guide'], 'settings',
  'Native file picker; Direct preview; Separate sensitive review; Readable provider instructions'],
  ['Memories and Settings', 'extension/owner', ['memories', 'review', 'memory-detail', 'edit', 'ais', 'settings', 'language-menu', 'language-menu-keyboard',
    'suggestions-sheet', 'suggestions-reset', 'chat-access-sheet', 'chat-access-off',
    'locked', 'passphrase-recovery', 'unlock-methods'], 'settings',
  'Filled sidebar selection and content-aligned toolbar; Bare symbols; Section headings above rounded groups; Dividers start at labels; Full-width lists and bounded forms; One action per Settings sheet'],
  ['Receipts', 'extension/owner', ['receipts'], 'settings',
  '26/32 weekly figure; Visible filter selection; Exact details and receipt fingerprint'],
  ['Alerts', 'extension/owner', ['sharing-card', 'sharing-allowed-card', 'delete-card'], 'alerts',
  'Leading copy; Preferred action trails; Red destructive action; Exact detail and proof'],
  ['Shared desktop renderer', 'desktop', ['native-unlock', 'settings-and-recovery', 'typed-deletion-confirmation',
    'sensitive-sharing-alert', 'receipt-and-summary', 'memories', 'memory-editor', 'data-import', 'empty-memories'], 'settings',
  'Same library and desktop type ramp; Native bridge and system dialogs'],
  ['Component gallery', 'gallery', ['gallery', 'gallery-menu', 'gallery-popover', 'gallery-sheet', 'gallery-alert'], 'menus',
  'Primary, secondary and plain capsule buttons; Bilingual fields; Menu type-ahead and Escape; Both appearances'],
];

if (run(root) === 'AO') sections.unshift(
  ['Your bleib', 'extension/owner', ['memories', 'memory-category', 'memory-search', 'memory-meaning-search',
    'memory-no-results', 'memory-detail', 'memory-context', 'memory-sort', 'edit', 'memory-new', 'memory-delete',
    'memory-empty', 'memory-collapsed', 'duplicate-review', 'learned-default', 'memory-nudge'], 'passwords',
  '352 px list and independent details; 44 px compact rows; No desktop disclosure chevrons; One selected category; Local assistance and undo'],
);

const sources = {
  passwords: ['Apple Passwords guide and artwork', 'https://support.apple.com/en-au/guide/passwords/mchl901b1b95/3.0/mac/27',
    'Public reference for the three-pane layout, search, sort, selection and editable detail.', 'apple-passwords.png'],
  setup: ['Setup Assistant and Apple Account', 'https://support.apple.com/guide/macbook-pro/set-up-your-mac-apd831707cb3/2026/mac/27',
    'Apple Account Sign In measured 17/20 at 44 px. Setup Assistant shows discrete choices.', 'apple-account.png'],
  sheets: ['Mac sheets and iCloud', hig + 'sheets', 'Centered window-modal sheet. iCloud Sign In measured 19/20 at 44 px.', 'apple-icloud.png'],
  popovers: ['Mac popovers', hig + 'popovers', 'Position the transient card near the action it belongs to. Compact dimensions are derived.'],
  notifications: ['Mac notifications', 'https://support.apple.com/guide/mac-help/get-notifications-mchle7f8a9b0/mac', 'A brief, readable banner with an action. The banner stays by the draft for Undo.'],
  toolbar: ['Passwords in the menu bar', 'https://support.apple.com/guide/passwords/menu-bar-mchldd5eb88d/mac', 'Compact module with shortcuts into the main app. Width is derived.'],
  settings: ['System Settings on macOS 27', 'https://support.apple.com/en-za/guide/mac-help/mh15217/27/mac/27',
    'Leading edge sidebar, grouped forms and trailing accessories. Body text 13/16 from HIG Typography.'],
  alerts: ['Mac alerts', hig + 'alerts', 'Cancel leads in a row. Put the default action last. Sheet and alert geometry is derived.'],
  menus: ['macOS 27 menus', hig + 'menus', 'Short groups with separators and a checked choice. Only the active row receives a fill. The 24 px web rows and 8 px inset are derived.'],
};

function image(folder, locale, color, state, width, phase) {
  const tag = ['desktop', 'gallery'].includes(folder) ? locale.slice(0, 2) : locale;
  const names = [`${tag}-${color}-${state}-${width}`];
  if (folder === 'gallery' && state !== 'gallery') names.unshift(`${tag}-${color}-gallery-${width}-${state.slice(8)}`);
  const exact = phase === 'before' && comparison ? join(comparison, folder) : join(root, phase, folder);
  const paths = names.map(name => join(exact, name + '.png'));
  if (phase === 'before' && !comparison && width !== 1440) {
    const baseline = join(historical, folder);
    paths.push(...names.map(name => join(baseline, name + '.png')));
    // Phase 7's legacy extension filenames omit width for the canonical capture.
    if (width === 360 && folder === 'extension') paths.push(join(baseline, `${tag}-${color}-${state}.png`));
    if (folder === 'extension/owner' && state === 'memories' && width === 360) paths.push(join(baseline, `${tag}-${color}-memories-mobile.png`));
  }
  const found = paths.find(existsSync);
  return found && relative(root, found);
}

function preview(file, label, missing) {
  return file
    ? `<a href="${file}"><img alt="${label}" loading="lazy" src="${file}"></a>`
    : `<p>${missing}</p>`;
}
function variants(folder, state) {
  const previews = [];
  const comparePasswords = run(root) === 'AO' && folder === 'extension/owner' &&
    (/^(?:memory-|memories$|edit$|duplicate-review$|learned-default$)/u).test(state);
  const widths = comparePasswords ? state === 'memory-collapsed' ? [360] : [1280, 1440] : [1280, 1440, 360];
  for (const width of widths) for (const locale of ['en-US', 'de-DE']) for (const color of ['light', 'dark']) {
    const after = image(folder, locale, color, state, width, 'after');
    const exact = image(folder, locale, color, state, width, 'before');
    const before = exact || comparePasswords && image(folder, locale, color, 'memories', width, 'before');
    const label = before && !exact ? baselineLabel + ' · full list' : baselineLabel;
    const reference = 'references/apple-passwords.png';
    const third = comparePasswords && existsSync(join(root, reference)) ?
      '<figure><figcaption>Apple Passwords · reference</figcaption>' + preview(reference, 'Apple Passwords public support screenshot', '') + '</figure>' : '';
    const baseline = folder !== 'gallery' ? `<figure><figcaption>${label}</figcaption>${preview(before, 'Before', 'Baseline capture unavailable for this variant.')}</figure>` : '';
    previews.push(`<details><summary>${locale} · ${color} · ${width} px</summary><div class="board-pair">
      ${third}${baseline}
      <figure><figcaption>${currentLabel}</figcaption>${preview(after, 'After', 'Capture unavailable for this variant.')}</figure></div></details>`);
  }
  return previews.join('\n');
}

const content = sections.map(([title, folder, states, source, checks], index) => {
  const [label, url, measurement, sourceImage] = sources[source];
  const referenceRoot = source === 'passwords' ? join(root, 'references') : comparison ? resolve(comparison, '..', 'references') : join(root, 'references');
  const referencePath = sourceImage && [referenceRoot, resolve(root, '..', 'ak', 'references')]
    .map(directory => join(directory, sourceImage)).find(existsSync);
  const file = referencePath && relative(root, referencePath);
  return `<section id="surface-${index}"><h2>${title}</h2>
    <p>${measurement} <a href="${url}">${label}</a></p>
    ${file ? preview(file, label, '') : ''}
    ${source === 'passwords' && existsSync(join(root, 'references/bitwarden-desktop.jpg')) ?
      preview('references/bitwarden-desktop.jpg', 'Bitwarden desktop official guide', '') : ''}
    ${source === 'passwords' && existsSync(join(root, 'references/bitwarden-web.jpg')) ?
      preview('references/bitwarden-web.jpg', 'Bitwarden web vault official guide', '') : ''}
    <ul>${checks.split('; ').map(check => `<li>${check}</li>`).join('')}</ul>
    ${states.map(state => `<h3>${state.replaceAll('-', ' ')}</h3>${variants(folder, state)}`).join('')}
    </section>`;
}).join('\n');
const index = sections.map(([title], index) => `<li><a href="#surface-${index}">${title}</a></li>`).join('');
const buttonCrops = ['add', 'always-add', 'undo'].map(action => {
  const pairs = [];
  for (const width of [1280, 1440]) for (const locale of ['en', 'de']) for (const mode of ['light', 'dark']) {
    const suffix = `${locale}-${mode}-${action}-${width}.png`;
    const figures = ['site', 'product'].map(kind => {
      const file = join('after', 'buttons', kind, suffix);
      const label = kind === 'site' ? 'Site stylesheet reference' : 'Product component';
      return `<figure><figcaption>${label}</figcaption>${preview(existsSync(join(root, file)) && file, label, 'Capture unavailable.')}</figure>`;
    });
    pairs.push(`<details><summary>${locale} · ${mode} · ${width} px</summary><div class="board-pair">${figures.join('')}</div></details>`);
  }
  return `<h3>${action.replaceAll('-', ' ')}</h3>${pairs.join('')}`;
}).join('');
const showButtons = existsSync(join(root, 'after', 'buttons'));
const buttonSection = showButtons ? `<section id="button-comparison"><h2>Site and product buttons</h2>
<p>The reference applies the checked-out site’s approved button classes to the same localized labels as the product gallery. Each pair has the same computed capsule, typography, padding, gap and material.</p>${buttonCrops}</section>` : '';
const css = [
  'body{max-width:var(--window-width);margin:auto;padding:var(--space-6)}',
  'main{inline-size:100%;padding:0}',
  'section{margin-block:var(--space-8);padding:var(--panel-inset);border-radius:var(--radius-group);background:var(--card)}',
  'details{padding:var(--space-2)} summary{cursor:pointer}',
  '.board-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--section-gap)}',
  '.board-pair:has(> :nth-child(3)){grid-template-columns:repeat(3,minmax(0,1fr))}',
  'figure{margin:0} figcaption{font-weight:var(--weight-semibold);margin-block:var(--space-2)} img{display:block;max-width:100%;max-height:var(--dialog-max-height);object-fit:contain;object-position:top left}',
  '@media(max-width:40rem){body{padding:var(--space-4)}.board-pair,.board-pair:has(> :nth-child(3)){grid-template-columns:1fr}}',
].join('\n');
await mkdir(root, { recursive: true });
await writeFile(join(root, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib desktop design board</title>
<style>${(await readDesign()).replace(/@font-face\s*\{[^}]*\}/u, '')}\n${css}</style>
<main><h1>bleib desktop design board</h1><p>Desktop measurements at 1280 × 800 and 1440 × 900. 360 px captures document reflow. ${comparison ? `${baselineLabel}. ${currentLabel}.` : 'Baseline uses the frozen Phase 7 and Run AK fixture captures.'}</p>
<nav aria-label="Surfaces"><ul>${showButtons ? '<li><a href="#button-comparison">Site and product buttons</a></li>' : ''}${index}</ul></nav>${buttonSection}${content}</main></html>`);
console.log('Wrote ' + join(root, 'index.html'));
