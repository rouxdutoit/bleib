// The private ask is bleib's own frame on the AI's page (src/private-ask-view.ts). Tests reach it the way a person
// does: they find the frame and press its Share with the real pointer, at its place on the page.
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

export const privateFrameUrl = /\/private-ask\.html(?:\?window|#[a-f0-9]{32})?$/u;

// How long a new or re-shown ask waits before Share counts, read from the source so the tests follow it.
export const privateSettle = Number(/export const privateSettle = (\d+);/u
  .exec(readFileSync(new URL('../src/private-ask-view.ts', import.meta.url), 'utf8'))[1]);

async function waitFor(read, message, timeout = 15_000) {
  const expires = performance.now() + timeout;
  do {
    const value = await Promise.resolve().then(read).catch(() => undefined);
    if (value) return value;
    await delay(50);
  } while (performance.now() < expires);
  throw new Error(message);
}

// bleib's frame on this page, once it shows its notice.
export async function askFrame(page, timeout = 15_000) {
  return waitFor(async () => {
    for (const frame of page.frames()) {
      if (privateFrameUrl.test(frame.url()) && await frame.locator('.private-notice').count()) return frame;
    }
  }, 'bleib’s private ask did not show', timeout);
}

export const shareName = /^(?:Share|Teilen)$/u;

export async function centreOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on screen');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Share, pressed as a person does: once the notice has sat still for a moment, with the real mouse.
// Typing on refreshes an ask, so a frame that went away while it settled is looked for again.
export async function pressShare(page, { settle = 700 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const frame = await askFrame(page);
    try {
      const share = frame.getByRole('button', { name: shareName });
      await share.waitFor({ timeout: 5000 });
      if (settle) await delay(settle);
      if (frame.isDetached()) throw new Error('the frame went away');
      const point = await centreOf(share);
      await page.mouse.click(point.x, point.y);
      return frame;
    } catch (error) {
      if (attempt >= 3 || !frame.isDetached()) throw error;
    }
  }
}

// A pill's × in the frame ("Leave out …" while it asks, "Undo: …" once added).
export async function pressFrameButton(page, name, { settle = 300 } = {}) {
  const frame = await askFrame(page);
  const control = frame.getByRole('button', { name });
  await control.waitFor();
  if (settle) await delay(settle);
  const point = await centreOf(control);
  await page.mouse.click(point.x, point.y);
  return frame;
}

// Called in the sealed document, whose viewport is the reserved frame.
export function privateNoticeGeometry(notice) {
  const pill = notice.querySelector('.compact-pills > li > .private-pill');
  const label = pill.querySelector('.private-words');
  const lock = pill.querySelector('.symbol');
  const remove = pill.querySelector('.notice-x');
  const share = notice.querySelector('.private-share');
  const rect = node => node.getBoundingClientRect();
  const card = rect(notice);
  const capsule = rect(pill);
  const pillStyle = getComputedStyle(pill);
  const rtl = pillStyle.direction === 'rtl';
  const start = node => rtl ? -rect(node).right : rect(node).left;
  const end = node => rtl ? -rect(node).left : rect(node).right;
  const fits = (outer, inner) =>
    inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 && inner.bottom <= outer.bottom + 0.5;
  return {
    contained: card.left >= 0 && card.right <= innerWidth && card.top >= 0 && card.bottom <= innerHeight &&
      fits(card, capsule) && fits(card, rect(share)) && [lock, label, remove].every(node => fits(capsule, rect(node))),
    spare: start(remove) - end(label) - parseFloat(pillStyle.columnGap) - parseFloat(getComputedStyle(remove).marginInlineStart),
    leading: start(lock) - start(pill) - parseFloat(pillStyle.paddingInlineStart),
    truncated: label.scrollWidth > label.clientWidth,
    ellipsis: getComputedStyle(label).textOverflow === 'ellipsis',
  };
}

export const frameText = async page => (await askFrame(page)).locator('.private-notice').innerText();

// Everything a hostile page can read for itself, run in the page's own world.
export const probe = words => {
  const seen = [];
  const walk = root => {
    for (const node of root.querySelectorAll('*')) {
      for (const attribute of node.attributes) seen.push(attribute.value);
      if (node.shadowRoot) { seen.push(node.shadowRoot.innerHTML); walk(node.shadowRoot); }
    }
  };
  walk(document);
  getSelection().removeAllRanges();
  document.execCommand('selectAll');
  const selected = getSelection().toString();
  getSelection().removeAllRanges();
  const find = window.find(words, false, false, true);
  getSelection().removeAllRanges();
  let framed = 'blocked';
  try { framed = [...Array(frames.length).keys()].map(index => frames[index].document.body.innerText).join(); } catch { /* cross-origin */ }
  const text = [document.documentElement.outerHTML, document.body.innerText, document.title, selected, ...seen].join('\n');
  return { dom: text.includes(words), find, framed: framed !== 'blocked' && framed.includes(words), titled: [...document.querySelectorAll('[title]')].some(node => node.title.includes(words)) };
};

