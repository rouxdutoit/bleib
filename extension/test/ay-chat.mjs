import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { fixturePaths } from './fixtures.mjs';

const round = value => Math.round(value * 100) / 100;
export async function expectComposerAsk(page, selector) {
  const bounds = await page.locator(selector).evaluate(card => {
    const box = document.querySelector('.composer-dock :is(form,fieldset,rich-textarea)').getBoundingClientRect();
    const send = document.querySelector('#provider-send').getBoundingClientRect();
    const ask = card.getBoundingClientRect();
    const visible = node => node.checkVisibility({ visibilityProperty: true });
    const pills = [...card.querySelectorAll('.chat-ask-info .pill')];
    const header = card.querySelector('.chat-ask-head');
    const title = header?.querySelector('.chat-title');
    const subtitle = header?.querySelector('.chat-ask-sub');
    const actions = header?.querySelector('.chat-ask-actions');
    const info = card.querySelector('.chat-ask-info');
    const inside = (node, outer) => {
      const rect = node.getBoundingClientRect();
      return rect.left >= outer.left && rect.right <= outer.right && rect.top >= outer.top && rect.bottom <= outer.bottom;
    };
    return { gap: box.top - ask.bottom, alignment: box.left - ask.left, width: ask.width - box.width,
      sendClear: ask.bottom <= send.top, height: ask.height, compact: card.matches('.chat-ask:not(.chat-suggestion)'),
      suggestion: card.matches('.chat-suggestion'), needsSuggestion: card.matches('.chat-add.chat-ask'),
      separateRows: Boolean(header && title && subtitle && actions && info && visible(title) && visible(subtitle) &&
        title.textContent.trim() && subtitle.textContent.trim() && inside(header, ask) && inside(info, ask) &&
        inside(actions, header.getBoundingClientRect()) && info.getBoundingClientRect().top >= header.getBoundingClientRect().bottom &&
        subtitle.getBoundingClientRect().top >= title.getBoundingClientRect().bottom),
      pillRows: new Set(pills.map(node => Math.round(node.getBoundingClientRect().top))).size,
      labelsReadable: pills.every(node => {
        const label = node.querySelector('.pill-preview-label, .page-label');
        if (!label || label.scrollWidth <= label.clientWidth) return true;
        const style = getComputedStyle(label);
        const trigger = node.querySelector(':scope > button.pill-preview-trigger');
        const detail = node.querySelector(':scope > .pill-detail[role=tooltip]');
        const exact = detail?.querySelector('.pill-detail-words')?.textContent?.trim();
        const name = trigger?.getAttribute('aria-label')?.trim();
        return style.overflowX === 'hidden' && style.textOverflow === 'ellipsis' && style.whiteSpace === 'nowrap' &&
          trigger && detail && exact && name && trigger.getAttribute('aria-controls') === detail.id &&
          ['true', 'false'].includes(trigger.getAttribute('aria-expanded')) &&
          (exact === name || trigger.getAttribute('aria-describedby')?.split(/\s/u).includes(detail.id));
      }),
      pillsCapped: pills.every(node => node.getBoundingClientRect().width <= 12 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 0.5),
      controlsInside: [...card.querySelectorAll('.pill, button')].filter(visible).every(node => inside(node, ask)),
      scrolling: [card, ...card.querySelectorAll('*')].filter(node => visible(node) && !node.closest('.pill-detail')).some(node => {
        const style = getComputedStyle(node);
        return ['auto', 'scroll'].includes(style.overflowX) && node.scrollWidth > node.clientWidth + 1 ||
          ['auto', 'scroll'].includes(style.overflowY) && node.scrollHeight > node.clientHeight + 1;
      }) };
  });
  assert.equal(round(bounds.gap), 8, JSON.stringify(bounds));
  assert.equal(Math.abs(round(bounds.alignment)), 0);
  assert.equal(round(bounds.width), 0, JSON.stringify(bounds));
  assert.ok(bounds.sendClear, JSON.stringify(bounds));
  if (bounds.needsSuggestion) assert.ok(bounds.suggestion, 'Suggestions use the two-row card: ' + JSON.stringify(bounds));
  if (bounds.suggestion) assert.ok(bounds.separateRows && bounds.pillRows <= 2, JSON.stringify(bounds));
  if (bounds.compact) assert.ok(bounds.height >= 36 && bounds.height <= 44, JSON.stringify(bounds));
  assert.ok(bounds.labelsReadable && bounds.pillsCapped && bounds.controlsInside && !bounds.scrolling, JSON.stringify(bounds));
}

