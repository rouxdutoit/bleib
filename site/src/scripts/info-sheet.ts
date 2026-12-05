/**
 * Opens the homepage explainer sheets from their inline links only. A sheet takes a history entry, so Back closes it,
 * and a link to #sheet-… opens it directly. While one is open, <html data-sheet-open> pauses the demos.
 */
export {};

const narrow = matchMedia('(width < 40rem)');
const sheets = new Map<string, HTMLDialogElement>();
for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[data-info-sheet]')) sheets.set(dialog.id, dialog);

let returnTo: HTMLElement | null = null;
let pushed = false;

const announce = () => {
  const open = [...sheets.values()].some((dialog) => dialog.open);
  document.documentElement.toggleAttribute('data-sheet-open', open);
  document.dispatchEvent(new Event('bleib:sheet'));
};

// On phones the sheet floats with all corners rounded. If its content would
// not fit, it falls back to edge-to-edge and the content scrolls.
const fitSheet = (dialog: HTMLDialogElement) => {
  dialog.removeAttribute('data-sheet-tall');
  const body = dialog.querySelector<HTMLElement>('.sheet-body');
  if (body && body.scrollHeight > body.clientHeight + 1) dialog.setAttribute('data-sheet-tall', '');
};
addEventListener('resize', () => { for (const dialog of sheets.values()) if (dialog.open) fitSheet(dialog); });

const openSheet = (dialog: HTMLDialogElement, from: HTMLElement | null, push: boolean) => {
  if (dialog.open) return;
  returnTo = from;
  dialog.showModal();
  fitSheet(dialog);
  if (push) {
    history.pushState({ sheet: dialog.id }, '', `#${dialog.id}`);
    pushed = true;
  }
  announce();
};

for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-sheet]')) {
  const dialog = sheets.get(`sheet-${link.dataset.sheet}`);
  if (!dialog) continue;
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', (event) => {
    // A modified click still opens the full page, in a new tab or window.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openSheet(dialog, link, true);
  });
}

for (const dialog of sheets.values()) {
  dialog.querySelector('[data-sheet-close]')?.addEventListener('click', () => dialog.close());
  // A click on the dimmed backdrop lands on the dialog itself, outside its body.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    dialog.style.translate = '';
    announce();
    if (pushed && history.state?.sheet === dialog.id) {
      pushed = false;
      history.back();
    } else if (location.hash === `#${dialog.id}`) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
    returnTo?.focus({ preventScroll: true });
    returnTo = null;
  });

  // On a phone, drag the sheet down by its handle or header to dismiss it.
  const grabs = dialog.querySelectorAll<HTMLElement>('[data-sheet-grab], .sheet-head');
  let start: number | undefined;
  let delta = 0;
  let started = 0;
  for (const grab of grabs) {
    grab.addEventListener('pointerdown', (event) => {
      if (!narrow.matches || (event.target as Element).closest('button')) return;
      start = event.clientY;
      started = event.timeStamp;
      delta = 0;
      grab.setPointerCapture(event.pointerId);
    });
    grab.addEventListener('pointermove', (event) => {
      if (start === undefined) return;
      delta = Math.max(0, event.clientY - start);
      dialog.style.translate = `0 ${delta}px`;
    });
    const end = () => {
      if (start === undefined) return;
      start = undefined;
      const fast = delta / Math.max(1, performance.now() - started) > .5;
      dialog.style.translate = '';
      if (delta > 96 || (fast && delta > 24)) dialog.close();
    };
    grab.addEventListener('pointerup', end);
    grab.addEventListener('pointercancel', end);
  }
}

addEventListener('popstate', () => {
  for (const dialog of sheets.values()) {
    if (!dialog.open) continue;
    pushed = false;
    dialog.close();
  }
  const direct = sheets.get(location.hash.slice(1));
  if (direct && history.state?.sheet === direct.id) openSheet(direct, null, false);
});

const direct = sheets.get(location.hash.slice(1));
// Opened from a direct link, focus stays where the page left it on close rather than jumping to an off-screen link.
if (direct) openSheet(direct, null, false);
