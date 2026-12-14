import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import replyModes from './src/import-reply-modes.json' with { type: 'json' };
import { graniteBundle, packageGranite } from './granite-build.mjs';
import { bundledPackages, noticeFile, thirdPartyNotices } from './tools/third-party.mjs';

const installationSite = 'https://bleib.dev/*';
const sites = ['https://chatgpt.com/*', 'https://claude.ai/*', 'https://gemini.google.com/*'];
const sizes = [16, 19, 32, 38, 48, 96, 128];
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const pilotKey = (await readFile('assets/chrome-pilot-key.txt', 'utf8')).trim();
const release = process.argv.includes('--release');
const icons = Object.fromEntries(sizes.map(size => [size, `icons/${size}.png`]));
const favicon = '<link rel="icon" href="icons/32.png" sizes="32x32">';
const colorScheme = '<meta name="color-scheme" content="light dark">';
const csp = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const policy = csp.replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self';");
// The private ask is bleib's own page in a frame on the AIs' pages; it is the only page they may load (it alone is
// web-accessible), so only the AIs' origins may be its ancestors. Every other page still can't be framed at all.
const framedBy = origins => policy.replace("frame-ancestors 'none'", `frame-ancestors ${origins.join(' ')}`);
// Extension pages take their policy from the manifest; only the desktop owner, which has no manifest, carries a meta policy.
const metaPolicy = policy.replace("; frame-ancestors 'none'", "");
const ownerPage = meta => `<!doctype html><html lang="en"><head><meta charset="utf-8">${colorScheme}${meta ? `<meta http-equiv="Content-Security-Policy" content="${metaPolicy}">` : ''}<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title>${favicon}<link rel="stylesheet" href="design.css"><script defer src="owner.js"></script></head><body class="owner"><main id="app"></main></body></html>\n`;
const granite = process.env.BLEIB_DESKTOP_OWNER || process.env.BLEIB_PREVIEW === '1' ||
  process.env.BLEIB_FIXTURE_SUITE === 'firefox' ? undefined : await graniteBundle();
const modelDefines = model => ({
  GRANITE_ENABLED: JSON.stringify(Boolean(model)),
  GRANITE_FLOORS: JSON.stringify(model?.floors ?? []),
});

// The notices list every npm package esbuild bundled; the package check compares them with this list.
async function writeNotices(outdir, folder, metafiles, model) {
  const packages = await bundledPackages(metafiles);
  await mkdir('dist/third-party', { recursive: true });
  await Promise.all([
    writeFile(`${outdir}/${noticeFile}`, await thirdPartyNotices(packages, { model })),
    writeFile(`dist/third-party/${folder}.json`, JSON.stringify(packages.map(({ name, version, license }) => ({ name, version, license })), null, 2) + '\n'),
  ]);
}

