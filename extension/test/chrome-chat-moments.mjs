// Real-Chrome captures and checks of every in-page moment on the provider fixtures (blueprints 10–14, decisions 6, 8–10):
// the composer's Use from bleib, the compact ask and first share, Added and its receipt, a quiet save, Save to bleib?,
// the before-you-send warning and its … menu, a learned working rule, Always add, the locked ask, and the journey tips.
// Asks float 8 px above the composer on its leading edge, never wider, and never move the composer, the draft or Send;
// tells take the ask's place there, one at a time. node test/chrome-chat-moments.mjs   BLEIB_ARTIFACTS sets the capture folder.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { brandedChrome } from './chrome-session.mjs';
import { fixture, fixturePaths } from './fixtures.mjs';
import { geometryIssues } from './geometry.mjs';
import { titleCaseIssues } from './title-case.mjs';
import { skipFirstImport } from './first-import.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { chooseOwnPassphrase } from './setup-helpers.mjs';
import { askFrame, pressShare } from './private-ask-helpers.mjs';

const dir = fileURLToPath(new URL('..', import.meta.url));
const sites = { chatgpt: 'https://chatgpt.com/', claude: 'https://claude.ai/new', gemini: 'https://gemini.google.com/app?authuser=0' };
const providerByHost = Object.fromEntries(Object.entries(sites).map(([site, href]) => [new URL(href).host, site]));
const markers = {
  chatgpt: '<a data-testid="accounts-profile-button" data-account-id="account-a1" data-workspace-id="workspace-a1" href="/w/workspace-a1/account-a1">Profile</a>',
  claude: '<button data-testid="user-menu-trigger" data-account-id="account-a1" data-organization-id="workspace-a1">Profile</button>' +
    '<button data-testid="user-menu-button" data-account-id="account-a1" data-organization-id="workspace-a1">Account</button>',
  gemini: '<a href="https://accounts.google.com/SignOutOptions?authuser=0" aria-label="Google Account: Test (a@example.test)">Profile</a>',
};
const phrase = 'offline chat moments fixture passphrase';
const words = {
  'en-US': { query: 'Plan a weekend in Lisbon', save: 'I prefer window seats.', private: 'I have diabetes.', rules: ['Do it how Apple would', 'Make it look like Apple would'],
    aboutLine: 'About me: I prefer aisle seats. I am vegetarian.', receiptPills: ['Aisle seat', 'Vegetarian'],
    more: 'Other Options', passphrase: 'Use a Passphrase Instead', create: 'Create Your bleib', memories: [['I prefer aisle seats.', 'preferences', 'travel'],
      ['I am vegetarian.', 'preferences', 'food'], ['I have asthma.', 'health']] },
  'de-DE': { query: 'Plane ein Wochenende in Lissabon', save: 'Ich mag eiskalten Tee.', private: 'Ich habe Diabetes.', rules: ['Mach es wie Apple', 'Gestalte es im Stil von Apple'],
    aboutLine: 'Über mich: Ich bevorzuge einen Gangplatz. Ich esse vegetarisch.', receiptPills: ['Gangplatz', 'Vegetarisch'],
    more: 'Weitere Optionen', passphrase: 'Passphrase verwenden', create: 'Dein bleib erstellen', memories: [['Ich bevorzuge einen Gangplatz.', 'preferences', 'travel'],
      ['Ich esse vegetarisch.', 'preferences', 'food'], ['Ich habe Asthma.', 'health']] },
};

