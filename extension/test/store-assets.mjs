import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { MARK_PATH, MARK_VIEWBOX } from '../../site/src/components/markPath.ts';
import { brandedChrome } from './chrome-session.mjs';
import { fixturePaths } from './fixtures.mjs';

const siteFile = path => new URL(`../../site/${path}`, import.meta.url);
const siteCSS = await readFile(siteFile('src/styles/global.css'), 'utf8');
const font = await readFile(siteFile('public/fonts/inter-latin-variable.woff2'));
const styles = siteCSS.replace('/fonts/inter-latin-variable.woff2', `data:font/woff2;base64,${font.toString('base64')}`);
const mark = `<svg viewBox="${MARK_VIEWBOX}" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${MARK_PATH}"/></svg>`;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const screenshotSize = { width: 1280, height: 800 };

export function storeChat(html, language) {
  const de = language === 'de';
  return html.replace('<html lang="en">', `<html lang="${de ? 'de' : 'en'}" data-theme="light">`)
    .replace('<title>Local fixture</title>', '<title>bleib</title>')
    .replace('</head>', `<style>${styles}
      body { margin: 0; }
      header { position: absolute; inset-block-start: 36px; inset-inline-start: 48px; display: flex; align-items: center; gap: 10px; font-size: 21px; font-weight: 600; }
      header svg { inline-size: 24px; }
      main { min-block-size: 100dvb; display: grid; align-content: center; justify-items: center; padding: 48px; }
      section { position: relative; inline-size: min(100%, 690px); display: grid; grid-template-columns: 1fr auto; gap: 12px; padding: 16px; background: var(--card); border-radius: var(--radius-card); box-shadow: var(--shadow); }
      h1 { position: absolute; inset-block-start: 104px; font-size: 44px; font-weight: 600; letter-spacing: -.05em; line-height: 1.1; margin: 0; text-align: center; }
      [contenteditable] { border: 0; max-inline-size: none; min-block-size: 58px; padding: 10px; }
      #provider-send { align-self: end; padding: 7px 16px; border: 0; border-radius: 999px; background: var(--btn); color: var(--btn-ink); }
    </style></head>`)
    .replace('<body>', `<body><header>${mark}<span>bleib</span></header>`)
    .replace('<h1>Local fixture</h1>', `<h1>${de ? 'Entwurf in ChatGPT' : 'Draft in ChatGPT'}</h1><section>`)
    .replace('</form>', '</form></section>');
}

export async function captureStoreScreens(owner, locale, { context, origin, output, command }) {
  const de = locale === 'de-DE';
  const t = (en, german) => de ? german : en;
  const lang = t('en', 'de');
  const folder = join(output, lang);
  await mkdir(folder, { recursive: true });
  const picture = async (page, name) => {
    await page.mouse.move(1, 1);
    const png = await page.screenshot({ path: join(folder, name + '.png'), animations: 'disabled' });
    checkSize(png, screenshotSize.width, screenshotSize.height);
  };
  await owner.setViewportSize(screenshotSize);
  await libraryAndImport(owner, t, lang, command, picture);
  await chatScreens(context, origin, lang, t, picture);
  await owner.bringToFront();
  await owner.locator('[data-owner-route=settings]').click();
  await owner.locator('[data-settings-link=backup]').click();
  await owner.locator('[data-settings-pane=backup] .grouped-list').first().waitFor();
  await picture(owner, '05-backup');
  console.log(`Captured five Chrome screenshots in ${locale}`);
}