async function browser(target, folder, fixtureOrigin = '') {
  const copyOnly = fixtureOrigin ? process.env.BLEIB_FIXTURE_COPY_ONLY_IMPORT ?? '' : '';
  if (copyOnly && !Object.hasOwn(replyModes, copyOnly)) throw new Error('Unknown copy-only import fixture provider.');
  const clipboardImport = target === 'chrome' && (copyOnly || Object.values(replyModes).includes(false));
  const outdir = `dist/${folder}`;
  await rm(outdir, { recursive: true, force: true });
  await mkdir(`${outdir}/icons`, { recursive: true });
  const matches = fixtureOrigin ? ['http://127.0.0.1/*'] : sites;
  const model = target === 'chrome' ? granite : undefined;
  // The components sheet ships only in the developer gallery build and the local preview, never in a store build.
  const gallery = folder === 'ui-dev' || folder === 'preview';
  const siteMarker = folder !== 'preview';
  const manifest = {
    manifest_version: 3, name: 'bleib', version,
    default_locale: 'en',
    description: '__MSG_extensionDescription__',
    permissions: ['storage', 'scripting', 'unlimitedStorage', 'downloads', 'idle', 'contextMenus', 'alarms', ...(model ? ['offscreen'] : [])],
    // Passkeys use bleib.dev as their relying party, so its access is granted at install and never prompts mid-ceremony.
    host_permissions: [...matches, installationSite],
    ...(siteMarker && target === 'chrome' ? { content_scripts: [{ matches: ['https://bleib.dev/key/*'],
      js: ['site-installation-marker.js'], run_at: 'document_start' }] } : {}),
    optional_permissions: ['nativeMessaging', ...(clipboardImport ? ['clipboardRead'] : [])],
    incognito: 'not_allowed',
    content_security_policy: { extension_pages: framedBy(fixtureOrigin ? [fixtureOrigin, ...sites.map(site => site.slice(0, -2))] : sites.map(site => site.slice(0, -2))) },
    // The private ask's frame (private-ask-view.ts): only the AIs' pages may load it, and in Chrome only at an address
    // that changes every session, so a page can't load it by itself.
    web_accessible_resources: [{ resources: ['private-ask.html'], matches,
      ...(target === 'chrome' ? { use_dynamic_url: true } : {}) }],
    // Lock bleib works from any tab, as a Mac app's menu key equivalent does. Chrome allows four suggested keys; bleib uses two.
    commands: {
      'add-details': { suggested_key: { default: 'Alt+Shift+U' }, description: '__MSG_addDetails__' },
      lock: { suggested_key: { default: 'Alt+Shift+L' }, description: '__MSG_lockBleib__' },
    },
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
    } : { background: { service_worker: 'background.js' }, minimum_chrome_version: '116',
      ...(!fixtureOrigin ? { externally_connectable: { matches: [installationSite] } } : {}), ...(!fixtureOrigin ? { key: pilotKey } : {}) }),
  };
  const { metafile } = await build({
    entryPoints: ['src/background.ts', 'src/content.ts', 'src/panel.ts', 'src/options.ts', 'src/owner.ts', 'src/vault-proof-worker.ts', 'src/private-ask.ts',
      ...(model ? ['src/model-host.ts'] : []), ...(siteMarker ? ['src/site-installation-marker.ts'] : []), ...(gallery ? ['src/ui/gallery.ts'] : [])],
    // The Material Symbols licence ships once, in THIRD-PARTY-NOTICES.txt, not again at the end of every bundle.
    bundle: true, minify: true, legalComments: 'none', format: 'iife', target: ['chrome116', 'firefox140'], outdir,
    define: { FIXTURE_ORIGIN: JSON.stringify(fixtureOrigin), FIREFOX: JSON.stringify(target === 'firefox'), DESKTOP_OWNER: 'false',
      FIXTURE_COPY_ONLY_IMPORT: JSON.stringify(copyOnly), ...modelDefines(model) },
    loader: { '.css': 'text', '.svg': 'text', '.woff2': 'binary', '.wasm': 'binary' }, metafile: true,
  });
  const metafiles = [metafile, ...(model ? [await packageGranite(outdir, model)] : [])];
  await writeNotices(outdir, folder, metafiles, Boolean(model));
  // The Alt+Shift+U command's name is tip-catalog.ts addFromBleib, as its tip and Keyboard Shortcuts show it.
  for (const [locale, shortcut, lock, description] of [
    ['en', 'Add from bleib', 'Lock bleib', 'bleib automatically adds helpful details to ChatGPT, Claude and Gemini, while your memory stays encrypted on your device.'],
    ['de', 'Aus bleib einfügen', 'bleib sperren', 'bleib ergänzt ChatGPT, Claude und Gemini automatisch um passende Angaben. Dein Gedächtnis bleibt verschlüsselt bei dir.'],
  ]) {
    const folder = `${outdir}/_locales/${locale}`;
    await mkdir(folder, { recursive: true });
    await writeFile(`${folder}/messages.json`, JSON.stringify({ addDetails: { message: shortcut }, lockBleib: { message: lock }, extensionDescription: { message: description } }) + '\n');
  }
  await Promise.all([
    writeFile(`${outdir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n'),
    ...(release ? [cp('../LICENSE', `${outdir}/LICENSE`), cp('assets/SUPPORT.txt', `${outdir}/SUPPORT.txt`)] : []),
    cp('node_modules/argon2-browser/LICENSE', `${outdir}/LICENSE-argon2-browser`),
    cp('assets/LICENSE-argon2-reference', `${outdir}/LICENSE-argon2-reference`),
    cp('picker', `${outdir}/picker`, { recursive: true, filter: path => !release || !path.endsWith('/README.md') }),
    cp('assets/fonts', `${outdir}/fonts`, { recursive: true }),
    cp('src/ui/design.css', `${outdir}/design.css`),
    cp('src/owner-icons', `${outdir}/owner-icons`, { recursive: true }),
    writeFile(`${outdir}/owner.html`, ownerPage(false)),
    ...(model ? [writeFile(`${outdir}/model-host.html`, '<!doctype html><meta charset="utf-8"><script src="model-host.js"></script>\n')] : []),
    writeFile(`${outdir}/private-ask.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8">${colorScheme}<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title><link rel="stylesheet" href="design.css"><script defer src="private-ask.js"></script></head><body class="private-ask-page"></body></html>\n`),
    ...(gallery ? [writeFile(`${outdir}/ui-gallery.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8">${colorScheme}<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title>${favicon}<link rel="stylesheet" href="design.css"><script defer src="ui/gallery.js"></script></head><body class="owner"><main id="app"></main></body></html>\n`)] : []),
    ...sizes.map(size => cp(`assets/${size}.png`, `${outdir}/icons/${size}.png`)),
    writeFile(`${outdir}/options.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>bleib</title>${favicon}<script defer src="options.js"></script></head><body></body></html>\n`),
    ...['popup', 'fill', ...(fixtureOrigin ? ['fixture-options'] : [])].map(surface => writeFile(`${outdir}/${surface}.html`,
      `<!doctype html><html lang="en"><head><meta charset="utf-8">${colorScheme}<meta name="viewport" content="width=device-width, initial-scale=1"><title>bleib</title>${favicon}<link rel="stylesheet" href="design.css"><script defer src="panel.js"></script></head><body class="${surface === 'fixture-options' ? 'options' : surface}"><main id="app"></main></body></html>\n`)),
  ]);
}

