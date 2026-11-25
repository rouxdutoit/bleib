import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const sites = ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'];
const icons = Object.fromEntries([16, 32, 48, 128].map(size => [size, `icons/${size}.png`]));
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function browser(target, folder, fixtureOrigin = '') {
  const outdir = `dist/${folder}`;
  await rm(outdir, { recursive: true, force: true });
  await mkdir(`${outdir}/icons`, { recursive: true });
  const matches = fixtureOrigin ? ['http://127.0.0.1/*'] : sites;
  const manifest = {
    manifest_version: 3, name: 'bleib', version: '0.1.0',
    default_locale: 'en',
    description: 'Save and use approved AI memory from your local bleib wallet.',
    permissions: ['storage', 'nativeMessaging', 'scripting'], host_permissions: matches,
    incognito: 'not_allowed',
    content_security_policy: { extension_pages: csp },
    commands: { 'add-details': { suggested_key: { default: 'Alt+Shift+U' }, description: '__MSG_addDetails__' } },
    action: { default_popup: 'popup.html', default_icon: icons },
    options_ui: { page: 'options.html', open_in_tab: true }, icons,
    ...(target === 'firefox' ? {
      background: { scripts: ['background.js'] },
      browser_specific_settings: { gecko: {
        id: 'bleib@bleib.dev', strict_min_version: '140.0',
        data_collection_permissions: { required: [
          'websiteContent', 'personalCommunications', 'browsingActivity', 'personallyIdentifyingInfo',
          'locationInfo', 'healthInfo', 'financialAndPaymentInfo', 'authenticationInfo',
        ] },
      } },
    } : { background: { service_worker: 'background.js' }, minimum_chrome_version: '116' }),
  };
  await build({
    entryPoints: ['src/background.ts', 'src/content.ts', 'src/panel.ts', 'src/owner.ts'],
    bundle: true, minifySyntax: true, format: 'iife', target: ['chrome116', 'firefox140'], outdir,
    define: { FIXTURE_ORIGIN: JSON.stringify(fixtureOrigin) },
    loader: { '.css': 'text', '.woff2': 'binary' },
  });
  for (const [locale, description] of [['en', 'Add suggested details'], ['de', 'Vorgeschlagene Angaben hinzufügen']]) {
    const folder = `${outdir}/_locales/${locale}`;
    await mkdir(folder, { recursive: true });
    await writeFile(`${folder}/messages.json`, JSON.stringify({ addDetails: { message: description } }) + '\n');
  }
  await Promise.all([
    writeFile(`${outdir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n'),
    cp('assets/fonts', `${outdir}/fonts`, { recursive: true }),
    cp('src/font.css', `${outdir}/font.css`),
    cp('src/design.css', `${outdir}/design.css`),
    cp('src/owner.css', `${outdir}/owner.css`),
    cp('src/owner-icons', `${outdir}/owner-icons`, { recursive: true }),
    writeFile(`${outdir}/owner.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title><link rel="stylesheet" href="font.css"><link rel="stylesheet" href="design.css"><link rel="stylesheet" href="owner.css"><script defer src="owner.js"></script></head><body class="owner"><main id="app"></main></body></html>
`),
    ...Object.values(icons).map(path => cp(`assets/${path.split('/').at(-1)}`, `${outdir}/${path}`)),
    ...['popup', 'options', 'fill'].map(surface => writeFile(`${outdir}/${surface}.html`,
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title><link rel="stylesheet" href="font.css"><link rel="stylesheet" href="design.css"><script defer src="panel.js"></script></head><body class="${surface}"><main id="app"></main></body></html>\n`)),
  ]);
}

if (process.env.BLEIB_FIXTURE_ORIGIN) {
  const fixtureOrigin = new URL(process.env.BLEIB_FIXTURE_ORIGIN);
  if (fixtureOrigin.origin !== process.env.BLEIB_FIXTURE_ORIGIN ||
      fixtureOrigin.hostname !== '127.0.0.1' || fixtureOrigin.protocol !== 'http:') throw new Error('Use a local HTTP fixture origin.');
  await browser('chrome', 'fixture-chrome', fixtureOrigin.origin);
  await browser('firefox', 'fixture-firefox', fixtureOrigin.origin);
} else {
  await Promise.all([
    browser('chrome', 'chrome'),
    browser('firefox', 'firefox'),
    build({ entryPoints: ['src/probe.ts'], bundle: true, format: 'iife', globalName: 'BleibProbe',
      outfile: 'dist/watcher/probe.js', define: { FIXTURE_ORIGIN: '""' } }),
  ]);
}
