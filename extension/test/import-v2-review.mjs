import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';
import { skipFirstImport } from './first-import.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const root = await mkdtemp(join(tmpdir(), 'bleib-j29-'));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? join(dir, 'test/artifacts/import-v2'));
const suite = 'chrome-' + randomBytes(6).toString('hex');
const unpacked = join(dir, 'dist', suite + '-chrome');
let context;
let captures = 0;
let audits = 0;

async function review(language) {
  const de = language === 'de';
  const t = (en, german) => de ? german : en;
  context = await chromium.launchPersistentContext(join(root, language), {
    headless: true, channel: 'chromium', locale: de ? 'de-DE' : 'en-US',
    ...(process.env.BLEIB_CHROMIUM && { executablePath: process.env.BLEIB_CHROMIUM }),
    viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce',
    args: [`--disable-extensions-except=${unpacked}`, `--load-extension=${unpacked}`],
  });
  await context.route(/^https?:\/\//u, route => route.abort());
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const ownerUrl = new URL('owner.html', worker.url()).href;
  const page = context.pages().find(tab => tab.url() === ownerUrl) ?? await context.newPage();
  await page.goto(ownerUrl);
  const create = page.getByRole('button', { name: t('Create Your bleib', 'Dein bleib erstellen'), exact: true });
  const passkey = page.getByRole('button', { name: t('Continue with Passkey', 'Mit Passkey fortfahren'), exact: true });
  await create.or(passkey).waitFor();
  if (await passkey.isVisible()) {
    await page.getByRole('button', { name: t('Other Options', 'Weitere Optionen'), exact: true }).click();
    await page.getByRole('menuitem', { name: t('Use a Passphrase Instead', 'Passphrase verwenden'), exact: true }).click();
  }
  await chooseOwnPassphrase(page);
  const phrase = 'synthetic import review passphrase';
  await page.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
  await page.getByLabel(t('Confirm', 'Bestätigen'), { exact: true }).fill(phrase);
  await create.click();
  await skipFirstImport(page, { feedback: 'full' });
  async function command(fields) {
    const reply = await page.evaluate(command => window.bleibFixtureOwner({ action: 'owner', command }), fields);
    assert.equal(reply.state, 'owner_ok', fields.action);
    return reply.value;
  }
  const old = t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.');
  const latest = t('I prefer detailed answers.', 'Ich bevorzuge ausführliche Antworten.');
  const guess = t('I enjoy kayaking.', 'Ich fahre gern Kajak.');
  const privateFact = t('I prefer window seats.', 'Ich bevorzuge Fensterplätze.');
  const facts = [old];
  const metadata = [{ since: '2023' }];
  const plan = await command({ action: 'guided-import-preview', facts, metadata });
  await command({ action: 'guided-import-save', provider: 'Claude', facts, metadata, revision: plan.revision, selection: [{ index: 0 }] });
  await page.goto(ownerUrl + '#review');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('menuitem', { name: t('Paste Memories', 'Erinnerungen einfügen'), exact: true }).click();
  const paste = page.getByRole('dialog', { name: t('Paste memories', 'Erinnerungen einfügen'), exact: true });
  await paste.locator('textarea').fill(JSON.stringify({ format: 'bleib-import', version: 2, source: 'claude', language, about: [],
    preferences: [{ text: latest, source: 'told', since: '2025-03' }],
    memories: [{ text: guess, source: 'inferred', hints: [t('paddling', 'paddeln'), t('kayak tours', 'kajaktouren')] },
      { text: privateFact, sensitive: 'health', source: 'told' }] }));
  await paste.getByRole('button', { name: t('Review Memories and Preferences', 'Erinnerungen und Vorlieben prüfen'), exact: true }).click();
  const dialog = page.locator('dialog.import-reveal[open]');
  await dialog.getByText(t('Newer than what you saved', 'Neuer als dein gespeicherter Stand'), { exact: true }).waitFor();
  await dialog.getByText(t('AI’s guess', 'Vermutung der KI'), { exact: true }).waitFor();
  const guessCheck = dialog.getByRole('checkbox', { name: guess, exact: true });
  assert.equal(await guessCheck.isChecked(), false);
  const privateRow = dialog.locator('li').filter({ has: page.getByRole('checkbox', { name: privateFact, exact: true }) });
  assert.equal(await privateRow.getByText(t('Private', 'Privat'), { exact: true }).count(), 1);
  const disclosure = dialog.locator('details.import-hints');
  const summary = disclosure.locator('summary');
  assert.equal(await disclosure.getAttribute('open'), null);
  await summary.press('Enter');
  const remove = disclosure.getByRole('button', { name: t('Remove “paddling”', '„paddeln“ entfernen'), exact: true });
  await remove.press('Enter');
  const undo = disclosure.getByRole('button', { name: t('Undo', 'Rückgängig'), exact: true });
  assert.equal(await undo.evaluate(node => document.activeElement === node), true);
  await undo.press('Enter');
  assert.equal(await remove.evaluate(node => document.activeElement === node), true);
  await summary.press('Enter');
  await summary.evaluate(node => node.blur());
  const selector = 'dialog.import-reveal[open]';
  for (const width of [360, 1280, 1440]) for (const colorScheme of ['light', 'dark']) {
    // Capture all four requested cues at phone width, then exercise the shorter viewport below.
    const height = width === 360 ? 960 : width === 1440 ? 900 : 800;
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const violations = (await new AxeBuilder({ page }).include(selector).analyze()).violations;
    assert.deepEqual(violations.map(item => [item.id, item.nodes.map(node => node.target)]), []);
    audits++;
    await page.screenshot({ path: join(output, `review-${language}-${colorScheme}-${width}.png`) });
    captures++;
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 2));
  await page.waitForFunction(() => innerWidth <= 640);
  assert.equal(await summary.evaluate(node => node.getBoundingClientRect().right <= innerWidth), true);
  await page.evaluate(async () => chrome.tabs.setZoom((await chrome.tabs.getCurrent()).id, 1));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  assert.equal(await summary.evaluate(node => node.getBoundingClientRect().right <= innerWidth), true);
  assert.equal((await command({ action: 'memory-index' })).items.some(item => item.title === latest), false);
  await summary.press('Enter');
  await remove.press('Enter');
  await guessCheck.check();
  await dialog.getByRole('combobox').selectOption({ label: t('Replace', 'Ersetzen') });
  await dialog.getByRole('button', { name: t('Leave Claude’s Memory On', 'Gedächtnis von Claude anlassen'), exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  const stored = await command({ action: 'memory-index' });
  assert.equal(stored.items.some(item => item.title === old), false);
  assert.equal(stored.items.some(item => item.title === latest), true);
  assert.equal(stored.items.some(item => item.title === guess), true);
  assert.equal(stored.items.find(item => item.title === privateFact)?.privateEntry, true);
  const next = await command({ action: 'guided-import-preview', facts: [t('I prefer balanced answers.', 'Ich bevorzuge knappe Antworten.')],
    metadata: [{ since: '2025-01' }] });
  assert.equal(next.rows[0].newer, undefined);
  console.log(`Pass ${language}: review, keyboard remove and undo, explicit replacement and Private save`);
}

try {
  await mkdir(output, { recursive: true });
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit', env: { ...process.env,
    BLEIB_FIXTURE_ORIGIN: 'http://127.0.0.1:65491', BLEIB_FIXTURE_SUITE: suite } });
  for (const language of ['en', 'de']) {
    await review(language);
    await context.close();
    context = undefined;
  }
  console.log(`Passed 2 review flows, ${audits} axe scans and ${captures} screenshots`);
} finally {
  await context?.close();
  await rm(root, { recursive: true, force: true });
  await rm(unpacked, { recursive: true, force: true });
}