export async function expectSeparateChatOverlays(page) {
  const issues = await page.locator('aside.surface:not(.chat-tells)').evaluate(controls => {
    const root = controls.getRootNode();
    const boxes = [...root.querySelectorAll('aside.surface > .chat-card')]
      .filter(node => node.checkVisibility({ visibilityProperty: true }));
    return boxes.flatMap((node, i) => boxes.slice(i + 1).flatMap(other => {
      const a = node.getBoundingClientRect(), b = other.getBoundingClientRect();
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
        ? [`${node.className} intersects ${other.className}`] : [];
    }));
  });
  assert.deepEqual(issues, []);
}

// A tell takes the ask's place, 8 px above the composer on its leading edge, never the top of the window (real-site
// finding 23).
export async function expectDockedTell(page, selector) {
  const item = page.locator(selector);
  const box = await item.boundingBox();
  const frame = await page.locator('.composer-dock :is(form,fieldset,rich-textarea)').boundingBox();
  assert.ok(box && box.y >= 0 && Math.abs(frame.y - box.y - box.height - 8) < 0.5 && Math.abs(frame.x - box.x) < 0.5,
    JSON.stringify({ box, frame }));
  await expectNoticePalette(item);
}

export async function expectNoticePalette(item) {
  const { colors, dark, frosted, everydayDetail } = await item.evaluate(node => {
    const card = node.matches('.bleib-card') ? node : node.querySelector('.bleib-card');
    const style = getComputedStyle(card);
    const pill = card.querySelector('.pill');
    const mark = card.querySelector('.bleib-card-mark');
    return {
      colors: [style.backgroundColor, getComputedStyle(card.querySelector('.chat-title-text')).color,
        pill && getComputedStyle(pill).color, getComputedStyle(mark).backgroundColor, getComputedStyle(mark).color],
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      frosted: style.backdropFilter !== 'none',
      everydayDetail: pill?.matches('.context-pill:not([data-privacy="health"])'),
    };
  });
  const background = frosted ? dark ? 'rgba(226, 226, 226, 0.87)' : 'rgba(222, 222, 222, 0.94)' : 'rgb(222, 222, 222)';
  const detailInk = dark ? 'rgb(247, 247, 247)' : 'rgb(40, 40, 40)';
  const pillInk = everydayDetail ? detailInk : 'rgb(37, 37, 37)';
  assert.deepEqual(colors, [background, 'rgb(30, 30, 30)', colors[2] === null ? null : pillInk,
    dark ? 'rgb(25, 25, 25)' : 'rgb(255, 255, 255)', dark ? 'rgb(255, 255, 255)' : 'rgb(0, 0, 0)'],
  'Notices use neutral glass, ink text and theme-aware mark tiles');
}

