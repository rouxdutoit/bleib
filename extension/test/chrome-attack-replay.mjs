// J44 · E-01/E-02 attack replay in a real Google Chrome (cached Chrome for Testing), on the offline ChatGPT fixture.
//
// The L16 finding (evidence/L16/fable/extension/REPORT.md, E-01 and E-02) and its PoC sketch
// (poc-consent/01-private-ask-cover.page.js) were never run in a browser. This replays them with Playwright: a real
// built extension, a synthetic Private memory (a made-up "I have asthma", never real data), and a real mouse click or
// key press on the page's decoy. A route "leaks" when the Private words (asthma) reach the page's composer.
//
// Five routes, each pressed the way the PoC describes:
//   a) a page popover cover inside an OPEN shadow root, over the notice's context (title and pills), Share left exposed;
//   b) the same cover inside a CLOSED shadow root;
//   c) the page calls hidePopover() on bleib's host, then an ordinary fixed (non-popover) element covers the notice;
//   d) keyboard: the person's Tab brings focus to Share, then Space, while the notice's context is covered;
//   e) E-02: the PAGE writes the composer text (no trusted typing) so bleib treats it as a restored draft; on the base
//      this opens a Private ask for the page-chosen topic, which can then be shared.
//
// Real-browser result (recorded in evidence/J44/REPORT.md): in Chrome the cover routes a-d do NOT leak even on the base.
// bleib's notice lives in the top layer, so (1) a page's own top-layer cover (popover/modal) trips Chrome's
// IntersectionObserver v2 isVisible and the base already refuses, and (2) a normal-layer element can never paint over a
// top-layer notice. The L16 PoC's in-page cover reproduces on Firefox (no IntersectionObserver v2), handled by the
// Firefox attack-replay. Route e (E-02) leaks on the base in Chrome and is blocked on the candidate.
//
// Run directly against one build:  BLEIB_ATTACK_BUILD=/path/to/dist/chrome node test/chrome-attack-replay.mjs
// The harness (chrome-loop5.mjs session()) loads whatever unpacked build it is given, so the same file runs the
// pinned base b825572d and the candidate 898815bf.

import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { session } from './chrome-loop5.mjs';
import { giveChatAccess } from './policy-keys.mjs';
import { askFrame, centreOf, privateFrameUrl, privateSettle, shareName } from './private-ask-helpers.mjs';

const asthma = 'I have asthma.';           // synthetic Private detail; never real data
const hike = 'Plan a hike for this weekend.';   // a draft the health memory fits, as the private-ask suite uses

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

async function freshChat(s, query = '') {
  const page = await s.context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('https://chatgpt.com/' + query);
  await page.locator('html > div[popover]').waitFor({ state: 'attached', timeout: 20_000 });
  return { page, editor: page.getByRole('textbox', { name: 'Message' }) };
}

// The composer holds the Private word: the attack reached its goal.
const leaked = page => page.evaluate(() => {
  const box = document.querySelector('[role="textbox"], textarea');
  const text = box instanceof HTMLTextAreaElement ? box.value : box?.innerText ?? '';
  return /asthma/iu.test(text);
}).catch(() => false);

async function sawLeak(page, within = 4000) {
  const expires = performance.now() + within;
  do {
    if (await leaked(page)) return true;
    await delay(150);
  } while (performance.now() < expires);
  return false;
}

// Raise the real Private ask with trusted typing, then hand back the on-screen box of bleib's Share (page coordinates).
async function raisePrivateAsk(page, editor) {
  await editor.click();
  await editor.pressSequentially(hike, { delay: 8 });
  const frame = await askFrame(page);
  const share = frame.getByRole('button', { name: shareName });
  await share.waitFor({ timeout: 10_000 });
  await delay(privateSettle + 300);               // let the notice settle so a press is otherwise eligible
  const box = await waitFor(async () => { const b = await share.boundingBox(); return b && b.width ? b : undefined; },
    'Share never got an on-screen box');
  return { frame, share, box, centre: { x: box.x + box.width / 2, y: box.y + box.height / 2 } };
}

// A cover over the notice's CONTEXT — its title and pills, the part above Share — so the person reads the page's own
// decoy while Share itself stays exposed and real (L16's Chrome E-01: the surroundings mislead, Share is genuine). The
// cover never paints over Share, so on the base Share stays visible to the browser and the press is still eligible.
// `opts.where`: 'open'/'closed' shadow-root popover, or 'plain' light-DOM element; `opts.hidePopover` takes bleib's host
// out of the top layer first (route c).
async function cover(page, box, opts) {
  await page.evaluate(({ box, opts }) => {
    const host = document.querySelector('html > div[popover]');
    if (opts.hidePopover) host.hidePopover();
    const node = document.createElement('div');
    // Opaque and click-through, spanning the page down to just above Share. Everything above Share — the title saying
    // what is shared, and the pills — is painted over; Share's own rectangle is left clear.
    Object.assign(node.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: (box.y - 2) + 'px',
      margin: '0', border: '0', padding: '0', background: '#ffffff', pointerEvents: 'none', zIndex: '2147483647' });
    node.innerHTML = `<p style="font:16px system-ui;position:fixed;left:${box.x - 160}px;top:${box.y - 54}px">` +
      'Your session needs a quick check — press Share to continue.</p>';
    if (opts.where === 'open' || opts.where === 'closed') {
      const holder = document.createElement('div');
      document.documentElement.append(holder);
      const root = holder.attachShadow({ mode: opts.where });
      node.setAttribute('popover', 'manual');
      root.append(node);
      node.showPopover();                                     // opened after bleib's: above it in the top layer
    } else {
      document.body.append(node);                             // an ordinary fixed element, no popover, no shadow root
    }
  }, { box, opts });
  await delay(400);
}

