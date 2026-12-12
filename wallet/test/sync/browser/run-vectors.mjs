// Replays the frozen bleib-sync/1 corpus in real browsers through Playwright. Not part of `npm test`.
//
//   node test/sync/browser/run-vectors.mjs --scratch DIRECTORY [--engines chromium,firefox]
//     [--chromium EXECUTABLE] [--firefox EXECUTABLE]
//
// It uses browsers already in the Playwright cache and downloads nothing. Profiles, the bundle and results.json go
// under the scratch directory. The page is served through request interception at https://vectors.test, so it is a
// secure context without opening a port.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium, firefox } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = path.join(here, '..', 'fixtures');
const areas = ['encoding', 'keys', 'commit', 'journal', 'reducer', 'relay', 'snapshot', 'transition', 'link', 'recovery', 'limits'];
const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const scratch = option('--scratch');
if (!scratch) throw new Error('Usage: node test/sync/browser/run-vectors.mjs --scratch DIRECTORY [--engines chromium,firefox]');
const engines = (option('--engines') ?? 'chromium,firefox').split(',');
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(homedir(), '.cache', 'ms-playwright');

async function cached(prefix, relative) {
  const names = (await readdir(cache)).filter(name => name.startsWith(prefix + '-'))
    .sort((a, b) => Number(b.split('-').at(-1)) - Number(a.split('-').at(-1)));
  if (!names.length) throw new Error('No cached ' + prefix + ' in ' + cache);
  return path.join(cache, names[0], relative);
}
const executables = {
  chromium: async () => option('--chromium') ?? cached('chromium', path.join('chrome-linux64', 'chrome')),
  firefox: async () => option('--firefox') ?? cached('firefox', path.join('firefox', 'firefox')),
};
const launchers = { chromium, firefox };

async function corpus() {
  const sums = (await readFile(path.join(fixtures, 'SHA256SUMS'), 'utf8')).trimEnd().split('\n');
  const files = {};
  const cctv = {};
  for (const line of sums) {
    const [digest, name] = line.split('  ');
    const bytes = await readFile(path.join(fixtures, name));
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Checksum mismatch for ' + name);
    if (name.startsWith('cctv/')) cctv[name.slice(5)] = bytes.toString('base64url');
    else files[name.slice(0, -5)] = JSON.parse(bytes.toString('utf8'));
  }
  for (const area of areas) if (!files[area]) throw new Error('Missing ' + area);
  return { files, cctv, sums: sums.length };
}

const out = path.resolve(scratch);
await mkdir(path.join(out, 'browser'), { recursive: true });
const bundle = path.join(out, 'browser', 'vectors-page.js');
await build({ entryPoints: [path.join(here, 'vectors-page.ts')], bundle: true, platform: 'browser', format: 'iife',
  target: 'es2022', outfile: bundle, logLevel: 'warning' });
const script = await readFile(bundle);
const html = '<!doctype html><meta charset="utf-8"><title>bleib-sync vectors</title><script src="/vectors-page.js"></script>';
const { files, cctv, sums } = await corpus();
console.log('Verified ' + sums + ' fixture checksums. Bundle ' + bundle + ' (' + script.length + ' bytes, sha256 ' +
  createHash('sha256').update(script).digest('hex') + ')');

const results = [];
for (const engine of engines) {
  const executablePath = await executables[engine]();
  const profile = path.join(out, 'profiles', engine);
  await rm(profile, { recursive: true, force: true });
  const started = Date.now();
  let context;
  try {
    context = await launchers[engine].launchPersistentContext(profile, { executablePath, headless: true });
    const version = context.browser()?.version() ?? 'unknown';
    const page = context.pages()[0] ?? await context.newPage();
    await page.route('https://vectors.test/**', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/vectors-page.js') return route.fulfill({ body: script, contentType: 'text/javascript' });
      return route.fulfill({ body: html, contentType: 'text/html' });
    });
    await page.goto('https://vectors.test/');
    await page.waitForFunction(() => typeof globalThis.runBleibSyncVectors === 'function');
    const state = await page.evaluate(({ files: corpusFiles, cctv: raw }) => globalThis.runBleibSyncVectors(corpusFiles, raw),
      { files, cctv });
    const ok = state.passed === 208 && state.traces === 190 && state.runs === 2304 && state.secureContext;
    results.push({ engine, executablePath, version, result: ok ? 'pass' : 'fail', ...state, wallMilliseconds: Date.now() - started });
  } catch (error) {
    results.push({ engine, executablePath, result: 'error', error: String(error?.stack ?? error).slice(0, 4000),
      wallMilliseconds: Date.now() - started });
  } finally {
    await context?.close().catch(() => undefined);
  }
  const last = results.at(-1);
  console.log(engine + ': ' + last.result + (last.passed === undefined ? ' ' + last.error.split('\n')[0] :
    ' ' + last.passed + ' cases, ' + last.traces + ' relay steps, ' + last.runs + ' permutations in ' + last.milliseconds +
    ' ms (' + last.version + ')'));
}
await writeFile(path.join(out, 'browser', 'results.json'), JSON.stringify({ engines: results }, null, 2) + '\n');
if (results.some(item => item.result !== 'pass')) process.exitCode = 1;