export async function expectAYBadge(context, ai) {
  const worker = context.serviceWorkers()[0];
  await worker.evaluate(async url => {
    const started = performance.now();
    while (performance.now() - started < 1000) {
      const tab = (await chrome.tabs.query({})).find(tab => tab.url === url);
      if (tab && await chrome.action.getBadgeText({ tabId: tab.id }) === '✓') return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw new Error('Expected a tick on the active provider tab');
  }, ai.url());
}

export async function checkAYTells({ context, ai, editor, id, width, output, t }) {
  const populate = async value => {
    await editor.press('ControlOrMeta+a');
    await editor.press('Backspace');
    await editor.pressSequentially(value);
    // A fact is saved once its message is sent (loop 1 P1-7).
    await ai.locator('#provider-send').click();
  };
  const tells = ai.locator('.chat-tells > .bleib-card');
  const saved = t('Saved. It’s yours now.', 'Gespeichert. Jetzt gehört es dir.');
  const captures = [
    t('I prefer cold tea', 'Ich mag eiskalten Tee'),
    t('I like dark chocolate', 'Ich bevorzuge englische Antworten'),
    t('I like coffee', 'Ich mag Kaffee'),
  ];
  for (const [index, value] of captures.entries()) {
    await populate(value);
    await ai.getByRole('heading', { name: saved, exact: true }).waitFor();
    await ai.waitForFunction(count => [...document.querySelectorAll('body > *, html > *')].some(element =>
      element.shadowRoot?.querySelectorAll('.chat-tells .pill-remove').length === count), index + 1).catch(async error => {
      throw new Error(`${id}: save ${index + 1} did not merge (${await ai.locator('aside:visible').allTextContents()})`, { cause: error });
    });
  }
  await expectDockedTell(ai, '.chat-tells > .bleib-card');
  // Pills wrap rather than clip, so every pill's × (its undo) stays inside the card (P1-13).
  const pillLayout = await tells.evaluate(card => {
    const frame = card.getBoundingClientRect();
    const rows = [...card.querySelectorAll('.bleib-card-pills > li')].map(row => row.getBoundingClientRect().top);
    const undos = [...card.querySelectorAll('.pill-remove')].map(control => control.getBoundingClientRect());
    return { lines: new Set(rows).size, inside: undos.every(box => box.left >= frame.left && box.right <= frame.right && box.bottom <= frame.bottom) };
  });
  assert.ok(pillLayout.lines <= 2 && pillLayout.inside, 'Merged tells keep every pill and its undo visible: ' + JSON.stringify(pillLayout));
  await ai.screenshot({ path: join(output, 'moments', id + '-three-saved.png') });
  const worker = context.serviceWorkers()[0];
  await expectAYBadge(context, ai);
  if (id === 'en-US-light-chatgpt-1280') {
    const undo = tells.locator('.pill-remove').first();
    await ai.mouse.move(0, 0);
    await undo.focus();
    await ai.waitForTimeout(6200);
    assert.equal(await tells.locator('.pill-remove').count(), 3, 'Focus pauses dismissal');
  }
  for (let count = captures.length; count > 0; count--) {
    const remove = tells.locator('.pill-remove');
    assert.equal(await remove.count(), count);
    await remove.first().click();
    await remove.nth(count - 1).waitFor({ state: 'detached' });
  }

  await ai.bringToFront();
  await ai.mouse.move(0, 0);
  const site = new URL(ai.url()).pathname.split('/')[1];
  await worker.evaluate(site => chrome.storage.local.set({ waitingExportsV1: { [site]: { arrived: true, requestedAt: Date.now() } } }), site);
  const arrival = t(/Your .* export arrived\./u, /Dein Export von .* ist da\./u);
  const arrived = ai.getByRole('heading', { name: arrival });
  await arrived.waitFor();
  await expectAYBadge(context, ai);
  await expectDockedTell(ai, '.chat-tells > .bleib-card');
  await ai.screenshot({ path: join(output, 'moments', id + '-export-arrived.png') });
  await ai.waitForTimeout(4900);
  await tells.hover();
  await ai.waitForTimeout(1300);
  assert.ok(await arrived.isVisible(), 'Hover pauses dismissal');
  await ai.mouse.move(0, 0);
  await arrived.waitFor({ state: 'detached', timeout: 6700 });
  await worker.evaluate(() => chrome.storage.local.remove('waitingExportsV1'));
}

export async function checkAYRules({ context, origin, output, locale, byName, t }) {
  const cases = [
    ['gemini', t('Plan a weekend in Lisbon for me.', 'Plane ein Wochenende in Lissabon für mich.'), t(/aisle|vegetarian/iu, /Gangplatz|vegan|vegetarisch/iu)],
    // A job and a home city are everyday facts, so a cover letter offers them as they are (journey B P0-4).
    ['claude', t('Write a cover letter for this job.', 'Schreib ein Anschreiben für diese Stelle.'), t(/product designer[\s\S]*Berlin|Berlin[\s\S]*product designer/iu, /Produktdesigner[\s\S]*Berlin|Berlin[\s\S]*Produktdesigner/iu)],
    ['chatgpt', t('What should I cook tonight?', 'Was soll ich heute Abend kochen?'), t(/spicy|cook for two/i, /scharf|für zwei/i)],
  ];
  for (const [site, question, detail] of cases) for (const color of ['light', 'dark']) {
    const page = await context.newPage();
    try {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ colorScheme: color });
      await page.goto(origin + fixturePaths[site].chat + '?memoryOff=1&freshRecipient=1');
      const box = page.getByRole('textbox', { name: 'Message' });
      await page.locator('html > div[popover]').waitFor({ state: 'attached' });
      await typeDraft(context, page, box, question);
      const offer = page.locator('aside:not(.chat-tells) > .chat-add');
      await offer.waitFor().catch(error => { throw new Error(`No task suggestions for ${locale} ${site} ${color}`, { cause: error }); });
      await expectComposerAsk(page, 'aside:not(.chat-tells) > .chat-add');
      if (site === 'claude') assert.equal(await offer.locator('.chat-ask-info .bleib-card-pills > li').count(), 2);
      // Pill labels on an AI's page are generated content (loop 4 security P2-2); their text is in a hidden copy.
      assert.match(await offer.locator('.chat-ask-info .bleib-card-pills').textContent(), detail, `${locale} ${site}`);
      assert.equal(await byName(page, t('Add', 'Hinzufügen')).count(), 1);
      if (site !== 'claude') assert.equal(await offer.getAttribute('data-first-share'), '');
      await page.screenshot({ path: join(output, 'moments', `${locale}-${color}-${site}-1280-task-rule.png`) });
      if (site === 'gemini' && color === 'light') await speedGate(context, page, locale, cases.map(([, draft]) => draft));
    } finally { await page.close(); }
  }
}