async function libraryAndImport(owner, t, lang, command, picture) {
  const memories = [
    t('I like small neighbourhood cafés.', 'Ich mag kleine Cafés in der Nachbarschaft.'),
    t('I prefer travelling by train.', 'Ich fahre lieber mit dem Zug.'),
    t('I prefer short answers.', 'Ich bevorzuge kurze Antworten.'),
    t('I prefer aisle seats', 'Ich bevorzuge einen Gangplatz'),
  ];
  for (const body of memories) assert.equal((await command(owner, { action: 'new-memory', body, sensitive: false })).state, 'owner_ok');
  await owner.reload();
  await owner.locator('.memory-choice').filter({ hasText: memories[2] }).click();
  await owner.locator('.memory-detail-heading h2').filter({ hasText: memories[2] }).waitFor();
  await picture(owner, '01-wallet');
  await owner.goto(new URL('#export-chatgpt', owner.url()).href);
  const sheet = owner.getByRole('dialog');
  const sample = { format: 'bleib-import', version: 1, source: 'chatgpt', language: lang, about: [],
    preferences: [t('I prefer metric units.', 'Ich bevorzuge metrische Einheiten.')],
    memories: [t('I like cooking with seasonal vegetables.', 'Ich koche gern mit Gemüse der Saison.'),
      t('I have asthma.', 'Ich habe Asthma.')] };
  await sheet.locator('input[type=file]').setInputFiles({ name: 'bleib-import.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(sample)) });
  await button(sheet, t('Import memories', 'Erinnerungen importieren')).click();
  await sheet.locator('.import-review-row').first().waitFor();
  await picture(owner, '02-import');
  await owner.keyboard.press('Escape');
  await sheet.waitFor({ state: 'hidden' });
}

async function chatScreens(context, origin, lang, t, picture) {
  const chat = await context.newPage();
  await chat.setViewportSize(screenshotSize);
  await chat.goto(`${origin}${fixturePaths.chatgpt.chat}?memoryOff=1&lang=${lang}`);
  await chat.bringToFront();
  const editor = chat.getByRole('textbox', { name: 'Message' });
  await chat.locator('aside > button').waitFor();
  await editor.pressSequentially(t('Plan a weekend in Lisbon', 'Plane ein Wochenende in Lissabon'));
  const add = button(chat, t('Add', 'Hinzufügen')).or(button(chat, t('Add just this once', 'Einmal hinzufügen')));
  await add.click().catch(async error => {
    throw new Error(`Store fixture did not offer a detail in ${lang}: ${await chat.locator('aside').textContent()}`, { cause: error });
  });
  await chat.getByRole('heading', { name: t('Added', 'Hinzugefügt'), exact: true }).waitFor();
  assert.match(await editor.innerText(), /^(About me|Über mich):/u);
  await picture(chat, '03-add');
  await chat.reload();
  await chat.locator('aside > button').waitFor();
  await editor.focus();
  const sampleKey = 'ghp_' + createHash('sha256').update('Store fixture').digest('hex').slice(0, 36);
  await chat.keyboard.insertText(sampleKey);
  await chat.getByRole('heading', { name: t('Possible API key', 'Möglicher API-Schlüssel'), exact: true }).waitFor();
  await button(chat, t('Replace with placeholder', 'Durch Platzhalter ersetzen')).click();
  await chat.getByRole('heading', { name: t('Your API key stayed with you.', 'Dein API-Schlüssel bleibt bei dir.'), exact: true }).waitFor();
  assert.match(await editor.innerText(), /^\[(API key removed|API-Schlüssel entfernt)\]$/u);
  await picture(chat, '04-before-you-send');
  assert.equal(await chat.evaluate(() => window.events.some(event => /send|submit/u.test(event.type))), false);
  await chat.close();
}

function checkSize(png, width, height) {
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);
}

async function promoTiles(output) {
  const chrome = await brandedChrome();
  try {
    const page = chrome.context.pages()[0];
    for (const [name, width, height] of [['promo-small', 440, 280], ['promo-marquee', 1400, 560]]) {
      const small = width === 440;
      await page.setViewportSize({ width, height });
      await page.setContent(`<!doctype html><html lang="en" data-theme="${small ? 'light' : 'dark'}"><meta charset="utf-8">
        <style>${styles}
          body { min-block-size: 100dvb; display: grid; place-content: center; }
          main { display: flex; align-items: center; gap: ${small ? 16 : 44}px; }
          svg { inline-size: ${small ? 64 : 174}px; color: ${small ? 'var(--ink)' : 'var(--yellow)'}; }
          p { margin: 0; font-size: ${small ? 62 : 166}px; letter-spacing: -.075em; line-height: 1; font-weight: 600; }
        </style><main>${mark}<p>bleib</p></main></html>`);
      await page.evaluate(() => document.fonts.ready);
      const png = await page.screenshot({ animations: 'disabled' });
      checkSize(png, width, height);
      await writeFile(join(output, name + '.png'), png);
    }
  } finally { await chrome.close(); }
}

export async function generateStoreAssets(dir) {
  const output = resolve(process.env.BLEIB_ARTIFACTS ?? join(dir, 'store', 'art'));
  process.env.BLEIB_CHROME_PROFILE_ROOT ??= join(homedir(), '.cache', 'bleib-codex-tmp', 'release');
  process.env.BLEIB_PORT_BASE ??= '48000';
  execFileSync(process.execPath, ['test/import-tour.mjs'], { cwd: dir, stdio: 'inherit', env: {
    ...process.env, BLEIB_REAL_CHROME: '1', BLEIB_STORE_CAPTURE: '1', BLEIB_ARTIFACTS: output,
  } });
  await promoTiles(output);
}