// Runs in the page against bleib's shadow root: where the ask, tell and tips sit relative to the provider's composer.
function placement(root, state) {
  const issues = [];
  const rect = node => node.getBoundingClientRect();
  const editor = document.querySelector('.composer-dock [role="textbox"], .composer-dock textarea');
  const frame = rect(editor.closest('form[data-type="unified-composer"], fieldset, rich-textarea') ?? editor);
  const send = rect(document.querySelector('#provider-send'));
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const ask = root.querySelector('aside.surface:not(.chat-tells) > :is(.chat-card, .composer-use)');
  if (ask && ask.checkVisibility()) {
    const box = rect(ask);
    const surface = ask.parentElement;
    const shownCards = [...surface.children].filter(node => node.checkVisibility()).map(rect);
    const lowest = Math.max(...shownCards.map(card => card.bottom));
    // Over a greeting the ask docks in free room (0.9.11 P0): 8 px below the composer, or 8 px above the greeting.
    if (surface.dataset.dock === 'below') {
      const highest = Math.min(...shownCards.map(card => card.top));
      if (Math.abs(highest - frame.bottom - 8) > 0.5) issues.push(`the ask docked below sits ${highest - frame.bottom} px under the composer, not 8`);
      if (lowest > innerHeight) issues.push('the ask docked below leaves the window');
    } else if (surface.dataset.dock === 'above') {
      if (lowest > frame.top - 8) issues.push('the ask docked above the greeting reaches the composer');
    } else if (Math.abs(frame.top - lowest - 8) > 0.5) issues.push(`the ask sits ${frame.top - lowest} px above the composer, not 8`);
    // Add never stands alone: what it adds shows with it (0.9.11 P0, the Add tap is the consent).
    const add = ask.querySelector('.share-confirm');
    const info = ask.querySelector('.chat-ask-info');
    if (add?.checkVisibility() && ask.matches('.chat-add')) {
      const pills = [...(info?.querySelectorAll('.pill') ?? [])].filter(pill => pill.checkVisibility() && rect(pill).width > 0);
      if (!info?.checkVisibility() || !rect(info).width || !pills.length) issues.push('Add shows without what it adds');
    }
    if (Math.abs(box.left - frame.left) > 0.5) issues.push(`the ask starts ${box.left - frame.left} px from the composer's leading edge`);
    if (box.width > frame.width + 0.5) issues.push('the ask is wider than the composer');
    if (overlaps(box, frame) || overlaps(box, send)) issues.push('the ask covers the composer or Send');
  }
  for (const tip of root.querySelectorAll('.tip-popover:popover-open')) {
    const box = rect(tip);
    if (overlaps(box, frame) || overlaps(box, send)) issues.push('a tip covers the composer or Send');
    if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) issues.push('a tip leaves the window');
    if ([...tip.querySelectorAll('h2, p')].some(text => text.scrollHeight > text.clientHeight + 1 || text.scrollWidth > text.clientWidth + 1)) issues.push('a tip clips its text');
  }
  const tells = root.querySelector('.chat-tells');
  const shown = [...tells.children].filter(node => node.checkVisibility());
  if (shown.filter(node => node.matches('.bleib-card')).length > 1) issues.push('more than one tell shows');
  const tell = root.querySelector('.chat-receipt-tell:popover-open') ?? (tells.checkVisibility() ? shown.find(node => node.matches('.bleib-card')) : undefined);
  if (tell) {
    // A tell takes the ask's place, 8 px above the composer on its leading edge, never the top of the window (real-site
    // finding 23). One that comes while a card still shows there (a tip beside Save to bleib?, a warning's tip) sits 8 px
    // above that card instead, covering neither.
    const box = rect(tell);
    const card = ask?.checkVisibility() && tell.closest('.chat-tells') ? rect(ask) : undefined;
    const dock = tells.dataset.dock;
    if (dock === 'below') {
      const base = card ? card.bottom : frame.bottom;
      if (Math.abs(box.top - base - 8) > 0.5) issues.push(`the tell docked below sits ${box.top - base} px under the ${card ? 'card' : 'composer'}, not 8`);
    } else if (!dock) {
      const base = card ? card.top : frame.top;
      if (Math.abs(base - box.bottom - 8) > 0.5) issues.push(`the tell sits ${base - box.bottom} px above the ${card ? 'card at the composer' : 'composer'}, not 8`);
    }
    if (card && overlaps(box, card)) issues.push('the tell covers the card at the composer');
    if (Math.abs(box.left - frame.left) > 0.5) issues.push(`the tell starts ${box.left - frame.left} px from the composer's leading edge`);
    if (overlaps(box, frame)) issues.push('the tell covers the composer');
  }
  // bleib never covers the AI's own top bar or, with an ask, its greeting (real-site findings 4 and 22).
  const page = [...document.querySelectorAll('.conversation > h1, .account-bar, .greeting, .greeting-note')].filter(node => node.checkVisibility());
  const words = node => { const text = document.createRange(); text.selectNodeContents(node); return text.getBoundingClientRect(); };
  for (const node of [ask, tell].filter(item => item?.checkVisibility())) {
    for (const own of page) {
      if (overlaps(rect(node), own.matches('.greeting, .greeting-note') ? words(own) : rect(own))) issues.push(`bleib covers the page's ${own.className || own.tagName}`);
      // A full gap (8 px) from the page's own lines, never touching them (re-test of 0.9.11, N15 residue).
      const line = own.matches('.greeting, .greeting-note') ? words(own) : undefined;
      const box = rect(node);
      const apart = line && Math.max(line.top - box.bottom, box.top - line.bottom);
      if (line && line.left < box.right && line.right > box.left && apart >= 0 && apart < 7.5) issues.push(`bleib sits ${apart.toFixed(1)} px from the page's ${own.className}`);
    }
  }
  if (state === 'receipt') {
    const panel = root.querySelector('.chat-receipt-tell:popover-open');
    if (!panel) issues.push('the receipt did not open');
    else {
      const focused = root.activeElement;
      if (getComputedStyle(panel).outlineStyle !== 'none' || focused && getComputedStyle(focused).outlineStyle !== 'none' && focused.matches('.chat-title')) {
        issues.push('the receipt outlines its container');
      }
      if (panel.querySelector('summary, details, .receipt-disclosure')) issues.push('the receipt hides its text behind a disclosure');
      if (!panel.querySelector('.save-exact')?.textContent.trim()) issues.push('the receipt does not show what was added inline');
      // One yellow card: the exact text is plain secondary text on it, never a bordered field, and no panel shows
      // around the card (loop-2 P2-3).
      const exact = getComputedStyle(panel.querySelector('.save-exact'));
      if (exact.borderTopStyle !== 'none' || exact.backgroundColor !== 'rgba(0, 0, 0, 0)') issues.push(`the receipt draws its text in a box (${exact.borderTopStyle}, ${exact.backgroundColor})`);
      const behind = getComputedStyle(panel);
      if (behind.backgroundColor !== 'rgba(0, 0, 0, 0)' || behind.borderTopStyle !== 'none' || behind.backdropFilter !== 'none') issues.push('the receipt panel shows a second edge around its card');
      if (panel.textContent.includes('→')) issues.push('the receipt shows the purpose string');
      // A link names its destination plainly ("In Aktivität öffnen"), never in quotes (loop 1 P2-7).
      if (/[„“"]/u.test(panel.querySelector('.bleib-card > .quiet-action')?.textContent ?? '')) issues.push('the receipt link quotes its destination');
    }
  }
  if (state === 'use-tip') {
    // TipKit's popover tip points at the key it teaches and never takes it away (loop-1 P0-1).
    const tip = root.querySelector('.tip-popover:popover-open');
    const key = [...root.querySelectorAll('.composer-use')].find(node => node.checkVisibility());
    if (!tip) issues.push('the Use from bleib tip did not show');
    else if (!key) issues.push('the tip took the Use from bleib key away');
    else {
      if (tip.closest('aside.surface')) issues.push('the tip sits inside the composer surface');
      const box = rect(tip);
      const target = rect(key);
      const centre = target.left + target.width / 2;
      if (box.bottom > target.top || target.top - box.bottom > 16) issues.push(`the tip is ${target.top - box.bottom} px above its key, not beside it`);
      if (centre < box.left || centre > box.right) issues.push('the tip is not over its key');
      if (Math.abs(box.left + parseFloat(tip.style.getPropertyValue('--tip-arrow')) - centre) > 1) issues.push('the tip’s arrow does not point at its key');
    }
  }
  if (state === 'save-ask') {
    const offer = root.querySelector('.save-offer');
    if (offer.querySelector('.save-exact') || !offer.querySelector('.pill[title]')) issues.push('Save to bleib? shows the fact twice');
  }
  // The warning's … menu opens upward from the row on the composer and covers neither the draft nor Send (loop 1 P2-6).
  if (state === 'warning-menu') {
    const menu = root.querySelector('.menu-items:popover-open');
    const row = root.querySelector('.draft-warning.chat-ask');
    if (!menu) issues.push('the warning menu did not open');
    else {
      const box = rect(menu);
      if (overlaps(box, frame) || overlaps(box, send)) issues.push('the warning menu covers the composer or Send');
      const more = rect(row.querySelector('.more-menu'));
      if (box.bottom > more.top + 0.5) issues.push(`the warning menu does not open upward from … (bottom ${box.bottom}, … top ${more.top})`);
    }
  }
  if (state === 'warning') {
    const row = root.querySelector('.draft-warning.chat-ask');
    const more = row.querySelector('.more-menu');
    if (!row.querySelector(':scope > .chat-ask-symbol[data-symbol="warning"]') || row.querySelector(':scope > .brand-mark')) issues.push('the warning does not lead with its symbol');
    if (!more || rect(more).width !== 24 || rect(more).height !== 24 || rect(row.querySelector('.chat-ask-dismiss')).height !== 18) issues.push('the … menu is not the 24 px accessory beside the 18 px ×');
    const visible = [...row.querySelectorAll('button')].filter(node => node.checkVisibility() && !node.closest('[popover]'));
    if (visible.length !== 3) issues.push(`the warning row shows ${visible.length} buttons, not Replace, … and ×`);
    // One × per card: a tip folded over the warning row has none of its own (loop-2 P2-2).
    const closes = [...row.parentElement.querySelectorAll('.notice-x')].filter(node => node.checkVisibility() && !node.closest('[popover]'));
    if (closes.length !== 1) issues.push(`the warning card shows ${closes.length} × buttons`);
  }
  return issues;
}

function composerState() {
  const rect = node => { const box = node.getBoundingClientRect(); return [box.left, box.top, box.width, box.height].join(','); };
  const editor = document.querySelector('.composer-dock [role="textbox"], .composer-dock textarea');
  return [rect(editor.closest('form, fieldset, rich-textarea') ?? editor), rect(editor), rect(document.querySelector('#provider-send')),
    document.querySelector('.history')?.scrollTop].join('|');
}

export async function chatMoments({ color, locale, output, found }) {
  const say = words[locale];
  const path = await mkdtemp(join(tmpdir(), 'bleib-chat-moments-'));
  // No default viewport, so the small unlock window keeps the size bleib gives it; each chat page sets its own.
  const browser = await brandedChrome(locale, color, true, undefined, [], { viewport: null });
  let captures = 0;
  try {
    await cp(resolve(dir, 'dist/chrome'), path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const site = providerByHost[url.host];
      if (!site) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths[site].chat + url.search, url.origin)).replace('</main>', markers[site] + '</main>') });
    });
    const id = await browser.install(path);
    let owner;
    for (let i = 0; i < 300 && !owner; i++) {
      owner = browser.context.pages().find(page => page.url() === `chrome-extension://${id}/owner.html`);
      if (!owner) await delay(30);
    }
    await owner.getByRole('button', { name: say.more, exact: true }).click();
    await owner.getByRole('menuitem', { name: say.passphrase }).click();
    await chooseOwnPassphrase(owner);
    await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
    await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
    await owner.getByRole('button', { name: say.create, exact: true }).click();
    await skipFirstImport(owner);
    const command = async value => {
      const reply = await owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), value);
      assert.equal(reply.state, 'owner_ok', value.action);
      return reply.value;
    };
    for (const [body, kind, category] of say.memories) await command({ action: 'new-memory', body, kind, category, sensitive: kind === 'health' });
    await giveChatAccess(owner);

    for (const site of Object.keys(sites)) {
      const chat = await browser.context.newPage();
      await chat.setViewportSize({ width: 1280, height: 800 });
      const cdp = await browser.context.newCDPSession(chat);
      const inShadow = async (declaration, args = []) => {
        const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
        const roots = [];
        const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
        walk(root);
        for (const shadow of roots) {
          const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
          const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
            arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true, awaitPromise: true });
          if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
          if (result.value !== undefined && result.value !== null) return result.value;
        }
      };
      const waitShadow = async (selector, gone = false) => {
        for (let i = 0; i < 200; i++) {
          const present = await inShadow('function (root, selector) { const node = root.querySelector(selector); return node ? node.checkVisibility() : null; }', [selector]);
          if (Boolean(present) !== gone) return;
          await delay(50);
        }
        throw new Error(`${gone ? 'Still showing' : 'Missing'} ${selector} on ${site} (${locale} ${color})`);
      };
      const clickShadow = async selector => {
        const box = await inShadow('function (root, selector) { const box = root.querySelector(selector)?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }', [selector]);
        if (!box) throw new Error('Cannot click ' + selector);
        await chat.mouse.click(box[0], box[1]);
        await chat.mouse.move(1, 1);
      };
      const editor = chat.getByRole('textbox', { name: 'Message' });
      // Types every character as its own key, as a German keyboard does for ü or ß, where Playwright would insert text.
      const typeKeys = async text => {
        for (const key of text) {
          if (/^[\x20-\x7e]$/u.test(key)) await chat.keyboard.press(key);
          else for (const type of ['keyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, key, ...(type === 'keyDown' && { text: key, unmodifiedText: key }) });
        }
      };
      const clear = async () => {
        await editor.focus();
        await chat.keyboard.press('ControlOrMeta+a');
        await chat.keyboard.press('Backspace');
        await delay(300);
      };
      const capture = async (state, extra = []) => {
        await delay(350);
        captures++;
        const name = `chat-${locale}-${color}-${site}-${state}`;
        await chat.screenshot({ path: join(output, name + '.png'), animations: 'disabled' });
        const issues = [...extra, ...await inShadow(`function (root) { return (${geometryIssues.toString()})(root); }`),
          ...await inShadow(`function (root) { return (${titleCaseIssues.toString()})(root); }`),
          ...await inShadow(`function (root, state) { return (${placement.toString()})(root, state); }`, [state])];
        if (issues.length) (found[`${color} ${locale} ${site} ${state}`] ??= []).push(...issues);
      };
      // Founder item 19: each chat moment teaches once, the first time it comes, whatever other asks were used before
      // it (loop-1 P1-1). Only the first AI sees them; a later AI has nothing left to teach.
      const expectTip = async (state, id) => {
        let shown = '';
        for (let i = 0; i < 40 && shown !== id; i++) {
          shown = await inShadow('function (root) { return [...root.querySelectorAll(".guidance-tip")].filter(node => node.checkVisibility()).map(node => node.dataset.tip).join(",") || "none"; }');
          if (shown !== id) await delay(50);
        }
        if (shown !== id) (found[`${color} ${locale} ${site} ${state}`] ??= []).push(`the ${id} tip did not show at its moment (${shown})`);
        // Promise audit X05: the site can read its composer before Send, so the tip says so and never promises otherwise.
        const said = await inShadow('function (root, id) { return root.querySelector(`.guidance-tip[data-tip="${id}"]`)?.textContent ?? ""; }', [id]);
        if (/nothing is sent until|gesendet wird erst/iu.test(said) || (['first-card', 'first-warning'].includes(id) &&
          !(locale.startsWith('de') ? /auch vor dem Senden/u : /even before you press Send/u).test(said))) {
          (found[`${color} ${locale} ${site} ${state}`] ??= []).push(`the ${id} tip does not say the site can read the box before Send: ${said}`);
        }
      };
      // An ask never moves the provider's composer, its draft or Send (layout shift 0).
      const typeAsk = async (text, selector) => {
        await clear();
        const before = await chat.evaluate(composerState);
        await editor.pressSequentially(text);
        await waitShadow(selector);
        await delay(250);
        const after = await chat.evaluate(composerState);
        return before === after ? [] : [`the composer moved: ${before} → ${after}`];
      };

      await chat.goto(sites[site]);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      // Use from bleib rests at the composer only while it is focused and empty.
      await editor.focus();
      await waitShadow('.composer-use');
      await capture('composer-use');
      await editor.pressSequentially('P');
      await waitShadow('.composer-use', true);

      // The first ask in each AI is its first share. Like AutoFill it has no trailing ×: each pill's × leaves a
      // detail out, and typing on keeps the ask in place.
      const shift = await typeAsk(say.query, '.chat-ask.chat-add');
      const askShape = await inShadow(`function (root) {
        const ask = root.querySelector('.chat-ask.chat-add');
        if (!ask) return null;
        return { close: ask.querySelectorAll(':scope > .chat-ask-dismiss').length,
          names: [...ask.querySelectorAll('.pill-remove')].map(node => node.getAttribute('aria-label')) };
      }`);
      const leaveOut = locale === 'de-DE' ? /^\S.* weglassen$/u : /^Leave out \S/u;
      if (askShape.close || !askShape.names.length || !askShape.names.every(name => leaveOut.test(name)))
        shift.push('the add ask is not pills with their own ×: ' + JSON.stringify(askShape));
      await capture('ask', shift);
      if (site === 'chatgpt') await expectTip('ask', 'first-card');
      let gaps = 0;
      const watch = (async () => { for (let i = 0; i < 40; i++) { if (!await inShadow('function (root) { return root.querySelector(".chat-ask.chat-add") ? true : null; }')) gaps++; await delay(20); } })();
      await editor.pressSequentially(locale === 'de-DE' ? ' bitte' : ' please');
      await watch;
      await waitShadow('.chat-ask.chat-add:not([data-refreshing])');
      if (gaps) (found[`${color} ${locale} ${site} ask`] ??= []).push(`typing on hid the ask ${gaps} times`);
      const receipt = async () => {
        await clickShadow('.chat-tells .receipt-popover > button');
        await waitShadow('.chat-receipt-tell .save-exact');
        // The receipt's pills name what was shared, as the ask did, not its kinds (loop 1 P1-5).
        const receiptPills = await inShadow('function (root) { return [...root.querySelectorAll(".chat-receipt-tell .pill")].map(node => node.textContent.trim()); }');
        if (JSON.stringify(receiptPills) !== JSON.stringify(say.receiptPills))
          (found[`${color} ${locale} ${site} receipt`] ??= []).push(`the receipt pills read ${JSON.stringify(receiptPills)}`);
        await capture('receipt');
        await chat.keyboard.press('Escape');
      };
      if (site === 'chatgpt') {
        // The first Add, with the first card's tip open, always adds: nothing in the card moves between the press and
        // the click (loop-1 P2-5).
        await expectTip('ask-typed-on', 'first-card');
        await inShadow(`function (root) {
          const at = () => JSON.stringify(root.querySelector('.chat-add .share-confirm')?.getBoundingClientRect());
          root.addEventListener('pointerdown', () => { root.bleibPressed = at(); }, { capture: true, once: true });
          root.addEventListener('click', () => { root.bleibMoved = root.bleibPressed !== at(); }, { capture: true, once: true });
          return true;
        }`);
      }
      await clickShadow('.chat-add .share-confirm');
      await waitShadow('.chat-tells > .bleib-card');
      const addedAt = performance.now();
      // The draft gets each memory as its stored sentence, never a fragment such as "einen Gangplatz" (loop 1 P1-4).
      const line = (await editor.innerText()).split('\n')[0];
      if (line !== say.aboutLine) (found[`${color} ${locale} ${site} added`] ??= []).push(`the draft line reads ${JSON.stringify(line)}`);
      await capture('added');
      if (site === 'chatgpt') {
        if (await inShadow('function (root) { return root.bleibMoved ?? "no click"; }') !== false)
          (found[`${color} ${locale} ${site} added`] ??= []).push('Add moved under the pointer while the tip was open');
        // The Added card carries View Receipt and the pill's × itself, so no tip repeats it (design loop 4 P2-8). It
        // keeps its Undo until Send or the next edit, and always 8 s first (real-site findings 17 and 23): typing at once
        // leaves it for those 8 s, and it goes then. Its receipt is opened on the next add.
        await delay(600);
        const tipOnAdded = await inShadow('function (root) { return root.querySelector(".chat-tells .guidance-tip")?.dataset.tip ?? null; }');
        if (tipOnAdded) (found[`${color} ${locale} ${site} added`] ??= []).push(`the Added tell carries the ${tipOnAdded} tip`);
        await delay(8600 - (performance.now() - addedAt));
        if (!await inShadow('function (root) { return root.querySelector(".chat-tells > .bleib-card") ? true : null; }'))
          (found[`${color} ${locale} ${site} added`] ??= []).push('the Added tell left before Send or an edit');
        const edited = performance.now();
        await editor.press('End');
        await editor.pressSequentially('!');
        await waitShadow('.chat-tells > .bleib-card', true);
        if (performance.now() - edited > 1500) (found[`${color} ${locale} ${site} added`] ??= []).push('the Added tell stayed after the next edit');
      } else await receipt();

      if (site === 'chatgpt') {
        // Always add is offered after two confirmed one-time adds of a kind (decision 9), and taught there.
        for (let add = 0; add < 2; add++) {
          await chat.reload();
          await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
          if (add === 0) {
            await typeAsk(say.query, '.chat-ask.chat-add');
            await clickShadow('.chat-add .share-confirm');
            await waitShadow('.chat-tells > .bleib-card');
            await receipt();
          } else {
            await typeAsk(say.query, '.chat-ask.chat-add .share-always:not([hidden])');
            await capture('always-add');
            await expectTip('always-add', 'always-add');
            // Escape dismisses the whole ask.
            await chat.keyboard.press('Escape');
            await waitShadow('.chat-ask.chat-add', true);
          }
        }
        // Leaving out the last pill is Not Now: the ask goes and does not come back for this draft.
        await chat.reload();
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        await typeAsk(say.query, '.chat-ask.chat-add');
        for (let i = 0; i < 8 && await inShadow('function (root) { return root.querySelector(".chat-add .pill-remove") ? true : null; }'); i++) {
          await clickShadow('.chat-add .pill-remove');
          await delay(150);
        }
        await waitShadow('.chat-ask.chat-add', true);
        await editor.pressSequentially('!');
        await delay(900);
        if (await inShadow('function (root) { return root.querySelector(".chat-ask.chat-add") ? true : null; }'))
          (found[`${color} ${locale} ${site} ask`] ??= []).push('the ask came back after its last pill was left out');
        await chat.reload();
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      }

      // bleib saves what you say once you send it, never while you type, as Passwords offers after you submit
      // (loop 1 P1-7): typing alone saves nothing, Send or Return saves, and a fact typed then changed is dropped.
      const shown = selector => inShadow('function (root, selector) { return root.querySelector(selector)?.checkVisibility() ? true : null; }', [selector]);
      const inWallet = async text => (await command({ action: 'memory-index' })).items.some(item => item.title === text);
      const held = async (text, step) => {
        await delay(900);
        const early = [await shown('.chat-tells .chat-saved') && 'a Saved tell', await shown('.save-offer') && 'Save to bleib?',
          await inWallet(text) && 'a saved memory'].filter(Boolean);
        if (early.length) (found[`${color} ${locale} ${site} ${step}`] ??= []).push(`typing alone showed ${early.join(', ')}`);
      };
      if (site === 'chatgpt') {
        // Sending a new chat's first message moves it to its own address; the save still shows.
        await chat.evaluate(() => document.querySelector('#provider-send').addEventListener('click', () => setTimeout(() => {
          history.pushState(null, '', '/c/moments-' + Date.now());
          document.body.append(document.createElement('span'));
        }, 100), { once: true }));
      }
      await clear();
      await editor.pressSequentially(say.save);
      await held(say.save, 'saved');
      await chat.locator('#provider-send').click();
      await waitShadow('.chat-tells .chat-saved');
      await delay(600);
      if (!await shown('.chat-tells .chat-saved')) (found[`${color} ${locale} ${site} saved`] ??= []).push('the Saved tell left when the chat changed address');
      await capture('saved');
      if (site === 'chatgpt') await expectTip('saved', 'first-saved');
      await clickShadow('.chat-tells .chat-saved .pill-remove');
      await waitShadow('.chat-tells .chat-saved', true);
      // One tip at a time: the next moment's tip waits until the saved tell and its tip have gone.
      if (site === 'chatgpt') await waitShadow('.chat-tells > *', true);
      await clear();
      await editor.pressSequentially(say.save);
      await delay(400);
      await chat.keyboard.press('ControlOrMeta+a');
      await editor.pressSequentially(locale === 'de-DE' ? 'Danke' : 'Thanks');
      await chat.locator('#provider-send').click();
      await held(say.save, 'saved-edited');
      // Return sends too: the page sends on Enter, as every AI does.
      await editor.evaluate(node => node.addEventListener('keydown', event => {
        if (event.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault();
        node.parentElement.querySelector('#provider-send').click();
      }));
      await clear();
      const before = await chat.evaluate(composerState);
      await editor.pressSequentially(say.private);
      await held(say.private, 'save-ask');
      await chat.keyboard.press('Enter');
      await waitShadow('.save-offer');
      await delay(250);
      const after = await chat.evaluate(composerState);
      await capture('save-ask', before === after ? [] : [`the composer moved: ${before} → ${after}`]);
      if (site === 'chatgpt') {
        // The Saved tip was this chat session's one teaching tip, so Save to bleib? shows none (design loop 4 P2-8).
        await delay(600);
        const extra = await inShadow('function (root) { return [...root.querySelectorAll(".guidance-tip")].map(node => node.dataset.tip).join(",") || null; }');
        if (extra) (found[`${color} ${locale} ${site} save-ask`] ??= []).push(`a second tip showed in one chat session: ${extra}`);
      }
      await chat.keyboard.press('Escape');
      await waitShadow('.save-offer', true);
      if (site === 'chatgpt') {
        await chat.goto(sites[site]);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      }

      // Save as you go (promise audit P22): tone, answer length, units and what goes in the coffee save quietly once sent,
      // never as Private; a typographic apostrophe counts as typed; a medicine taken regularly asks Save to bleib? and is
      // saved Private under Health. English types the apostrophe as a keyless insert, as smart punctuation does; German
      // types every letter as its own key, as a German keyboard does.
      if (site === 'claude' && color === 'light') {
        // Food likes and answer-style rules are everyday too, in German as in English (loop-2 P1-5).
        const quiet = locale === 'de-DE'
          ? ['Ich bevorzuge einen lockeren Ton.', 'Ich bevorzuge knappe Antworten.', 'Ich nutze metrische Einheiten.', 'Ich bevorzuge Celsius.', 'Ich trinke Hafermilch im Kaffee.',
            'Ich mag dunkle Schokolade.', 'Bitte keine Emojis.']
          : ['I’m vegetarian.', 'I prefer a casual tone.', 'Use a warm, direct tone.', 'I prefer concise answers.', 'I use metric units.', 'I prefer Celsius.', 'I prefer oat milk in my coffee.',
            'I like dark chocolate.', 'Use bullet points.'];
        const medication = locale === 'de-DE' ? 'Ich nehme jeden Morgen Metformin.' : 'I take metformin every morning.';
        const typeIn = async text => {
          if (locale === 'de-DE') await typeKeys(text);
          else await editor.pressSequentially(text);
        };
        const stored = async text => {
          for (let i = 0; i < 60; i++) {
            const item = (await command({ action: 'memory-index' })).items.find(memory => memory.title === text);
            if (item) return item;
            await delay(100);
          }
        };
        for (const text of quiet) {
          const problems = found[`${color} ${locale} ${site} save-as-you-go`] ??= [];
          await clear();
          await typeIn(text);
          await chat.locator('#provider-send').click();
          const item = await stored(text);
          if (await shown('.save-offer')) { problems.push(`${text} asked first`); await chat.keyboard.press('Escape'); }
          else if (!await shown('.chat-tells .chat-saved')) problems.push(`${text} showed no Saved tell`);
          if (!item || item.privateEntry || item.kind !== 'preferences') problems.push(`${text} is stored as ${JSON.stringify(item && { kind: item.kind, private: item.privateEntry })}`);
          // The second diet memory would make the later trip asks ambiguous, so it is taken back with its ×.
          if (text === 'I’m vegetarian.' && item) {
            await clickShadow('.chat-tells .chat-saved .pill-remove');
            await waitShadow('.chat-tells .chat-saved', true);
            await delay(300);
            if ((await command({ action: 'memory-index' })).items.some(memory => memory.title === text)) problems.push(`${text} stayed after its ×`);
          }
          if (!problems.length) delete found[`${color} ${locale} ${site} save-as-you-go`];
        }
        // The same sentence again without its full stop is the memory already kept, not a second (Private) copy.
        {
          const problems = found[`${color} ${locale} ${site} save-again`] ??= [];
          const again = locale === 'de-DE' ? 'Ich mag dunkle Schokolade' : 'I like dark chocolate';
          await clear();
          await typeIn(again);
          await chat.locator('#provider-send').click();
          await delay(900);
          const copies = (await command({ action: 'memory-index' })).items.filter(item => item.title.replace(/[.!]$/u, '').toLowerCase() === again.toLowerCase());
          if (copies.length !== 1 || copies.some(item => item.privateEntry)) problems.push(`${again} is kept as ${JSON.stringify(copies.map(item => item.privateEntry))}`);
          // An answer-language rule added in bleib with Private off stays shared, and so does its copy.
          const rule = locale === 'de-DE' ? 'Antworte immer auf britischem Englisch.' : 'Always answer in British English.';
          const { id } = await command({ action: 'new-memory', body: rule, sensitive: false });
          if ((await command({ action: 'new-memory', body: rule.slice(0, -1).toLowerCase(), sensitive: false })).id !== id) problems.push(`${rule} was added twice`);
          const kept = (await command({ action: 'memory-index' })).items.find(item => item.id === id);
          if (!kept || kept.privateEntry) problems.push(`${rule} is ${kept ? 'Private' : 'missing'}`);
          await command({ action: 'delete', id, version: 1 });
          if (!problems.length) delete found[`${color} ${locale} ${site} save-again`];
        }
        const problems = found[`${color} ${locale} ${site} save-medication`] ??= [];
        await clear();
        await typeIn(medication);
        await chat.locator('#provider-send').click();
        try {
          await waitShadow('.save-offer');
          await clickShadow('.save-offer .save-footer .primary');
          const item = await stored(medication);
          if (!item || !item.privateEntry || item.kind !== 'health') problems.push(`the medicine is stored as ${JSON.stringify(item && { kind: item.kind, private: item.privateEntry })}`);
        } catch { problems.push(`${medication} got no Save to bleib?`); }
        if (!problems.length) delete found[`${color} ${locale} ${site} save-medication`];
        // Facts said on the way to a task (journey loop 4 P1-5): the everyday one saves by itself once sent, and a move
        // offers to update the home in the same card. Both are taken back, so the later asks see the same bleib.
        {
          const problems = found[`${color} ${locale} ${site} save-inside-task`] ??= [];
          const de = locale === 'de-DE';
          const fact = de ? 'Ich trinke abends gern Kräutertee.' : 'I like herbal tea in the evening.';
          await clear();
          await typeIn(fact + (de ? ' Schlag mir einen Snack für heute Abend vor.' : ' Suggest a snack for tonight.'));
          await chat.locator('#provider-send').click();
          const tea = await stored(fact);
          if (!tea || tea.privateEntry || tea.kind !== 'preferences') problems.push(`${fact} inside a task is stored as ${JSON.stringify(tea && { kind: tea.kind, private: tea.privateEntry })}`);
          if (tea) await command({ action: 'delete', id: tea.id, version: tea.version ?? 1 });
          const home = de ? 'Ich wohne in Berlin.' : 'I live in Berlin.';
          const moved = de ? 'Ich bin gerade nach Hamburg gezogen' : 'I just moved to Hamburg';
          await command({ action: 'new-memory', body: home, sensitive: false });
          await clear();
          await typeIn(moved + (de ? ', kannst du mir ein paar Cafés empfehlen?' : ', can you suggest some cafés?'));
          await chat.locator('#provider-send').click();
          try {
            await waitShadow('.save-offer');
            const text = await inShadow("function (root) { return root.querySelector('.save-offer')?.innerText ?? null; }");
            const title = de ? '„Ich wohne in Berlin.“ auf Hamburg aktualisieren' : 'Update “I live in Berlin.” → Hamburg';
            if (!text?.includes(title)) problems.push(`the move offers ${JSON.stringify(text)}`);
            await clickShadow('.save-offer .save-footer .primary');
            // A move is kept as the home it names (loop 5 journey P2-14).
            const item = await stored(de ? 'Ich wohne in Hamburg.' : 'I live in Hamburg.');
            const titles = (await command({ action: 'memory-index' })).items.map(memory => memory.title);
            if (!item || item.privateEntry) problems.push(`the new home is stored as ${JSON.stringify(item && { private: item.privateEntry })}`);
            if (titles.includes(home)) problems.push('the old home stayed after Update');
            if (item) await command({ action: 'delete', id: item.id, version: item.version ?? 1 });
          } catch (error) { problems.push(`${moved} got no update offer: ${error.message}`); }
          if (!problems.length) delete found[`${color} ${locale} ${site} save-inside-task`];
        }
        await clear();
      }

      // The site's health demo (promise audit P61b): with a private asthma note, a running plan, workouts, a 5k schedule
      // and a hike offer it as a private detail; the person's own tap on Add (founder, 30 Nov) puts it in, with no window.
      if (site === 'gemini' && color === 'light') {
        const drafts = locale === 'de-DE'
          ? ['Erstelle mir einen Laufplan für nächsten Monat', 'Hilf mir, mein Training für diese Woche zu planen', 'Was soll ich für eine Wanderung in den Alpen einpacken?']
          : ['Make me a running plan for next month', 'Help me plan workouts for this week', 'Plan a 5k training schedule for me', 'What should I pack for a hike in the Alps?'];
        const category = locale === 'de-DE' ? 'Gesundheit' : 'Health';
        for (const text of drafts) {
          const problems = found[`${color} ${locale} ${site} health-offer`] ??= [];
          await chat.goto(sites[site]);
          await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
          await editor.focus();
          await typeKeys(text);
          // The private ask is bleib's own frame: its words are there, never on the AI's page.
          const frame = await askFrame(chat).catch(() => undefined);
          if (!frame) { problems.push(`${text} offered nothing`); continue; }
          const ask = await frame.locator('.private-notice').innerText();
          if (!ask.includes(category) || !/asthma/iu.test(ask)) problems.push(`${text} did not offer the private health note: ${ask}`);
          else if (text === drafts[0]) {
            await pressShare(chat);
            await delay(1200);
            if (!/asthma/iu.test(await editor.innerText())) problems.push('the tap on Add did not put the private health note in the draft');
            // The receipt records the tap and names the task, as the site's demo does: "For your running plan".
            const task = locale === 'de-DE' ? 'Trainingsplanung' : 'Training plan';
            const [receipt] = (await command({ action: 'receipts', offset: 0 })).items;
            if (receipt?.browser_share_mode !== 'tap' || !receipt.purpose.includes(task)) problems.push(`the receipt does not record the tap for ${task}: ${JSON.stringify(receipt).slice(0, 300)}`);
          }
          if (!problems.length) delete found[`${color} ${locale} ${site} health-offer`];
        }
        await chat.goto(sites[site]);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      }

      const token = 'ghp_' + createHash('sha256').update(site + locale + color).digest('hex').slice(0, 36);
      await clear();
      await chat.keyboard.insertText(token);
      await waitShadow('.draft-warning.chat-ask');
      await capture('warning');
      if (site === 'chatgpt') await expectTip('warning', 'first-warning');
      await clickShadow('.draft-warning .more-menu');
      await waitShadow('.menu-items:popover-open');
      await capture('warning-menu');
      await chat.keyboard.press('Escape');
      await clickShadow('.draft-warning .chat-ask-button.primary');
      await waitShadow('.chat-tells .draft-warning');
      await capture('warning-replaced');
      if (site === 'chatgpt') {
        // A tell leaves on its own after about 8 s, as Apple's undo toasts do, when nothing holds it.
        await delay(8500);
        const left = await inShadow('function (root) { return root.querySelector(".chat-tells .draft-warning") ? "showing" : "gone"; }');
        if (left !== 'gone') (found[`${color} ${locale} ${site} warning-replaced`] ??= []).push('the tell did not leave after 8 s');
      }

      // The before-you-send check spots card numbers and AWS keys typed key by key and pasted, Replace leaves the
      // placeholder, and the raw value is stored nowhere: not in storage.session or .local, not in the wallet (P37).
      if (color === 'light') {
        await chat.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(sites[site]).origin });
        const placeholders = locale === 'de-DE' ? { card: ['Mögliche Kartennummer', '[Kartennummer entfernt]'], token: ['Möglicher API-Schlüssel', '[API-Schlüssel entfernt]'] }
          : { card: ['Possible card number', '[Card number removed]'], token: ['Possible API key', '[API key removed]'] };
        const secrets = [['card', '4111 1111 1111 1111'], ['token', 'AKIAIOSFODNN7EXAMPLE'], ['token', 'aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY']];
        for (const [kind, value] of secrets) for (const how of ['typed', 'pasted']) {
          const step = `secret-${kind}-${how}`;
          const problems = found[`${color} ${locale} ${site} ${step}`] ??= [];
          await clear();
          if (how === 'typed') await editor.pressSequentially(value);
          else {
            await chat.evaluate(text => navigator.clipboard.writeText(text), value);
            await chat.keyboard.press('ControlOrMeta+v');
          }
          try { await waitShadow('.draft-warning.chat-ask'); } catch { problems.push(`${how} ${value} was not flagged`); continue; }
          const heading = await inShadow('function (root) { return root.querySelector(".draft-warning.chat-ask")?.getAttribute("aria-label") ?? ""; }');
          if (heading !== placeholders[kind][0]) problems.push(`the warning reads ${JSON.stringify(heading)}, not ${placeholders[kind][0]}`);
          await clickShadow('.draft-warning .chat-ask-button.primary');
          await waitShadow('.chat-tells .draft-warning');
          const after = await editor.innerText();
          const secret = kind === 'card' ? value : value.split(' = ').at(-1);
          if (!after.includes(placeholders[kind][1]) || after.includes(secret)) problems.push(`Replace left ${JSON.stringify(after)}`);
          if (!problems.length) delete found[`${color} ${locale} ${site} ${step}`];
        }
        await clear();
        // Not a Secret keeps only a salted digest for the session, for every AI, so each AI uses its own number here.
        const kept = { chatgpt: '5555 5555 5555 4444', claude: '4000 0566 5566 5556', gemini: '6011 0009 9013 9424' }[site];
        await editor.pressSequentially(kept);
        await waitShadow('.draft-warning.chat-ask');
        await clickShadow('.draft-warning .more-menu');
        await waitShadow('.menu-items:popover-open');
        const first = await inShadow('function (root) { return root.querySelector(".menu-items:popover-open .menu-item")?.textContent.trim() ?? ""; }');
        if (!/^(?:Not a Secret|Nicht geheim)$/u.test(first)) (found[`${color} ${locale} ${site} secret-not-secret`] ??= []).push(`the menu leads with ${first}`);
        await clickShadow('.menu-items:popover-open .menu-item');
        await waitShadow('.draft-warning.chat-ask', true);
        await clear();
        const stored = await owner.evaluate(async () => {
          const bytes = value => {
            if (value instanceof ArrayBuffer) value = new Uint8Array(value);
            if (ArrayBuffer.isView(value)) return Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength), byte => String.fromCharCode(byte)).join('');
            if (value && typeof value === 'object') return Object.values(value).map(bytes).join('\n');
            return String(value);
          };
          const parts = [JSON.stringify(await chrome.storage.local.get()), JSON.stringify(await chrome.storage.session.get())];
          for (const { name } of await indexedDB.databases()) {
            const db = await new Promise((done, fail) => { const open = indexedDB.open(name); open.onsuccess = () => done(open.result); open.onerror = () => fail(open.error); });
            for (const store of db.objectStoreNames) {
              parts.push(...await new Promise(done => { const items = []; const cursor = db.transaction(store).objectStore(store).openCursor();
                cursor.onsuccess = () => { if (!cursor.result) return done(items); items.push(bytes(cursor.result.key) + bytes(cursor.result.value)); cursor.result.continue(); }; }));
            }
            db.close();
          }
          return parts.join('\n');
        });
        const leaked = ['4111 1111 1111 1111', '4111111111111111', kept, kept.replaceAll(' ', ''), 'AKIAIOSFODNN7EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY']
          .filter(value => stored.includes(value));
        if (leaked.length) (found[`${color} ${locale} ${site} secret-storage`] ??= []).push(`raw values stored: ${leaked.join(', ')}`);
      }

      // Text entered by composition or dictation is the person's own (loop-2 P1-2): an accent from a dead key, ⌥U or
      // press-and-hold, a CJK IME line and dictation each still ask, save once sent and get a key flagged, in every AI.
      if (color === 'light') {
        // A key pressed right after Add never loses it: the line goes in before what was typed on, and the receipt is
        // for text that reached the draft (loop-2 P2-1).
        const receipts = async () => (await command({ action: 'receipts' })).items;
        for (const wait of [0, 20, 50]) {
          const step = `add-typed-on-${wait}ms`;
          const problems = found[`${color} ${locale} ${site} ${step}`] ??= [];
          await chat.goto(sites[site]);
          await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
          await editor.focus();
          await editor.pressSequentially(say.query);
          await waitShadow('.chat-ask.chat-add:not([data-refreshing])');
          await delay(300);
          const before = await receipts();
          const box = await inShadow('function (root) { const box = root.querySelector(".chat-add .share-confirm")?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }');
          await chat.mouse.click(box[0], box[1]);
          if (wait) await delay(wait);
          await chat.keyboard.type(' ok');
          try { await waitShadow('.chat-tells > .bleib-card'); } catch { problems.push(`Add with a key ${wait} ms later showed no Added tell`); }
          await delay(500);
          const text = await editor.innerText();
          if (text.split('\n')[0] !== say.aboutLine || !text.trimEnd().endsWith(say.query + ' ok')) problems.push(`the draft reads ${JSON.stringify(text)}`);
          const added = (await receipts()).filter(item => !before.some(old => old.receipt_id === item.receipt_id));
          if (added.length !== 1 || added[0].insertion !== 'unsent') problems.push(`the Add wrote ${JSON.stringify(added.map(item => item.insertion))}`);
          if (!problems.length) delete found[`${color} ${locale} ${site} ${step}`];
        }
        await chat.goto(sites[site]);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        const caret = text => ({ text, selectionStart: text.length, selectionEnd: text.length });
        // A dead key or press-and-hold shows the mark (or the base letter) first and commits the accented letter.
        const compose = async text => {
          for (const key of text) {
            if (/^[\x20-\x7e]$/u.test(key)) { await chat.keyboard.press(key); continue; }
            await cdp.send('Input.imeSetComposition', caret(/[äöüÄÖÜ]/u.test(key) ? '¨' : key === 'ß' ? 's' : '´'));
            await cdp.send('Input.imeSetComposition', caret(key));
            await cdp.send('Input.insertText', { text: key });
          }
        };
        // An IME turns romaji into kana and kanji before it commits; a key typed through it commits letter by letter.
        const ime = async (steps, commit) => {
          for (const step of steps) await cdp.send('Input.imeSetComposition', caret(step));
          await cdp.send('Input.insertText', { text: commit });
        };
        // Dictation shows the phrase as it is heard, word by word, then commits it with no key at all.
        const dictate = async text => {
          const heard = text.split(' ');
          for (let count = 1; count <= heard.length; count++) await cdp.send('Input.imeSetComposition', caret(heard.slice(0, count).join(' ')));
          await cdp.send('Input.insertText', { text });
        };
        const de = locale === 'de-DE';
        const asks = [
          ['composed', () => compose(de ? 'Plane ein Wochenende in Lissabon im März' : 'Plan a weekend in Lisbon and Belém')],
          ['ime', async () => { await editor.pressSequentially(say.query + ' '); await ime(['r', 'ら', 'らい', 'らいしゅ', 'らいしゅう', '来週'], '来週'); }],
          ['dictated', () => dictate(say.query)],
        ];
        for (const [how, enter] of asks) {
          const problems = found[`${color} ${locale} ${site} ask-${how}`] ??= [];
          await clear();
          await enter();
          try {
            await waitShadow('.chat-ask.chat-add');
            const pills = await inShadow('function (root) { return [...root.querySelectorAll(".chat-ask.chat-add .pill")].map(node => node.textContent.trim()); }');
            if (JSON.stringify(pills) !== JSON.stringify(say.receiptPills)) problems.push(`the ${how} ask offers ${JSON.stringify(pills)}`);
          } catch { problems.push(`a ${how} draft got no ask: ${await editor.innerText()}`); }
          if (!problems.length) delete found[`${color} ${locale} ${site} ask-${how}`];
        }
        // A composed everyday fact saves once it is sent.
        {
          const problems = found[`${color} ${locale} ${site} save-composed`] ??= [];
          const fact = de ? 'Ich trinke morgens gern grünen Tee.' : 'I like café au lait in the morning.';
          await clear();
          await compose(fact);
          await chat.locator('#provider-send').click();
          try { await waitShadow('.chat-tells .chat-saved'); } catch { problems.push(`${fact} composed was not saved after Send`); }
          if (await inWallet(fact)) {
            await clickShadow('.chat-tells .chat-saved .pill-remove');
            await waitShadow('.chat-tells .chat-saved', true);
          } else problems.push(`${fact} is not in the wallet`);
          if (!problems.length) delete found[`${color} ${locale} ${site} save-composed`];
        }
        // A key typed through an IME or dictated is still flagged before Send.
        const composedKey = 'ghp_' + createHash('sha256').update('composed' + site + locale).digest('hex').slice(0, 36);
        const keys = [
          ['ime', async () => { await compose(de ? 'Schlüssel für die Straße: ' : 'Key for the café: '); for (const letter of composedKey) await ime([letter], letter); }],
          ['dictated', () => dictate(composedKey)],
        ];
        for (const [how, enter] of keys) {
          const problems = found[`${color} ${locale} ${site} warning-${how}`] ??= [];
          await clear();
          await enter();
          try { await waitShadow('.draft-warning.chat-ask'); } catch { problems.push(`a ${how} key was not flagged`); }
          if (!problems.length) delete found[`${color} ${locale} ${site} warning-${how}`];
        }
        await clear();
        await waitShadow('.draft-warning.chat-ask', true);
        await chat.goto(sites[site]);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      }

      // A repeated instruction offers a working rule: the first phrase in ChatGPT, the second in Claude. Claude's offer
      // teaches in a chat session of its own, since a session shows one teaching tip (design loop 4 P2-8).
      if (site === 'claude' && color !== 'light') {
        await chat.goto(sites[site]);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      }
      if (site !== 'gemini') {
        await clear();
        await editor.pressSequentially(say.rules[site === 'chatgpt' ? 0 : 1]);
        if (site === 'claude') {
          await waitShadow('.working-rule-ask');
          await capture('working-rule');
          await expectTip('working-rule', 'working-rule');
          await chat.keyboard.press('Escape');
        } else await delay(800);
      }

      if (site === 'gemini') {
        // From the third chat visit, the first focused empty composer of a later day teaches Use from bleib once: a
        // popover tip beside the key, in its own layer, that keeps the key and leaves when the key does (loop-1 P0-1).
        // Moving the clock back is a new generation of the record, so no open tab merges its later times back in.
        await owner.evaluate(async () => {
          const { bleibTipsV1: tips } = await chrome.storage.local.get('bleibTipsV1');
          for (const key of Object.keys(tips.lastShown)) tips.lastShown[key] -= 2 * 864e5;
          await chrome.storage.local.set({ bleibTipsV1: { ...tips, generation: (tips.generation ?? 0) + 1 } });
        });
        await chat.reload();
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        await editor.focus();
        await waitShadow('.tip-popover:popover-open [data-tip="use-from-bleib"]');
        await delay(600);
        // One shortcut, one name: the tip calls it what Keyboard Shortcuts and the browser call it (loop 2 P2-11).
        const useTitle = await inShadow('function (root) { return root.querySelector(\'.tip-popover:popover-open [data-tip="use-from-bleib"] h2\')?.textContent.trim() ?? ""; }');
        const useName = locale === 'de-DE' ? 'Aus bleib einfügen' : 'Add from bleib';
        await capture('use-tip', useTitle === useName ? [] : [`the Use from bleib tip is titled ${JSON.stringify(useTitle)}, not ${useName}`]);
        await editor.pressSequentially('P');
        await waitShadow('.tip-popover:popover-open', true);
      }

      // Locked: the ask offers Unlock in place. A fresh page, since bleib fills a draft once.
      await chat.reload();
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await command({ action: 'lock' });
      // With no bleib window open (an open one is reused instead, chrome-loop5.mjs checkUnlockReusesWindow), this test's
      // own controller page leaves the bleib window for another extension page until the chat is unlocked.
      await owner.goto(`chrome-extension://${id}/popup.html`);
      const shiftLocked = await typeAsk(say.query, 'aside.surface:not(.chat-tells) > .chat-card');
      await capture('locked', shiftLocked);
      // Unlock opens a small window with only the lock panel, centred on the chat and named for it, never a full tab.
      // Unlocking closes it, brings the chat back and the same draft gets its ask again (loop-1 P1-6).
      const opened = browser.context.waitForEvent('page');
      await clickShadow('aside.surface:not(.chat-tells) > .chat-card .primary');
      const sheet = await opened;
      await sheet.waitForLoadState();
      const key = `${color} ${locale} ${site} unlock-window`;
      const problems = found[key] ??= [];
      if (!sheet.url().endsWith('#unlock/' + site)) problems.push('the unlock window opened ' + sheet.url());
      const windows = await owner.evaluate(async () => (await chrome.windows.getAll({ populate: true })).map(item =>
        ({ type: item.type, focused: item.focused, left: item.left, top: item.top, width: item.width, height: item.height,
          tabs: item.tabs.map(tab => ({ url: tab.url ?? tab.pendingUrl ?? '', active: tab.active, width: tab.width, height: tab.height })) })));
      const small = windows.find(item => item.tabs.some(tab => tab.url.includes('#unlock/')));
      const main = windows.find(item => item !== small);
      if (!small || small.type !== 'popup' || small.tabs.length !== 1) problems.push('the unlock window is not its own small window: ' + JSON.stringify(windows));
      else {
        if (small.width > 420 || small.height > 360) problems.push(`the unlock window is ${small.width} × ${small.height}`);
        const offset = [small.left + small.width / 2 - (main.left + main.width / 2), small.top + small.height / 2 - (main.top + main.height / 2)];
        if (offset.some(value => Math.abs(value) > 1)) problems.push('the unlock window is not centred on the chat: ' + offset.join(', '));
        await sheet.setViewportSize({ width: small.tabs[0].width, height: small.tabs[0].height });
      }
      const name = { chatgpt: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' }[site];
      const title = locale === 'de-DE' ? `Entsperren, um zu ${name} hinzuzufügen` : `Unlock to add to ${name}`;
      await sheet.getByRole('heading', { name: title, exact: true }).waitFor();
      if (await sheet.title() !== title) problems.push(`the unlock window is titled ${await sheet.title()}`);
      await delay(350);
      await sheet.screenshot({ path: join(output, `chat-${locale}-${color}-${site}-unlock-window.png`) });
      captures++;
      const fits = await sheet.evaluate(() => document.scrollingElement.scrollHeight <= innerHeight + 0.5 && document.scrollingElement.scrollWidth <= innerWidth + 0.5);
      if (!fits) problems.push('the unlock window scrolls');
      // A headed popup spends up to 60 px of its height on the title bar. The card is centred in what is left (loop 2
      // P2-4), so its contents and its block padding must fit inside that.
      const needs = await sheet.evaluate(() => {
        const card = document.querySelector('.lock-card');
        const parts = [...card.children].map(node => node.getBoundingClientRect());
        const style = getComputedStyle(card);
        return Math.max(...parts.map(box => box.bottom)) - Math.min(...parts.map(box => box.top)) + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
      });
      if (small && needs > small.height - 60) problems.push(`the unlock panel needs ${Math.round(needs)} px, too tall for a ${small.height} px window`);
      const footer = await sheet.evaluate(() => [...document.querySelectorAll('.lock-card .setup-actions > *')].map(node => Math.round(node.getBoundingClientRect().top)));
      if (new Set(footer).size > 1) problems.push('the unlock footer wraps');
      problems.push(...await sheet.evaluate(geometryIssues));
      const closed = sheet.waitForEvent('close');
      await sheet.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
      await sheet.keyboard.press('Enter');
      await closed;
      await waitShadow('.chat-ask.chat-add');
      const back = await owner.evaluate(async href => (await chrome.tabs.query({ active: true })).some(tab => tab.url?.startsWith(href)), new URL(sites[site]).origin);
      if (!back) problems.push('the chat is not brought back after unlocking');
      await owner.goto(`chrome-extension://${id}/owner.html`);
      if (!problems.length) delete found[key];
      // Real-site finding 22 and the 0.9.11 P0: a new chat's greeting fills the band above the composer. The ask docks
      // whole in free room, with its pills beside Add, and covers neither the greeting, the line under it nor the top
      // bar: above the greeting when the composer sits at the bottom, below the composer when it sits mid-window.
      const dockOf = () => inShadow('function (root) { return root.querySelector("aside.surface:not(.chat-tells)")?.dataset.dock ?? "none"; }');
      // Re-test of 0.9.11 (N15 residue): with the page's own line just under the composer, as Claude's incognito chat
      // shows it, the ask keeps a full gap from it and docks above the greeting instead of touching it.
      for (const [shape, side] of [['1', 'above'], ['centred', 'below'], ['incognito', 'above']]) {
        await chat.goto(sites[site] + (sites[site].includes('?') ? '&' : '?') + 'greeting=' + shape);
        await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
        const greeted = await typeAsk(say.query, '.chat-ask.chat-add');
        const docked = await dockOf();
        await capture({ 1: 'ask-greeting', centred: 'ask-greeting-centred', incognito: 'ask-greeting-incognito' }[shape], docked === side ? greeted : [...greeted, `the ask over the greeting docked ${docked}, not ${side}`]);
        if (shape === 'centred' && docked === 'below') {
          // 0.9.11 P2: the ask's … menu opens away from the composer, here below the ask docked under it, never over the draft.
          await clickShadow('.chat-add .share-more .menu-trigger');
          await waitShadow('.menu-items:popover-open');
          const away = await inShadow(`function (root) {
            const trigger = root.querySelector('.chat-add .share-more .menu-trigger')?.getBoundingClientRect();
            const menu = root.querySelector('.share-more .menu-items:popover-open')?.getBoundingClientRect();
            return trigger && menu ? menu.top >= trigger.bottom - 1 : null; }`);
          await capture('ask-greeting-centred-menu', away ? [] : ['the ask’s … menu opened over the composer']);
          await chat.keyboard.press('Escape');
          // 0.9.11 P2: Add, then View Receipt: the receipt opens where the tell is, below the composer, never over the greeting.
          await waitShadow('.menu-items:popover-open', true);
          await clickShadow('.chat-add .share-confirm');
          await waitShadow('.chat-tells .receipt-popover > button');
          await clickShadow('.chat-tells .receipt-popover > button');
          await waitShadow('.chat-receipt-tell .save-exact');
          const below = await inShadow(`function (root) {
            const tells = root.querySelector('.chat-tells');
            const panel = root.querySelector('.chat-receipt-tell:popover-open')?.getBoundingClientRect();
            if (!tells || !panel || tells.dataset.dock !== 'below') return null;
            return panel.top >= parseFloat(getComputedStyle(tells).getPropertyValue('--dock-top')) - 1; }`);
          await capture('ask-greeting-centred-receipt', below !== true ? ['the receipt opened over the greeting, above the composer'] : []);
          await chat.keyboard.press('Escape');
        }
      }
      if (site === 'chatgpt') {
        // Real-site finding 17: a removal bleib can't make (here the person changed its line first) says so in the Added tell.
        await clickShadow('.chat-add .share-confirm');
        await waitShadow('.chat-tells > .bleib-card');
        await editor.press('ControlOrMeta+Home');
        await editor.pressSequentially('X');
        await clickShadow('.chat-tells .pill-remove');
        await waitShadow('.chat-tells .removal-failed');
        await capture('undo-failed');
      }
      await owner.locator('.owner-nav').waitFor();
      await chat.close();
    }
  } finally {
    await browser.close();
    await rm(path, { recursive: true, force: true });
  }
  return captures;
}