if (release) {
  await Promise.all([browser('chrome', 'chrome'), browser('firefox', 'firefox')]);
} else if (process.env.BLEIB_DESKTOP_OWNER) {
  const owner = 'dist/desktop-owner';
  await mkdir(owner, { recursive: true });
  await Promise.all(['design.css', 'fonts', 'owner-icons', 'icons'].map(name =>
    cp(`dist/chrome/${name}`, `${owner}/${name}`, { recursive: true })));
  await writeFile(`${owner}/owner.html`, ownerPage(true));
  const { metafile } = await build({
    entryPoints: ['src/owner.ts'], bundle: true, minifySyntax: true, format: 'iife', target: 'es2022', metafile: true,
    loader: { '.svg': 'text' },
    outfile: 'dist/desktop-owner/owner.js', define: { FIXTURE_ORIGIN: '""', FIREFOX: 'true', DESKTOP_OWNER: 'true', ...modelDefines() },
    plugins: [{ name: 'desktop-owner-bridge', setup(plugin) {
      plugin.onResolve({ filter: /^\.\/owner-transport$/ }, () => ({ path: resolve('src/desktop-transport.ts') }));
    } }],
  });
  await writeNotices(owner, 'desktop-owner', [metafile], undefined);
} else if (process.env.BLEIB_PREVIEW === '1') {
  await browser('firefox', 'preview', process.env.BLEIB_PREVIEW_ORIGIN ?? 'http://localhost:4400');
  await build({ entryPoints: ['preview/shim.mjs', 'preview/switcher.mjs'], bundle: true, format: 'iife',
    outdir: 'dist/preview/_preview' });
} else if (process.env.BLEIB_UI_GALLERY === '1') {
  await browser('chrome', 'ui-dev');
} else if (process.env.BLEIB_FIXTURE_ORIGIN) {
  const fixtureOrigin = new URL(process.env.BLEIB_FIXTURE_ORIGIN);
  if (fixtureOrigin.origin !== process.env.BLEIB_FIXTURE_ORIGIN ||
      fixtureOrigin.hostname !== '127.0.0.1' || fixtureOrigin.protocol !== 'http:') throw new Error('Use a local HTTP fixture origin.');
  const mode = process.env.BLEIB_FIXTURE_SUITE ?? 'fixture';
  if (!['fixture', 'en-US', 'de-DE', 'firefox', 'vault', 'ax', 'model'].includes(mode) && !/^(?:vault|chrome)-[0-9a-f]{12}$/u.test(mode)) {
    throw new Error('Unknown browser fixture suite.');
  }
  if (mode !== 'firefox') await browser('chrome', mode + '-chrome', fixtureOrigin.origin);
  if (mode === 'fixture' || mode === 'firefox') await browser('firefox', mode + '-firefox', fixtureOrigin.origin);
} else {
  await Promise.all([
    browser('chrome', 'chrome'),
    browser('firefox', 'firefox'),
    build({ entryPoints: ['src/probe.ts'], bundle: true, format: 'iife', globalName: 'BleibProbe',
      outfile: 'dist/watcher/probe.js', define: { FIXTURE_ORIGIN: '""', DESKTOP_OWNER: 'false' } }),
  ]);
}