async function typeDraft(context, page, editor, text) {
  if (/^[\x20-\x7e]+$/u.test(text)) return editor.pressSequentially(text);
  // Playwright inserts non-ASCII text without key events. The draft guard needs
  // the trusted key and input sequence a localized keyboard produces.
  const cdp = await context.newCDPSession(page);
  try {
    await editor.focus();
    for (const segment of text.split(/([^\x20-\x7e])/u).filter(Boolean)) {
      if (/^[\x20-\x7e]+$/u.test(segment)) await page.keyboard.type(segment);
      else {
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: segment, text: segment });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: segment });
      }
    }
  } finally { await cdp.detach(); }
}

async function speedGate(context, page, locale, drafts) {
  const source = fileURLToPath(new URL('../../wallet/src/task-rules.ts', import.meta.url));
  const { outputFiles } = await build({ entryPoints: [source], bundle: true, write: false, globalName: 'bleibTaskRules', format: 'iife' });
  await page.addScriptTag({ content: outputFiles[0].text });
  const cdp = await context.newCDPSession(page);
  try {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const samples = await page.evaluate(({ drafts, locale }) => {
      const requests = [...drafts, 'z'.repeat(500), 'Rewrite this exactly, using placeholders', 'Finde ein Restaurant in meiner Nähe'];
      const language = locale.startsWith('de') ? 'de' : 'en';
      return Array.from({ length: 5 }, () => {
        const start = performance.now();
        for (let i = 0; i < 200; i++) for (const request of requests) window.bleibTaskRules.taskNeeds(request, language);
        return (performance.now() - start) / (200 * requests.length);
      });
    }, { drafts, locale });
    const median = samples.sort((a, b) => a - b)[2];
    assert.ok(median < 2, `Task rules took ${median} ms/draft on the low-end profile`);
    console.log(JSON.stringify({ taskRulesChrome4x: { locale, samples, median } }));
  } finally { await cdp.detach(); }
}
