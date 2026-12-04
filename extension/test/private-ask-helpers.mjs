// The private ask is bleib's own frame on the AI's page (src/private-ask-view.ts). Tests reach it the way a person
// does: they find the frame and press its Share with the real pointer, at its place on the page.
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

export const privateFrameUrl = /\/private-ask\.html(?:\?window)?$/u;

// How long a new or re-shown ask waits before Share counts, read from the source so the tests follow it.
export const privateSettle = Number(/export const privateSettle = (\d+);/u
  .exec(readFileSync(new URL('../src/private-ask-view.ts', import.meta.url), 'utf8'))[1]);

// Run in the page's own world before the private ask can appear: notes, on the page's clock, when bleib's frame came into
// the page. The frame's document can only run, and so only start its settle wait, after that, so the time since then is
// the longest a press can have come after the ask settled. A MutationObserver runs in the same task as the insertion,
// in every open shadow root (bleib's root is open in the fixture build), with no timer a background page could slow.
export const watchFrameArrival = () => {
  const find = root => root.querySelector('.private-ask-frame') ??
    [...root.querySelectorAll('*')].map(node => node.shadowRoot && find(node.shadowRoot)).find(Boolean);
  window.bleibFrameArrived = undefined;
  const observer = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) watch(node);
    if (window.bleibFrameArrived === undefined && find(document)) { window.bleibFrameArrived = performance.now(); observer.disconnect(); }
  });
  const watch = root => {
    for (const node of [root, ...root.querySelectorAll('*')]) {
      if (node.shadowRoot) { observer.observe(node.shadowRoot, { childList: true, subtree: true }); watch(node.shadowRoot); }
    }
  };
  observer.observe(document, { childList: true, subtree: true });
  watch(document.documentElement);
};

// How late the page's note of the frame's arrival can be: the observer runs at the end of the task that inserted it.
export const arrivalSlack = 25;

// Run in the page before typing: where Share will be, from bleib's unseen stand-in that lays the frame out (it holds no
// words), on the page and in the frame's own coordinates. It answers once both have held their place for two frames.
export const shareStandIn = () => new Promise(resolve => {
  const find = root => root.querySelector('.private-ask > .private-notice .private-share') ??
    [...root.querySelectorAll('*')].map(node => node.shadowRoot && find(node.shadowRoot)).find(Boolean);
  let last = '';
  const look = () => {
    const share = find(document);
    const box = share?.getBoundingClientRect();
    const frame = share?.closest('.private-ask')?.querySelector('.private-ask-frame')?.getBoundingClientRect();
    const page = box?.width && frame?.width ? [box.x + box.width / 2, box.y + box.height / 2] : undefined;
    const place = page && { page, frame: [page[0] - frame.x, page[1] - frame.y] };
    if (place && JSON.stringify(place) === last) { resolve(place); return; }
    last = place ? JSON.stringify(place) : '';
    requestAnimationFrame(look);
  };
  look();
});

// Run in every frame of the page as it loads (page.addInitScript); it does something only in bleib's frame. It notes, on
// the frame's clock, when the notice first showed, and where the first pointer press went: for the test's own checks
// and, when a press missed Share, for the message.
export const recordFramePress = () => {
  if (!/\/private-ask\.html$/u.test(location.pathname)) return;
  const seen = window.bleibPress = {};
  const box = node => { const rect = node?.getBoundingClientRect(); return rect && [rect.x, rect.y, rect.width, rect.height].map(Math.round); };
  const observer = new MutationObserver(() => {
    const notice = document.querySelector('.private-notice');
    if (!notice) return;
    seen.notice = performance.now();
    seen.gliding = notice.classList.contains('arrive');
    observer.disconnect();
  });
  observer.observe(document, { childList: true, subtree: true });
  addEventListener('pointerdown', event => {
    if (seen.pressed !== undefined) return;
    seen.pressed = performance.now();
    seen.onShare = Boolean(event.target.closest?.('.private-share'));
    seen.trusted = event.isTrusted;
    seen.point = [Math.round(event.clientX), Math.round(event.clientY), String(event.target.className || event.target.nodeName)];
    seen.share = box(document.querySelector('.private-notice .private-share'));
  });
};

// Run in bleib's frame: true once its notice shows and Share is what a press at `point` (frame coordinates) would reach.
// The notice may still be gliding in from above; it moves toward its place, so Share stays under the point from then on.
export const shareUnder = point => window.bleibPress?.notice !== undefined &&
  Boolean(document.elementFromPoint(...point)?.closest('.private-share'));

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
    const frame = page.frames().find(item => /\/private-ask\.html$/u.test(item.url()));
    return frame && await frame.locator('.private-notice').count() ? frame : undefined;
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

