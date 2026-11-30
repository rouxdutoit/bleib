// Real-site P0 (0.9.11): after a run of three AIs the bleib window showed the empty library, no reveal, and the answer
// was gone. The run handed the answer to the window once and cleared it; a save made elsewhere while the window was in
// the background drew the window again as it came forward, between the route and the reveal, and the reveal was lost.
// It also checks the run's end: Done on the summary after Try It ends the run (it brought the practice forward again).
// node test/chrome-import-redraw.mjs. Real Chrome, offline fixtures on BLEIB_REDRAW_PORT.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths, memorySwitchLabels } from './fixtures.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.BLEIB_REDRAW_PORT ?? Number(process.env.BLEIB_PORT_BASE ?? 65400) + 115);
const origin = `http://127.0.0.1:${port}`;
const suite = 'chrome-' + (port.toString(16) + '0000000000').slice(0, 12);
const sites = ['chatgpt', 'claude', 'gemini'];
const names = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };

// Each AI's chat, and its memory settings with switches that move when clicked; Claude's memory is already off.
const server = createServer((request, response) => {
  const url = new URL(request.url, origin);
  const site = url.pathname.split('/')[1];
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (!fixturePaths[site]) return response.end('Not found');
  response.end(fixture(url).replace('</main>', `<script>
  const refresh = () => {
    document.getElementById('redraw-settings')?.remove();
    if (!/settings|saved-info/i.test(location.href)) return;
    const panel = document.createElement(location.hash ? 'dialog' : 'section');
    panel.id = 'redraw-settings';
    if (location.hash) panel.open = true;
    for (const text of ${JSON.stringify(memorySwitchLabels[site] ?? [])}) {
      const control = document.createElement('button');
      control.role = 'switch';
      control.setAttribute('aria-checked', ${site === 'claude' ? "'false'" : "'true'"});
      control.textContent = text;
      control.setAttribute('aria-label', text);
      control.addEventListener('click', () => control.setAttribute('aria-checked', 'false'));
      panel.append(control);
    }
    document.querySelector('main').append(panel);
  };
  refresh();
  addEventListener('hashchange', refresh);
  </script></main>`));
});
server.listen(port, '127.0.0.1');
await once(server, 'listening');
execFileSync(process.execPath, ['build.mjs'], { cwd: dir, env: { ...process.env, BLEIB_FIXTURE_ORIGIN: origin, BLEIB_FIXTURE_SUITE: suite }, stdio: 'ignore' });

// ChatGPT's answer is shaped like the real one: 310 lines, a few about the person and a long list of memories.
const garden = Array.from({ length: 300 }, (_, index) => `I once noted fact number ${index + 1} about my garden.`);
const answers = {
  chatgpt: { about: ['I live in Berlin.', 'I work as a nurse.'], preferences: ['I prefer short answers.'],
    memories: ['I am vegetarian.', 'I have asthma.', 'I have asked about hiking routes in the Black Forest.', ...garden,
      'I prefer aisle seats.', 'I have a dog called Juno.', 'I cook for two.', 'I run on Sundays.'] },
  claude: { about: [], preferences: [], memories: [] },
  gemini: { about: [], preferences: ['I prefer metric units.'], memories: ['I play the cello.', 'I live near the Elbe.'] },
};
const revealOf = (owner, site) => owner.getByRole('dialog', { name: `This is what ${names[site]} kept about you.`, exact: true });

const browser = await brandedChrome('en-US', 'light', true);
const { context } = browser;
context.setDefaultTimeout(20_000);
await context.route(/^https?:\/\//u, route => new URL(route.request().url()).origin === origin ? route.continue()
  : /bleib\.dev/u.test(route.request().url()) ? route.fulfill({ contentType: 'text/html', body: '<title>bleib</title>' }) : route.abort());
