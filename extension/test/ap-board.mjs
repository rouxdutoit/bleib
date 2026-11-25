import { readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDesign } from './design-tokens.mjs';

const path = fileURLToPath(new URL('artifacts/phase07/ap', import.meta.url));
const root = resolve(process.argv[2] ?? path);
const variants = new Map();
for (const folder of ['owner', 'providers', 'popup']) for (const file of await readdir(join(root, 'after', folder)).catch(() => [])) {
  const match = /^(en-US|de-DE)-(light|dark)-(ap-[a-z0-9-]+)-(1280|1440|360)\.png$/u.exec(file);
  if (!match) continue;
  const [, locale, mode, state, width] = match;
  const next = variants.get(state) ?? [];
  next.push({ locale, mode, width, file: join('after', folder, file) });
  variants.set(state, next);
}

const groups = [
  ['First experience', ['provider-picker', 'chat-access']],
  ...['chatgpt', 'claude', 'gemini'].map(site => [site, ['first-prompt', 'prompt', 'review', 'saved', 'turn-off', 'highlight', 'off', 'try', 'next'].map(state => state + '-' + site)]),
  ['Adding your first memory to a message', ['first-add', 'first-added']],
  ...['chatgpt', 'claude', 'gemini'].map(site => [site + ' full export', ['export-steps', 'export-waiting', 'popup-waiting', 'popup-arrived', 'export-file', 'export-imported'].map(state => state + '-' + site)]),
  ['Preferences', ['pin', 'import-prefilled', 'question-1', 'edit-pill', 'question-2', 'question-3', 'question-4', 'question-5', 'custom', 'question-summary', 'question-saved']],
];
const label = value => value.replaceAll('-', ' ');
const figure = (file, name) => `<figure><figcaption>${name}</figcaption><a href="${file}"><img loading="lazy" src="${file}" alt="${name}"></a></figure>`;
const checks = [
  'Backup and recovery confirmation precede the provider choice.',
  'Review uses the shared form, pills, buttons and yellow completion tick.',
  'Provider guidance uses the shadow-root card and a tokenized outline.',
  'Pill choices support Tab, arrows, Space, Return and Escape.',
];
const panes = groups.map(([heading, states]) => `<section><h2>${heading}</h2>${states.flatMap(state => {
  const photos = variants.get('ap-' + state);
  if (!photos?.length) return [];
  return `<h3>${label(state)}</h3>${photos.sort((a, b) => a.locale.localeCompare(b.locale) || a.width.localeCompare(b.width) || a.mode.localeCompare(b.mode))
    .map(({ locale, mode, width, file }) => {
      const before = state === 'provider-picker' ? figure(`../ao/after/vault/${locale}-${mode}-first-confirmation-${width}.png`, 'AO setup confirmed') : '';
      return `<details><summary>${locale} · ${mode} · ${width} px</summary><div class="board-pair">${before}${figure(file, label(state))}</div></details>`;
    }).join('')}`;
}).join('')}</section>`).join('\n');
const css = await readDesign();
await writeFile(join(root, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib · import tour review</title>
<style>${css.replace(/@font-face\s*\{[^}]*\}/u, '')}
main { max-inline-size: var(--window-width); margin: auto; padding: var(--space-6); }
section { margin-block: var(--space-8); padding: var(--panel-inset); border-radius: var(--radius-group); background: var(--card); }
.board-pair { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: var(--section-gap); }
figure { margin: 0; }
img { display: block; max-inline-size: 100%; }
</style>
<main><h1>bleib import tour</h1><p>Fixture captures in English and German, light and dark, at 1280 × 800 and 1440 × 900.</p>
<ul>${checks.map(check => `<li>${check}</li>`).join('')}</ul>
<p>Steps and test results are recorded in <a href="../../../../../docs/design/ap-onboarding.md">the run notes</a>.</p>
${panes}</main></html>`);
const manifest = Object.fromEntries([...variants].map(([key, value]) => [key, value.length]));
await writeFile(join(root, 'coverage.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Wrote ${join(root, 'index.html')} from ${Object.values(manifest).reduce((sum, n) => sum + n, 0)} captures.`);
