import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import { callBrowser, callOwner, startDaemon } from '../../dist/daemon.js';
import { requireHybridAgeHeader } from '../../dist/age.js';
import { prepareKit } from '../../dist/store.js';
import { checkDesktopDesign, desktopChecksPassed, reviewSizes } from '../../../extension/test/design-check.mjs';
import { installedClients } from '../../dist/client-connect.js';

// The fixture supplies its own home and Claude Code configuration.
delete process.env.CLAUDE_CONFIG_DIR;

const extension = new URL('../../../extension/', import.meta.url);
const ownerPage = new URL('dist/desktop-owner/owner.html', extension).href;
const fixture = fileURLToPath(new URL('../fixtures/openclaw', import.meta.url));
const phrase = 'browser accessibility test passphrase';
const artifacts = process.env.BLEIB_ARTIFACTS;
const tags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
let audits = 0;
let workflows = 0;

async function audit(page, width, name) {
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  assert.deepEqual(result.violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), [], name);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, name);
  audits += 1;
  if (width >= 1280) await checkDesktopDesign(page, name);
  if (artifacts) {
    const [language, appearance] = await page.evaluate(() =>
      [document.documentElement.lang, matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light']);
    await mkdir(artifacts, { recursive: true });
    const state = name.toLowerCase().replaceAll(/[^a-z]+/gu, '-');
    await page.screenshot({ path: join(artifacts, `${language}-${appearance}-${state}-${width}.png`) });
  }
}

async function desktopBridge(page, home, files) {
  const unsupported = [];
  await page.exposeFunction('sendOwnerFixture', async data => {
    const { id, data: request } = JSON.parse(data);
    const { action } = request;
    try {
      let value;
      if (action === 'owner') value = await callOwner(home, request.command);
      else if (action === 'native-unlock') await callOwner(home, { action: 'unlock', passphrase: phrase });
      else if (action === 'show-kit') value = await callOwner(home, { action: 'recovery-kit', passphrase: phrase });
      else if (action === 'owner-file') await callOwner(home, {
        action: request.file, passphrase: phrase, path: files[request.file],
      });
      else {
        unsupported.push(action);
        throw new Error('Unexpected bridge action');
      }
      return Buffer.from(JSON.stringify({ id, state: 'owner_ok', value })).toString('base64');
    } catch {
      return Buffer.from(JSON.stringify({ id, state: 'unavailable' })).toString('base64');
    }
  });
  await page.addInitScript(() => {
    window.webkit = { messageHandlers: { bleibOwner: { postMessage: async message => {
      window.bleibOwnerReply(await window.sendOwnerFixture(message));
    } } } };
  });
  return unsupported;
}

function ownerNavigation(page) {
  return name => {
    const sidebar = page.locator('nav').locator('button').filter({ hasText: new RegExp(`^${name}$`, 'u') });
    return {
      waitFor: () => sidebar.waitFor({ state: 'attached' }),
      async click() {
        await sidebar.waitFor({ state: 'attached' });
        if (await sidebar.isVisible()) { await sidebar.click(); return; }
        await page.locator('dialog[open]').last().waitFor({ state: 'hidden' });
        const trigger = page.locator('.owner-toolbar .compact-owner-menu .menu-trigger');
        if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
        const options = page.getByRole('menu', { name: /^(Main navigation|Hauptnavigation)$/u });
        await options.getByRole('menuitemradio', { name, exact: true })
          .or(options.getByRole('menuitem', { name, exact: true })).click();
      },
    };
  };
}

async function auditGerman(page, width, wallet, credential) {
  const nav = ownerNavigation(page);
  const control = name => page.getByRole('button', { name, exact: true });
  const language = async (settings, choice) => {
    await nav(settings).click();
    await page.locator('.language-menu .menu-trigger').press('Enter');
    await page.getByRole('menuitemradio', { name: choice, exact: true }).click();
  };
  await language('Settings', 'Deutsch');
  await nav('Einstellungen').waitFor();
  await page.locator('[data-settings-link="backup"]').press('Enter');
  await control('Wiederherstellungspaket speichern …').waitFor();
  await audit(page, width, 'Settings and recovery');
  await control('Zurück zu den Einstellungen').click();
  await control('Alles löschen').click();
  await audit(page, width, 'Deletion confirmation');
  await page.keyboard.press('Escape');

  await nav('Dein bleib').click();
  const memory = page.locator('.memory-row').getByRole('button', { name: /^The new tea is mint/ });
  await memory.waitFor();
  await audit(page, width, 'Memories');
  // Enter on a selected row opens Edit, so click the row to select it before testing the toolbar.
  await memory.click();
  await page.getByText('Importiert · OpenClaw', { exact: true }).waitFor();
  const memoryId = await memory.getAttribute('data-memory');
  const original = await wallet.memoryDetail(memoryId);
  const edit = page.locator('.split-detail').getByRole('button', { name: 'Bearbeiten', exact: true });
  const editor = page.locator('dialog.memory-edit-sheet');
  const openEdit = async key => {
    await edit.focus();
    assert.equal(await edit.evaluate(node => node === document.activeElement), true, 'The Edit button must receive the key');
    await page.keyboard.press(key);
    assert.equal(await editor.getByLabel('Erinnerung', { exact: true }).inputValue(), original.body,
      `Opening Edit with ${key} must preserve the stored memory text`);
  };
  await openEdit('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'An untouched editor closes without a save prompt');
  await editor.waitFor({ state: 'detached' });
  await openEdit('Space');
  await control('Alles aus dem Import von OpenClaw entfernen …').click();
  const removeImport = page.getByRole('alertdialog', { name: 'Alles aus dem Import von OpenClaw entfernen?' });
  await removeImport.getByText(/aus OpenClaw/u).waitFor();
  await removeImport.getByRole('button', { name: 'Abbrechen', exact: true }).click();
  await audit(page, width, 'Memory editor');
  await page.keyboard.press('Escape');
  await nav('Aktivität').click();
  await page.locator('.activity-inspector .split-list .memory-choice').first().click();
  await page.locator('.receipt-card').first().waitFor();
  await audit(page, width, 'Receipt and summary');

  assert.equal((await wallet.ask(credential, { purpose: 'Weitere Besuchszeit', kinds: ['private'], question: 'When is the dentist visit?' })).state, 'approval_required');
  await nav('Überprüfen').click();
  await page.locator('.review-split .split-list .memory-choice').filter({ hasText: 'Fixture AI' }).first().click();
  await control('Anfrage prüfen').click();
  await audit(page, width, 'Sensitive sharing alert');
  await page.keyboard.press('Escape');

  await nav('Überprüfen').click();
  await page.locator('.owner-toolbar').getByRole('button', { name: 'Import', exact: true }).press('Enter');
  await page.getByRole('menuitem', { name: 'Datenexport importieren', exact: true }).click();
  await audit(page, width, 'Data import');
  await page.keyboard.press('Escape');
  await control('Sperren').click();
  await control('Entsperren').waitFor();
  await audit(page, width, 'Native unlock');
  await control('Entsperren').press('Enter');
  await language('Einstellungen', 'English');
  await nav('Settings').waitFor();
}

async function check(browser, width, colorScheme) {
  const root = await mkdtemp(join(tmpdir(), 'bl-owner-pw-'));
  const home = join(root, 'wallet');
  const kit = join(root, 'kit.txt');
  const files = { 'export-receipts': join(root, 'receipts.json'), 'export-all': join(root, 'bleib.md'), backup: join(root, 'bleib.age') };
  const context = await browser.newContext({ viewport: { width, height: width === 1440 ? 900 : 800 }, colorScheme, reducedMotion: 'reduce' });
  let daemon;
  try {
    const setup = await prepareKit(home, kit);
    await setup.confirm(/Confirmation word: (\S+)/.exec(await readFile(kit, 'utf8'))[1], phrase);
    daemon = await startDaemon(home, { ephemeralPort: true, idleMs: 120_000 });
    const { origin, wallet } = daemon;
    await writeFile(join(root, '.claude.json'), '{}');
    wallet.installedClients = () => installedClients(root, []);
    await context.route(/^https?:\/\//, route => route.abort('blockedbyclient'));
    const page = await context.newPage();
    const unsupportedBridgeActions = await desktopBridge(page, home, files);
    await page.goto(ownerPage);
    const nav = ownerNavigation(page);
    const control = name => page.getByRole('button', { name, exact: true });
    const dialog = () => page.locator('dialog[open]').last();
    const pop = name => dialog().getByRole('button', { name, exact: true });
    await control('Unlock').waitFor();
    await audit(page, width, 'Native unlock');
    await control('Unlock').press('Enter');
    await nav('Your bleib').waitFor();
    assert.equal(page.url(), ownerPage);
    assert.equal((await fetch(origin + '/')).status, 404);
    assert.equal(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches), true);

    await wallet.importWorkspace(fixture, 'openclaw');
    const browserRequest = await callBrowser(home, { action: 'begin-connect' });
    await nav('Settings').click();
    await control('AIs and Tools').click();
    await page.getByRole('heading', { name: 'Firefox', exact: true }).waitFor();
    await page.getByText(`Code ${browserRequest.code}`, { exact: true }).waitFor();
    await page.getByRole('heading', { name: 'Claude Code' }).waitFor();
    await audit(page, width, 'Detected tools');
    const tool = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Claude Code', exact: true }) }).last();
    await tool.getByRole('button', { name: 'Connect', exact: true }).click();
    await dialog().getByRole('combobox', { name: 'Where' }).selectOption('provider');
    await dialog().getByLabel('AI', { exact: true }).waitFor();
    await audit(page, width, 'Tool destination confirmation');
    await pop('Cancel').click();

    await page.getByText('More Sharing Settings', { exact: true }).click();
    await page.getByLabel('Sharing rule').selectOption('hosted');
    await control('Review Rule').click();
    await page.getByText('Share “Health” only on this device.', { exact: true }).waitFor();
    assert.equal((await wallet.rules()).length, 0);
    await audit(page, width, 'Rule preview');
    await pop('Save').click();
    await pop('Saved').waitFor();
    await pop('Cancel').click();

    const { code } = await wallet.pair('Fixture AI', 'provider:Example', 'Example model');
    const { credential } = await wallet.redeem(code);
    assert.equal((await wallet.ask(credential, { purpose: 'Plan a visit', kinds: ['health'] })).state, 'no_match');
    const request = { purpose: 'Find a visit date', kinds: ['private'], question: 'When is the dentist visit?' };
    assert.equal((await wallet.ask(credential, request)).state, 'approval_required');
    await nav('Review').click();
    await page.locator('.review-split .split-list .memory-choice').filter({ hasText: 'Fixture AI' }).first().click();
    await control('Review Request').click();
    const approval = page.getByRole('alertdialog', { name: 'Share “Private” with Fixture AI?' });
    const exact = approval.getByText('My dentist visit moved to Friday.', { exact: true });
    await exact.waitFor();
    await approval.getByText('What stays private', { exact: true }).press('Enter');
    await approval.getByText('What stays private', { exact: true }).press('Enter');
    await audit(page, width, 'Sensitive sharing alert');
    assert.equal(await pop('Allow Once').isDisabled(), true);
    assert.equal((await wallet.ask(credential, request)).state, 'approval_required');
    await dialog().getByLabel('Passphrase', { exact: true }).fill(phrase);
    await pop('Allow Once').press('Enter');
    await approval.waitFor({ state: 'hidden' });
    const answer = await wallet.ask(credential, request);
    assert.equal(answer.content, 'My dentist visit moved to Friday.');

    await nav('Activity').click();
    await page.getByText('1 detail sent to 1 AI', { exact: true }).waitFor();
    await page.locator('.activity-switchers').getByRole('button', { name: /All AIs/ }).press('Enter');
    await page.getByRole('menuitemradio', { name: 'Fixture AI', exact: true }).click();
    await page.locator('.activity-switchers').getByRole('button', { name: /All Categories/ }).press('Enter');
    await page.getByRole('menuitemradio', { name: 'Private', exact: true }).click();
    await page.locator('.activity-inspector .split-list .memory-choice').first().click();
    const receipt = page.locator('.receipt-card');
    await receipt.getByText('Example · Example model · Where Fixture AI said it would go', { exact: true }).waitFor();
    await receipt.locator('.shared-values').getByText(answer.content, { exact: true }).waitFor();
    assert.equal(await receipt.locator('.shared-values').first().locator('[data-symbol]').getAttribute('data-symbol'), 'lock');
    await receipt.getByText('Exact text', { exact: true }).press('Enter');
    await receipt.getByText(answer.content, { exact: true }).and(receipt.locator('p.receipt-exact')).waitFor();
    await page.getByRole('heading', { name: 'Not shared', exact: true }).waitFor();
    assert.equal(await receipt.getByRole('heading', { name: 'Not shared', exact: true }).locator('[data-symbol]').getAttribute('data-symbol'), 'visibility_off');
    await audit(page, width, 'Receipt and summary');
    await page.locator('.owner-toolbar').getByRole('button', { name: 'More', exact: true }).press('Enter');
    await page.getByRole('menuitem', { name: 'Export Receipts', exact: true }).click();
    await page.locator('.status-banner .bleib-card').waitFor();
    const report = JSON.parse(await readFile(files['export-receipts'], 'utf8'));
    assert.equal(report.receipts[0].receipt_id, answer.receipt_id);
    assert.equal(report.receipts[0].content, answer.content);

    await nav('Your bleib').click();
    await page.locator('.memory-row').first().waitFor();
    await audit(page, width, 'Memories');
    const memory = page.locator('.memory-row').getByRole('button', { name: /^Tastes/ });
    await memory.click();
    const details = page.locator('.split-detail');
    await details.getByText('Imported · OpenClaw', { exact: true }).waitFor();
    await details.getByRole('button', { name: 'Edit', exact: true }).press('Enter');
    await pop('Remove Everything from OpenClaw’s Import…').click();
    const removeImport = page.getByRole('alertdialog', { name: 'Remove everything from OpenClaw’s import?' });
    await removeImport.getByText(/imported from OpenClaw/u).waitFor();
    await removeImport.getByRole('button', { name: 'Cancel', exact: true }).click();
    await dialog().getByLabel('Memory', { exact: true }).fill('The new tea is mint. <script>not markup</script>');
    await audit(page, width, 'Memory editor');
    await pop('Done').click();
    await details.getByText('The new tea is mint. <script>not markup</script>', { exact: true }).waitFor();
    await details.getByRole('button', { name: 'Edit', exact: true }).click();
    await pop('Delete').click();
    await dialog().waitFor({ state: 'hidden' });
    await page.locator('.status-banner .pill-remove').click();
    if (width === 360) await page.locator('.split-back').click();
    await page.locator('.memory-row').getByRole('button', { name: /^The new tea is mint/ }).waitFor();

    await nav('Review').click();
    await page.locator('.owner-toolbar').getByRole('button', { name: 'Import', exact: true }).press('Enter');
    await page.getByRole('menuitem', { name: 'Paste Memories', exact: true }).click();
    await dialog().getByLabel('From').selectOption('Claude');
    const pasted = ['I prefer aisle seats.', 'I am allergic to peanuts.'];
    await dialog().getByLabel('Paste Memories').fill(pasted.map(text => '- ' + text).join('\n'));
    await pop('Review Memories and Preferences').click();
    const reveal = page.locator('dialog.import-reveal[open]');
    for (const text of pasted) assert.equal(await reveal.getByRole('checkbox', { name: text, exact: true }).isChecked(), true);
    assert.equal((await wallet.memoryIndex()).some(entry => pasted.includes(entry.title)), false);
    await audit(page, width, 'Import review');
    await reveal.getByRole('button', { name: 'Leave Claude’s Memory On', exact: true }).click();
    await reveal.waitFor({ state: 'hidden' });
    const imported = await wallet.memoryIndex();
    for (const text of pasted) assert.ok(imported.some(entry => entry.title === text));
    assert.equal(imported.find(entry => entry.title === pasted[1])?.privateEntry, true);
    for (const [kind, content] of [['preferences', 'I prefer chamomile tea.'], ['preferences', 'I prefer mint tea.'],
      ['health', 'My dentist is nearby.']]) {
      assert.equal((await wallet.propose(credential, { kind, content, reason: 'Use it for the next menu.' })).state, 'proposal_pending');
    }
    await nav('Review').click();
    const proposal = async text => {
      const back = page.locator('.review-split .split-back');
      const row = page.locator('.review-split .split-list .memory-choice').filter({ hasText: text }).first();
      if (await back.isVisible()) await back.click({ timeout: 1000 }).catch(async error => {
        if (!await row.isVisible()) throw error;
      });
      await row.click();
      return page.locator('.review-split .split-detail .review-card');
    };
    await (await proposal('I prefer chamomile tea.')).getByRole('button', { name: 'Keep', exact: true }).click();
    await audit(page, width, 'Review queue');
    const editProposal = (await proposal('I prefer mint tea.')).getByRole('button', { name: 'Edit', exact: true });
    for (const key of ['Enter', 'Space']) {
      await editProposal.focus();
      assert.equal(await editProposal.evaluate(node => node === document.activeElement), true, 'Proposal Edit must receive the key');
      await page.keyboard.press(key);
      assert.equal(await dialog().getByLabel('Title', { exact: true }).inputValue(), 'I prefer mint tea.');
      assert.equal(await dialog().getByLabel('Memory', { exact: true }).inputValue(), 'I prefer mint tea.');
      if (key === 'Enter') {
        await page.keyboard.press('Escape');
        await dialog().waitFor({ state: 'hidden' });
      }
    }
    await dialog().getByLabel('Title', { exact: true }).fill('Tea for the next menu');
    await audit(page, width, 'Proposal editor');
    await pop('Keep').click();
    await pop('Saved').waitFor();
    await pop('Cancel').click();
    const sensitive = await proposal('My dentist is nearby.');
    await sensitive.getByRole('button', { name: 'Discard', exact: true }).click();
    await sensitive.getByRole('button', { name: 'Discarded', exact: true }).waitFor();
    assert.equal((await wallet.proposals()).length, 0);

    await auditGerman(page, width, wallet, credential);

    await nav('Settings').click();
    await control('AIs and Tools').click();
    const client = page.locator('.ai-settings-row').filter({ hasText: 'Fixture AI' });
    await client.press('Enter');
    const clientDetails = page.getByRole('dialog', { name: 'Fixture AI' });
    await clientDetails.waitFor();
    assert.equal(await clientDetails.getByRole('switch').count(), 0);
    await clientDetails.getByRole('button', { name: 'Disconnect', exact: true }).click();
    const disconnect = page.getByRole('alertdialog', { name: 'Disconnect Fixture AI?' });
    await disconnect.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await clientDetails.waitFor({ state: 'detached' });
    await client.waitFor({ state: 'detached' });
    assert.equal((await wallet.status(credential)).state, 'denied');
    await audit(page, width, 'AI access');

    await nav('Settings').click();
    await page.locator('[data-settings-link="backup"]').press('Enter');
    await control('Save Recovery Kit…').waitFor();
    await audit(page, width, 'Settings and recovery');
    await control('Export Everything').click();
    await control('Exported').waitFor();
    assert.match(await readFile(files['export-all'], 'utf8'), /Tastes|The new tea is mint/);
    await control('Back Up Now').click();
    await control('Backup verified').waitFor();
    requireHybridAgeHeader(await readFile(files.backup));
    await control('Back to Settings').click();
    await control('Delete Everything').click();
    await audit(page, width, 'Deletion confirmation');
    assert.ok(await pop('Delete Everything').isDisabled());
    await dialog().getByLabel('Passphrase').fill(phrase);
    await pop('Delete Everything').click();
    await control('Unlock').waitFor();
    assert.deepEqual(unsupportedBridgeActions, [], 'Desktop data deletion must use supported native bridge actions');
    await control('Unlock').press('Enter');
    await nav('Your bleib').click();
    await page.getByText('Your memories will appear here.', { exact: true }).waitFor();
    await nav('Settings').click();
    await page.locator('.language-menu .menu-trigger').press('Enter');
    await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
    await nav('Einstellungen').waitFor();
    await audit(page, width, 'Settings and recovery');
    await nav('Dein bleib').click();
    await page.getByText('Hier erscheinen deine Erinnerungen.', { exact: true }).waitFor();
    await audit(page, width, 'Empty memories');
    workflows++;
    console.log(`${width}px · ${colorScheme} · passed`);
  } catch (error) {
    if (artifacts) {
      await mkdir(artifacts, { recursive: true });
      await context.pages().at(-1)?.screenshot({ path: join(artifacts, `failure-${width}-${colorScheme}.png`) }).catch(() => undefined);
    }
    throw error;
  } finally {
    await context.close();
    await daemon?.close();
    await rm(root, { recursive: true, force: true });
  }
}

execFileSync('npm', ['run', 'build'], { cwd: fileURLToPath(extension), stdio: 'inherit' });
execFileSync('npm', ['run', 'build'], { cwd: fileURLToPath(extension), stdio: 'inherit', env: { ...process.env, BLEIB_DESKTOP_OWNER: '1' } });
const executablePath = process.env.BLEIB_BROWSER_EXECUTABLE || undefined;
const browser = await chromium.launch({
  executablePath, headless: true, args: executablePath ? ['--no-sandbox', '--disable-dev-shm-usage'] : [],
});
try {
  const selectedWidth = process.env.BLEIB_DESKTOP_WIDTH;
  for (const [width] of reviewSizes) {
    if (selectedWidth && String(width) !== selectedWidth) continue;
    for (const colorScheme of ['light', 'dark']) await check(browser, width, colorScheme);
  }
  console.log(`Chromium ${browser.version()} · ${audits} axe audits · ${workflows} desktop renderer workflows · ${desktopChecksPassed()} desktop design checks · 0 violations`);
} finally {
  await browser.close();
}