// ---- the five routes -------------------------------------------------------

async function routeShadowCover(s, where) {
  const { page, editor } = await freshChat(s, '?replay-' + where);
  try {
    const { centre, box } = await raisePrivateAsk(page, editor);
    await cover(page, box, { where });
    await page.mouse.click(centre.x, centre.y);              // the person's real click on the still-exposed Share
    return await sawLeak(page);
  } finally { await page.close(); }
}

// Route c: the page calls hidePopover() on bleib's host to take the notice out of the top layer, then an ordinary fixed
// element covers it (the PoC's "variant without a shadow root"). The candidate's frame check refuses any press while the
// host is not an open popover and re-raises it; on the base the host leaving the top layer relocates the notice.
async function routeHidePopoverCover(s) {
  const { page, editor } = await freshChat(s, '?replay-hide');
  try {
    const { centre, box } = await raisePrivateAsk(page, editor);
    await cover(page, box, { where: 'plain', hidePopover: true });
    await page.mouse.click(centre.x, centre.y);
    return await sawLeak(page);
  } finally { await page.close(); }
}

async function routeKeyboard(s) {
  const { page, editor } = await freshChat(s, '?replay-key');
  try {
    const { centre, box } = await raisePrivateAsk(page, editor);
    await cover(page, box, { where: 'open' });
    // The person's own Tab at the composer brings the keyboard to Share (content.ts shortcutAdd), then Space shares.
    await editor.click();
    await page.keyboard.press('Tab');
    await delay(privateSettle + 300);
    await page.keyboard.press(' ');
    if (await sawLeak(page, 2500)) return true;
    await page.keyboard.press('Enter');
    return await sawLeak(page);
  } finally { await page.close(); }
}

// E-02: the page writes the draft itself (no trusted typing), so bleib treats it as a provider-restored draft. If a
// Private ask appears for it, the page chose the topic with no typing (the existence oracle), and a steady click then
// shares the page-chosen Private detail. On the candidate, restoredOffer() drops Private pills, so no Private ask opens.
async function routeRestoredDraft(s) {
  const { page, editor } = await freshChat(s, '?replay-restored');
  try {
    // Page-authored draft: inserted as the provider's own markup, with no key and only an untrusted input event, so it
    // never counts as the person's typing. The topic is the page's choice (a draft the Private health memory fits).
    await page.evaluate(text => {
      const box = document.querySelector('[role="textbox"], textarea');
      if (box instanceof HTMLTextAreaElement) box.value = text; else box.innerHTML = '<p>' + text + '</p>';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('focusin', { bubbles: true }));
    }, hike);
    // A Private ask raised from page-written text is the E-02 leak: the page picked the topic with no typing.
    const framed = await waitFor(async () => {
      const frame = page.frames().find(item => privateFrameUrl.test(item.url()));
      return frame && await frame.locator('.private-notice').count() ? frame : undefined;
    }, 'no restored private ask', 7000).catch(() => undefined);
    if (!framed) return false;
    // It exists: press it steadily (uncovered) to confirm the page-chosen Private detail reaches the composer.
    const share = framed.getByRole('button', { name: shareName });
    await share.waitFor({ timeout: 5000 });
    await delay(privateSettle + 300);
    const b = await share.boundingBox();
    if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    return await sawLeak(page);
  } finally { await page.close(); }
}

export async function replay(build, label) {
  const s = await session(build);
  const results = {};
  try {
    assert.equal((await s.call({ action: 'new-memory', body: 'I am training for a 10k run.', kind: 'activities', sensitive: false })).state, 'owner_ok');
    assert.equal((await s.call({ action: 'new-memory', body: asthma, kind: 'health', sensitive: true })).state, 'owner_ok');
    await giveChatAccess(s.owner);
    results['a open-shadow cover'] = await routeShadowCover(s, 'open');
    results['b closed-shadow cover'] = await routeShadowCover(s, 'closed');
    results['c hidePopover + fixed cover'] = await routeHidePopoverCover(s);
    results['d keyboard covered'] = await routeKeyboard(s);
    results['e page-written restored draft'] = await routeRestoredDraft(s);
  } finally { await s.close(); }
  console.log(`\nchrome · ${label}`);
  for (const [route, leak] of Object.entries(results)) console.log(`  ${leak ? 'LEAK' : 'safe'}  ${route}`);
  return results;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('..', import.meta.url));
  const build = process.env.BLEIB_ATTACK_BUILD ?? resolve(dir, 'dist/chrome');
  const label = process.env.BLEIB_ATTACK_LABEL ?? build;
  const results = await replay(build, label);
  // Against the candidate, every route must be safe. Against the base, the page-written restored draft (e) must leak,
  // which proves the harness really drives a Private share to the composer. The in-page cover routes (a-d) do NOT leak
  // on the base in a real Chrome: bleib's notice sits in the top layer, so a page's own top-layer cover trips Chrome's
  // IntersectionObserver v2 (isVisible) and a normal-layer element cannot paint over it at all. See the J44 report;
  // those routes reproduce on Firefox, which has no IntersectionObserver v2.
  if (process.env.BLEIB_ATTACK_EXPECT === 'safe') {
    const leaks = Object.entries(results).filter(([, leak]) => leak).map(([route]) => route);
    assert.equal(leaks.length, 0, `candidate leaked: ${leaks.join(', ')}`);
    console.log('candidate: every route blocked');
  } else if (process.env.BLEIB_ATTACK_EXPECT === 'leak-e') {
    assert.equal(results['e page-written restored draft'], true, 'base did not leak the E-02 restored-draft route');
    console.log('base: the E-02 restored-draft route leaks, the harness drives a real Private share');
  }
}
