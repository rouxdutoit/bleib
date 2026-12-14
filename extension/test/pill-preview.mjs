import assert from 'node:assert/strict';
import { build } from 'esbuild';
import AxeBuilder from '@axe-core/playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandedChrome } from './chrome-session.mjs';
import { session } from './chrome-loop5.mjs';
import { giveChatAccess } from './policy-keys.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const output = resolve(process.env.BLEIB_ARTIFACTS ?? '/tmp/bleib-clickthrough-2026-12-01', 'pill-previews');
const exact = 'I eat fish once a week, otherwise vegetarian.';
const long = {
  en: 'I prefer a quiet restaurant with a covered terrace, plenty of room between tables and vegetarian choices for everyone in our group.',
  de: 'Ich bevorzuge ein ruhiges Restaurant mit überdachter Terrasse, viel Platz zwischen den Tischen und vegetarischen Gerichten für unsere ganze Gruppe.',
};
const wait = async (read, message, timeout = 10000) => {
  const end = Date.now() + timeout;
  do { const value = await read(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 50)); } while (Date.now() < end);
  throw new Error(message);
};

export async function checkPillPreviews(dist = resolve(dir, 'dist/chrome')) {
  const savedOnly = process.argv.includes('--saved-name');
  await mkdir(output, { recursive: true });
  const css = (await readFile(resolve(dir, 'src/ui/design.css'), 'utf8')).replace(/@font-face\s*\{[^}]*\}/u, '');
  const { outputFiles } = await build({ stdin: { resolveDir: dir, contents: `
    import { bleibCard,cardPills,exactPill,pillRemove } from './src/ui/bleib-card';
    import { symbolPill } from './src/ui/forms';
    import { savedCard } from './src/cards';
    import { useLanguage } from './src/copy';
    const de=document.documentElement.lang==='de';
    const facts=${JSON.stringify(long)};
    const list=cardPills();
    for(const [label,fact] of [[facts[de?'de':'en'],facts[de?'de':'en']], [de?'Meist vegetarisch':'Mostly vegetarian',${JSON.stringify(exact)}]]){
      const pill=exactPill(symbolPill(label,'eco'),location.search==='?long'?fact.repeat(20):fact);
      const item=document.createElement('li');item.append(pill);list.append(item);
      pillRemove(pill,de?'Angabe weglassen':'Leave out detail',()=>{document.body.dataset.removed=String(Number(document.body.dataset.removed??0)+1);item.remove();});
    }
    const card=bleibCard(de?'Vorschau':'Preview',list);card.id='preview-card';document.body.append(card);
    if(location.search==='?saved'){
      useLanguage(de?'de':'en');
      document.body.replaceChildren(savedCard(${JSON.stringify(exact)},'preferences',async()=>{}));
    }
  ` }, bundle: true, write: false, format: 'iife', define: { FIXTURE_ORIGIN: '""', FIREFOX: 'false' } });
  const browser = await brandedChrome('en-US', 'light', true, undefined, [], { hasTouch: true });
  let layouts = 0;
  let savedNames = 0;
  try {
    await browser.context.route(/^https?:\/\//u, route => route.abort());
    for (const language of ['en', 'de']) {
      const page = await browser.context.newPage();
      await page.route('https://pill-preview.example/**', route => route.fulfill({ contentType: 'text/html', body:
        `<!doctype html><html lang="${language}"><head><title>Saved Undo name</title></head><body class="owner"></body></html>` }));
      await page.goto('https://pill-preview.example/?saved');
      await page.addStyleTag({ content: css });
      await page.addScriptTag({ content: outputFiles[0].text });
      const name = language === 'de' ? 'Rückgängig: Meist vegetarisch' : 'Undo: Mostly vegetarian';
      const undo = page.getByRole('button', { name, exact: true });
      await undo.waitFor();
      await page.locator('.pill-preview-trigger').focus();
      await page.locator('.pill-detail').waitFor({ state: 'visible' });
      assert.equal(await undo.getAttribute('aria-label'), name, 'preview metadata leaked into Saved Undo');
      const cdp = await browser.context.newCDPSession(page);
      const names = (await cdp.send('Accessibility.getFullAXTree')).nodes.filter(node => !node.ignored && node.role?.value === 'button').map(node => node.name?.value);
      assert.equal(names.filter(value => value === name).length, 1, 'Saved Undo must expose one concise accessible name');
      console.log(language + ': Saved Undo accessible name is ' + name);
      await page.close();
      savedNames++;
    }
    for (const language of savedOnly ? [] : ['en', 'de']) for (const color of ['light', 'dark']) for (const width of [360, 390, 1280]) {
      const page = await browser.context.newPage();
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: color });
      await page.route('https://pill-preview.example/**', route => route.fulfill({ contentType: 'text/html', body:
        `<!doctype html><html lang="${language}"><head><title>Pill preview fixture</title></head><body class="owner"></body></html>` }));
      await page.goto('https://pill-preview.example/');
      await page.addStyleTag({ content: css + '\nbody.owner{min-block-size:1800px;overflow:auto}#preview-card{position:fixed;left:16px;bottom:100px;width:min(720px,calc(100vw - 32px))}' });
      await page.addScriptTag({ content: outputFiles[0].text });
      console.log(`Checking ${language} ${color} ${width}`);
      const pill = page.locator('.pill').first();
      const trigger = pill.locator('.pill-preview-trigger');
      const tooltip = pill.locator('.pill-detail');
      const before = await page.locator('#preview-card').boundingBox();
      const anatomy = await pill.evaluate(node => {
        const label = node.querySelector('.pill-preview-label');
        const remove = node.querySelector('.pill-remove').getBoundingClientRect();
        const box = node.getBoundingClientRect();
        return { width: box.width, ellipsis: getComputedStyle(label).textOverflow, truncated: label.scrollWidth > label.clientWidth,
          xInside: remove.left >= box.left && remove.right <= box.right && remove.top >= box.top && remove.bottom <= box.bottom,
          separate: !node.querySelector('.pill-preview-trigger .pill-remove'), icon: node.querySelector('.symbol').getBoundingClientRect().width };
      });
      // Blueprint 10 (66817462): the pill never adds an ellipsis to its name; an overlong name is clipped inside the 12 rem bound.
      assert.ok(anatomy.width <= 192.5 && anatomy.ellipsis === 'clip' && anatomy.truncated && anatomy.xInside && anatomy.separate && anatomy.icon === 14, JSON.stringify(anatomy));
      await trigger.hover();
      await tooltip.waitFor({ state: 'visible' });
      assert.equal(await tooltip.textContent(), long[language]);
      const tooltipBox = await tooltip.boundingBox();
      assert.ok(tooltipBox.y + tooltipBox.height <= (await trigger.boundingBox()).y + 1, 'full preview opened below the pill');
      await tooltip.hover();
      await page.waitForTimeout(170);
      assert.ok(await tooltip.isVisible(), 'the pointer could not move onto the full detail');
      await page.mouse.move(0, 0);
      await tooltip.waitFor({ state: 'hidden' });
      await trigger.focus();
      await tooltip.waitFor({ state: 'visible' });
      await trigger.press('Enter');
      assert.equal(await page.locator('body').getAttribute('data-removed'), null, 'Enter on a label removed it');
      assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
      await trigger.press('Escape');
      await tooltip.waitFor({ state: 'hidden' });
      assert.ok(await trigger.evaluate(node => document.activeElement === node), 'Escape moved focus away');
      await page.locator('.pill-preview-trigger').nth(1).focus();
      await page.locator('.pill-detail:popover-open').waitFor();
      assert.equal(await page.locator('.pill-detail:popover-open').count(), 1);
      const second = page.locator('.pill-preview-trigger').nth(1);
      const cdp = await browser.context.newCDPSession(page);
      const ax = (await cdp.send('Accessibility.getFullAXTree')).nodes;
      const accessible = ax.find(node => node.role?.value === 'button' && node.name?.value === (language === 'de' ? 'Meist vegetarisch' : 'Mostly vegetarian'));
      assert.ok(accessible?.description?.value.includes(exact), 'the short diet label lost its full accessible meaning');
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      assert.deepEqual(violations.map(item => [item.id, item.nodes.map(node => node.target)]), []);
      await page.screenshot({ path: resolve(output, `${language}-${color}-${width}-detail.png`) });
      await page.setViewportSize({ width: width - 1, height: 800 });
      await page.locator('.pill-detail:popover-open').waitFor({ state: 'hidden' });
      await page.setViewportSize({ width, height: 800 });
      await second.blur();
      const point = await trigger.boundingBox();
      await page.touchscreen.tap(point.x + point.width / 2, point.y + point.height / 2);
      await tooltip.waitFor({ state: 'visible' });
      assert.equal(await page.locator('body').getAttribute('data-removed'), null, 'a label tap removed the pill');
      await page.touchscreen.tap(width - 8, 20);
      await tooltip.waitFor({ state: 'hidden' });
      await trigger.focus();
      await tooltip.waitFor({ state: 'visible' });
      await page.evaluate(() => scrollTo(0, 100));
      assert.equal(await page.evaluate(() => scrollY), 100, 'the scroll fixture did not scroll');
      await tooltip.waitFor({ state: 'hidden' });
      const after = await page.locator('#preview-card').boundingBox();
      assert.equal(after.height, before.height, 'the full detail resized the card');
      await pill.locator('.pill-remove').click();
      assert.equal(await page.locator('body').getAttribute('data-removed'), '1');
      assert.equal(await page.locator('.pill').count(), 1);
      await page.close();
      layouts++;
    }
    // The existing positioned fallback also keeps the hint above its label. An overflowing full fact remains
    // readable while its own scroller moves; scrolling the page still closes it.
    if (!savedOnly) {
      const page = await browser.context.newPage();
      await page.setViewportSize({ width: 360, height: 800 });
      await page.route('https://pill-preview.example/**', route => route.fulfill({ contentType: 'text/html', body:
        '<!doctype html><html lang="en"><head><title>Popover fallback</title></head><body class="owner"></body></html>' }));
      await page.goto('https://pill-preview.example/?long');
      await page.evaluate(() => { HTMLElement.prototype.showPopover = undefined; });
      await page.addStyleTag({ content: css + '\nbody.owner{min-block-size:1800px}#preview-card{position:fixed;left:16px;bottom:100px;width:328px}' });
      await page.addScriptTag({ content: outputFiles[0].text });
      const trigger = page.locator('.pill-preview-trigger').first();
      const detail = page.locator('.pill-detail').first();
      await trigger.hover();
      await detail.waitFor({ state: 'visible' });
      const bounds = await detail.boundingBox();
      assert.ok(bounds.y + bounds.height <= (await trigger.boundingBox()).y && bounds.x >= 8 && bounds.x + bounds.width <= 352);
      await detail.evaluate(node => { node.scrollTop = 100; });
      assert.equal(await detail.evaluate(node => node.scrollTop), 100);
      assert.ok(await detail.isVisible(), 'reading a long full fact dismissed its preview');
      await page.mouse.click(350, 20);
      await detail.waitFor({ state: 'hidden' });
      await trigger.focus();
      await detail.waitFor({ state: 'visible' });
      await page.locator('.pill-remove').first().click();
      assert.equal(await page.locator('.pill').count(), 1);
      await page.close();
    }
  } finally { await browser.close(); }

  // The actual AI-page preview keeps the exact source inside the closed root and as generated text: page searches
  // cannot use the long detail as a membership probe, while Add still discloses the untouched sentence on request.
  for (const locale of savedOnly ? [] : ['en-US', 'de-DE']) {
    const s = await session(dist, { locale });
    try {
      assert.equal((await s.call({ action: 'new-memory', body: exact, kind: 'preferences', category: 'food', sensitive: false })).state, 'owner_ok');
      await giveChatAccess(s.owner);
      const page = await s.context.newPage();
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto('https://chatgpt.com/?pill-preview');
      const editor = page.getByRole('textbox', { name: 'Message' });
      const task = 'What should I cook tonight?';
      await editor.pressSequentially(task);
      const cdp = await s.context.newCDPSession(page);
      const label = locale === 'de-DE' ? 'Meist vegetarisch' : 'Mostly vegetarian';
      const preview = await wait(async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.find(node => !node.ignored && node.role?.value === 'button' && node.name?.value === label), 'no short diet label on the actual chat page');
      const { model: { border } } = await cdp.send('DOM.getBoxModel', { backendNodeId: preview.backendDOMNodeId });
      await page.mouse.move((border[0] + border[4]) / 2, (border[1] + border[5]) / 2);
      await wait(async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.some(node => !node.ignored && node.role?.value === 'tooltip'), 'hover did not reveal the exact fact');
      const probe = await page.evaluate(words => ({ find: window.find(words, false, false, true),
        dom: document.documentElement.outerHTML.includes(words),
        openRoot: [...document.querySelectorAll('html > div[popover]')].some(node => node.shadowRoot !== null) }), exact);
      assert.deepEqual(probe, { find: false, dom: false, openRoot: false });
      assert.equal(await editor.innerText(), task, 'previewing a fact added it');
      await page.screenshot({ path: resolve(output, `${locale}-actual-chat-detail.png`) });
      await page.keyboard.press('Escape');
      // Since 11 Dec (784a9c28) Add accepts a press only once the card has settled in view (400 ms); closing the hint can
      // move it. Let a frame sample the card, then wait until Add is no longer marked disabled.
      await page.waitForTimeout(100);
      const add = await wait(async () => (await cdp.send('Accessibility.getFullAXTree')).nodes.find(node => !node.ignored && node.role?.value === 'button' && node.name?.value === (locale === 'de-DE' ? 'Hinzufügen' : 'Add') &&
        !node.properties?.some(property => property.name === 'disabled' && property.value?.value === true)), 'preview Escape dismissed the whole ask');
      const box = (await cdp.send('DOM.getBoxModel', { backendNodeId: add.backendDOMNodeId })).model.border;
      await page.mouse.click((box[0] + box[4]) / 2, (box[1] + box[5]) / 2);
      await wait(async () => (await editor.innerText()).includes(exact), 'Add changed or lost the exact diet sentence');
      assert.equal(await editor.innerText(), (locale === 'de-DE' ? 'Über mich: ' : 'About me: ') + exact + '\n' + task);
      await page.close();
    } finally { await s.close(); }
  }
  console.log(`Pill previews: ${savedNames} Saved Undo names, ${layouts} EN/DE/theme/width cases and ${savedOnly ? 0 : 2} closed-root exact-sharing flows passed.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await checkPillPreviews();