// The site's demo, exactly as the home page tells it (promise audit 2 P61b, N02, N03): tell bleib your seat, "Carry-on
// only." and "I have asthma." (Save), then a weekend in Lisbon offers Aisle seat and Carry-on only, and adds them; a
// hike or a training plan offers the private health note, which asks first and is never added by itself.
export async function siteDemo({ locale, found }) {
  const de = locale === 'de-DE';
  const say = words[locale];
  const path = await mkdtemp(join(tmpdir(), 'bleib-site-demo-'));
  const browser = await brandedChrome(locale, 'light', true, undefined, [], { viewport: null });
  const problems = found[`light ${locale} site-demo`] ??= [];
  try {
    await cp(resolve(dir, 'dist/chrome'), path, { recursive: true });
    const manifestPath = join(path, 'manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    await writeFile(manifestPath, JSON.stringify({ ...manifest, host_permissions: [...manifest.host_permissions, ...manifest.optional_host_permissions] }));
    await browser.context.route(/^https?:\/\//u, route => {
      const url = new URL(route.request().url());
      const site = providerByHost[url.host];
      if (!site) return route.abort();
      return route.fulfill({ contentType: 'text/html', body: fixture(new URL(fixturePaths[site].chat, url.origin)).replace('</main>', markers[site] + '</main>') });
    });
    const id = await browser.install(path);
    let owner;
    for (let i = 0; i < 300 && !owner; i++) {
      owner = browser.context.pages().find(page => page.url() === `chrome-extension://${id}/owner.html`);
      if (!owner) await delay(30);
    }
    await owner.getByRole('button', { name: say.more, exact: true }).click();
    await owner.getByRole('menuitem', { name: say.passphrase }).click();
    await chooseOwnPassphrase(owner);
    await owner.getByLabel('Passphrase', { exact: true }).first().fill(phrase);
    await owner.getByLabel(/^(?:Confirm|Bestätigen)$/u).fill(phrase);
    await owner.getByRole('button', { name: say.create, exact: true }).click();
    await skipFirstImport(owner);
    const command = value => owner.evaluate(command => chrome.runtime.sendMessage({ action: 'owner', command }), value);
    // Told to bleib, as Tell bleib sends it: everything saves at once, the health note Private.
    const told = de ? ['Ich bevorzuge einen Gangplatz.', 'Nur Handgepäck.'] : ['I prefer aisle seats.', 'Carry-on only.'];
    for (const note of told) {
      const reply = await command({ action: 'capture-memory', note });
      if (reply.value?.state !== 'saved') problems.push(`${note} told to bleib was not saved at once: ${JSON.stringify(reply.value)}`);
    }
    const health = de ? 'Ich habe Asthma.' : 'I have asthma.';
    // Telling bleib is saving (0.9.9, journey loop 4 P1-6): the health note too is saved at once, Private.
    const review = await command({ action: 'capture-memory', note: health });
    if (review.value?.state !== 'saved') problems.push(`${health} told to bleib was not saved at once: ${JSON.stringify(review.value)}`);
    const kept = (await command({ action: 'memory-index' })).value.items;
    if (!kept.find(item => item.title === health)?.privateEntry) problems.push(`${health} is not Private`);
    await giveChatAccess(owner);

    const chat = await browser.context.newPage();
    await chat.setViewportSize({ width: 1280, height: 800 });
    const cdp = await browser.context.newCDPSession(chat);
    const inShadow = async (declaration, args = []) => {
      const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
      const roots = [];
      const walk = node => { for (const shadow of node.shadowRoots ?? []) roots.push(shadow); for (const child of node.children ?? []) walk(child); };
      walk(root);
      for (const shadow of roots) {
        const { object } = await cdp.send('DOM.resolveNode', { nodeId: shadow.nodeId });
        const { result } = await cdp.send('Runtime.callFunctionOn', { functionDeclaration: declaration, objectId: object.objectId,
          arguments: [{ objectId: object.objectId }, ...args.map(value => ({ value }))], returnByValue: true, awaitPromise: true });
        if (result.value !== undefined && result.value !== null) return result.value;
      }
    };
    const offered = async () => {
      for (let i = 0; i < 100; i++) {
        const pills = await inShadow('function (root) { const ask = root.querySelector(".chat-ask.chat-add:not([data-refreshing])"); return ask ? [...ask.querySelectorAll(".pill")].map(node => node.textContent.trim()) : null; }');
        if (pills) return pills;
        await delay(50);
      }
    };
    const editor = chat.getByRole('textbox', { name: 'Message' });
    const ask = async text => {
      await chat.goto(sites.chatgpt);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.focus();
      await editor.pressSequentially(text);
      return offered();
    };
    const add = async () => {
      const box = await inShadow('function (root) { const box = root.querySelector(".chat-add .share-confirm")?.getBoundingClientRect(); return box && [box.left + box.width / 2, box.top + box.height / 2]; }');
      await chat.mouse.click(box[0], box[1]);
      await delay(1200);
    };
    const weekend = await ask(de ? 'Plane ein Wochenende in Lissabon für mich.' : 'Plan a weekend in Lisbon for me.');
    const expected = de ? ['Gangplatz', 'Nur Handgepäck'] : ['Aisle seat', 'Carry-on only'];
    if (JSON.stringify(weekend) !== JSON.stringify(expected)) problems.push(`the weekend offers ${JSON.stringify(weekend)}, not ${JSON.stringify(expected)}`);
    else {
      await add();
      const line = (await editor.innerText()).split('\n')[0];
      const about = de ? 'Über mich: Ich bevorzuge einen Gangplatz. Nur Handgepäck.' : 'About me: I prefer aisle seats. Carry-on only.';
      if (line !== about) problems.push(`the weekend added ${JSON.stringify(line)}`);
    }
    for (const text of de ? ['Hilf mir, eine Wanderung in den Alpen zu planen', 'Erstelle mir einen Laufplan für nächsten Monat']
      : ['Help me plan a hike in the Alps', 'Make me a running plan for next month']) {
      await chat.goto(sites.chatgpt);
      await chat.locator('html > div[popover]').waitFor({ state: 'attached' });
      await editor.focus();
      await editor.pressSequentially(text);
      // The health note asks first, in bleib's own black notice.
      const frame = await askFrame(chat).catch(() => undefined);
      const words = frame ? await frame.locator('.private-notice').innerText() : '';
      if (!/asthma/iu.test(words)) { problems.push(`${text} does not offer the health note asking first: ${JSON.stringify(words)}`); continue; }
      await pressShare(chat);
      await delay(1200);
      if (!/asthma/iu.test(await editor.innerText())) problems.push(`${text}: the tap on Add did not put the health note in the draft`);
      const [receipt] = (await command({ action: 'receipts', offset: 0 })).value?.items ?? [];
      if (receipt?.browser_share_mode !== 'tap') problems.push(`${text}: the receipt does not record the tap`);
    }
  } catch (error) {
    problems.push(String(error?.message ?? error));
  } finally {
    await browser.close();
    await rm(path, { recursive: true, force: true });
  }
  if (!problems.length) delete found[`light ${locale} site-demo`];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = resolve(process.env.BLEIB_ARTIFACTS ?? resolve(dir, 'test/artifacts/chat-moments'));
  if (!process.env.BLEIB_SKIP_BUILD) execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
  await mkdir(output, { recursive: true });
  const found = {};
  let captures = 0;
  const colors = (process.env.BLEIB_COLORS ?? 'light,dark').split(',');
  const locales = (process.env.BLEIB_LOCALES ?? 'en-US,de-DE').split(',');
  for (const color of colors) for (const locale of locales) captures += await chatMoments({ color, locale, output, found });
  if (colors.includes('light')) for (const locale of locales) await siteDemo({ locale, found });
  await writeFile(join(output, 'chat-moments.json'), JSON.stringify(found, null, 2) + '\n');
  console.log(JSON.stringify({ chatMoments: captures, issues: Object.values(found).flat().length }));
  assert.deepEqual(found, {}, 'In-page moments: placement, layout shift and geometry');
}