try {
  await browser.install(`${dir}dist/${suite}-chrome`);
  let owner;
  for (let i = 0; i < 100 && !owner; i++) { owner = context.pages().find(page => page.url().endsWith('/owner.html')); if (!owner) await delay(100); }
  assert.ok(owner, 'setup did not open');
  const base = owner.url().split('/owner.html')[0];
  await owner.getByRole('button', { name: 'Other Options', exact: true }).click();
  await owner.getByRole('menuitem', { name: 'Use a Passphrase Instead' }).click();
  await owner.getByRole('button', { name: 'Use This Passphrase', exact: true }).click();
  await owner.getByRole('region', { name: 'Bring your memories' }).waitFor();
  let next = context.waitForEvent('page');
  await owner.getByRole('button', { name: 'Continue', exact: true }).click();
  for (const [index, site] of sites.entries()) {
    const ai = await next;
    await ai.waitForURL(origin + fixturePaths[site].chat);
    await ai.waitForFunction(() => window.events?.some(event => event.type === 'script-send'), null, { timeout: 15_000 });
    if (sites[index + 1]) next = context.waitForEvent('page');
    if (site === 'gemini') {
      // A save made elsewhere while the bleib window is in the background, and the window comes forward as a tab does:
      // it gets focus right after the run routes it to the reveal, while it draws.
      const popup = await context.newPage();
      await popup.goto(`${base}/popup.html`);
      await popup.getByRole('searchbox').fill('I have hay fever.');
      await popup.getByRole('searchbox').press('Enter');
      await popup.locator('.popup-told').waitFor();
      await popup.close();
      await owner.evaluate(() => addEventListener('hashchange', () => {
        const forward = () => document.querySelector('dialog[open]') ? setTimeout(forward, 1) : dispatchEvent(new Event('focus'));
        forward();
      }, { once: true }));
    }
    await ai.evaluate(text => window.fixtureReply(text), JSON.stringify({ format: 'bleib-import', version: 1, source: site, language: 'en', ...answers[site] }, null, 2));
    if (site !== 'claude') await ai.locator('aside .chat-card', { hasText: `${names[site]}’s answer is in bleib.` }).waitFor();
  }
  // The last AI is read: the first reveal is in the bleib window, with ChatGPT's whole answer.
  const first = revealOf(owner, 'chatgpt');
  await first.waitFor({ timeout: 15_000 }).catch(async () => {
    throw new Error(`no reveal after the run: ${owner.url()}, ${await owner.locator('dialog[open]').count()} sheets open`);
  });
  assert.match(await first.locator('.sheet-header').innerText(), /\b309\b/u, 'the reveal does not hold ChatGPT’s answer');
  // A reload while the reveal waits shows the same reveal again, never the paste step.
  await owner.reload();
  await first.waitFor({ timeout: 15_000 }).catch(async () => {
    throw new Error(`no reveal after a reload: ${(await owner.locator('dialog[open]').allInnerTexts()).join(' | ').slice(0, 200)}`);
  });
  assert.equal(await owner.locator('textarea.paste-field:visible').count(), 0, 'a reload fell back to the paste step');
  // lf7 gate, failure B: a button always has a name. From here to the summary, every DOM change is looked at as it
  // happens (a MutationObserver runs before the page's next task), so a sheet's primary that is nameless for one moment,
  // as the summary's was while it read the run, is caught every time, not only when axe happens to scan then. Each
  // name a sheet's primary shows is kept too, so the pending Switch Off is seen with its own.
  await owner.evaluate(() => {
    const nameOf = node => (node.getAttribute('aria-label') ?? '').trim()
      || (node.getAttribute('aria-labelledby') ?? '').split(/\s+/u).map(id => document.getElementById(id)?.textContent ?? '').join(' ').trim()
      || node.textContent.trim() || node.title.trim();
    const shown = node => node.checkVisibility() && !node.closest('[aria-hidden="true"], [inert]');
    window.namelessButtons = [];
    window.primaryNames = [];
    const look = () => {
      for (const node of document.querySelectorAll('button.primary, dialog[open] button')) {
        if (shown(node) && !nameOf(node)) {
          window.namelessButtons.push({ className: node.className, sheet: node.closest('dialog')?.querySelector('h1, h2')?.textContent ?? null });
        }
      }
      const primary = [...document.querySelectorAll('dialog[open] .sheet-actions button.primary')].find(shown);
      const name = primary ? nameOf(primary) : undefined;
      if (primary && window.primaryNames.at(-1)?.name !== name) {
        window.primaryNames.push({ name, disabled: primary.disabled, busy: primary.getAttribute('aria-busy') === 'true' });
      }
    };
    new MutationObserver(look).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    look();
  });
  // Deciding there moves the run on, and the answer is gone from the run.
  await first.getByRole('button', { name: 'Switch Off ChatGPT’s Memory', exact: true }).click();
  await revealOf(owner, 'gemini').waitFor();
  const kept = await owner.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1.steps.find(step => step.site === 'chatgpt'));
  assert.equal(kept.answer, undefined, 'ChatGPT’s answer stayed in the run after the person decided');
  // The summary: Try It brings the practice forward; back in bleib, Done ends the run there and then.
  await revealOf(owner, 'gemini').getByRole('button', { name: 'Switch Off Gemini’s Memory', exact: true }).click();
  const summary = owner.getByRole('dialog', { name: 'Bring your memories', exact: true });
  await summary.getByText('Your memories are in your bleib.', { exact: true }).waitFor();
  await summary.getByRole('button', { name: 'Try It in Gemini', exact: true }).waitFor();
  const { nameless, names: shownNames } = await owner.evaluate(() => ({ nameless: window.namelessButtons, names: window.primaryNames }));
  assert.deepEqual(nameless, [], 'a button showed without a name between Switch Off and the summary');
  // While Switch Off is pending, its button is dimmed and busy, and says what is happening.
  for (const site of ['ChatGPT', 'Gemini']) {
    const at = shownNames.findIndex(item => item.name === `Switch Off ${site}’s Memory`);
    assert.ok(at >= 0, `the ${site} reveal's primary was never seen: ${JSON.stringify(shownNames)}`);
    assert.deepEqual(shownNames[at + 1], { name: `Switching Off ${site}’s Memory…`, disabled: true, busy: true },
      `${site}: the pending Switch Off has no name of its own: ${JSON.stringify(shownNames)}`);
  }
  assert.equal(shownNames.at(-1).name, 'Try It in Gemini', `the summary's primary: ${JSON.stringify(shownNames)}`);
  await summary.getByRole('button', { name: 'Try It in Gemini', exact: true }).click();
  await summary.getByRole('button', { name: 'Try It in Gemini', exact: true }).waitFor({ state: 'detached' });
  await owner.bringToFront();
  await summary.getByRole('button', { name: 'Done', exact: true }).click();
  await summary.waitFor({ state: 'detached', timeout: 10_000 }).catch(() => { throw new Error('Done after Try It did not close the summary'); });
  assert.equal(await owner.evaluate(async () => (await chrome.storage.session.get('importTourV1')).importTourV1), undefined, 'Done left the run going');
  console.log(JSON.stringify({ importRedraw: 'green' }));
} finally {
  await browser.close();
  server.close();
}
