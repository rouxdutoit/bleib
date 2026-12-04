// SPDX-License-Identifier: AGPL-3.0-or-later
/** Shows the browser-specific install action when the store listings are available. */
import { INSTALL } from '../config/install';
import { browser, installed } from './install';

/** The extension's own page can't be linked from a website, so "Open bleib" asks the extension to open it. */
function openBleib(): void {
  const runtime = (window as Window & { chrome?: { runtime?: { sendMessage?: Function } } }).chrome?.runtime;
  for (const id of [INSTALL.extensionId, INSTALL.edgeExtensionId].filter(Boolean)) {
    try { runtime?.sendMessage?.(id, { type: 'bleib-open' }, () => void (window as any).chrome?.runtime?.lastError); } catch { /* not installed here */ }
  }
  window.dispatchEvent(new CustomEvent('bleib-open'));
}

/** The share sheet with bleib.dev, or the link copied where there is no share sheet. */
async function share(root: HTMLElement): Promise<void> {
  const url = root.dataset.shareUrl ?? location.origin;
  const status = root.querySelector<HTMLElement>('[data-share-status]');
  if (navigator.share) {
    try { await navigator.share({ title: 'bleib', text: root.dataset.shareText, url }); } catch { /* dismissed */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); } catch { return; }
  if (status) status.textContent = root.dataset.copied ?? '';
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-share]')) {
    const target = b.querySelector<HTMLElement>('.lbl') ?? b;
    const label = target.textContent;
    target.textContent = root.dataset.copied ?? '';
    setTimeout(() => { target.textContent = label; }, 2000);
  }
}

export async function initLaunch(): Promise<void> {
  if (!INSTALL.launched) return;
  const store = browser();
  const hasStore = Boolean(store?.url);

  const roots = [...document.querySelectorAll<HTMLElement>('[data-launch]')];
  for (const root of roots) {
    root.querySelector<HTMLElement>('[data-l="desktop"]')!.hidden = !hasStore;
    root.querySelector<HTMLElement>('[data-l="mobile"]')!.hidden = hasStore;
    root.querySelectorAll<HTMLButtonElement>('[data-share]').forEach((b) => b.addEventListener('click', () => void share(root)));
  }

  const openButton = document.querySelector<HTMLButtonElement>('[data-open-installed]');
  const installation = store?.url || openButton ? installed() : Promise.resolve(false);
  if (openButton && await installation) {
    openButton.hidden = false;
    openButton.addEventListener('click', openBleib);
  }

  const primaries = document.querySelectorAll<HTMLAnchorElement>('[data-l-primary]');
  if (!store?.url) {
    primaries.forEach((a) => { a.hidden = true; });
    return;
  }
  // The browser's own colour logo beside its name (browser-logos; see CREDITS.md).
  const logo = ({ Chrome: '/browsers/chrome.svg', Edge: '/browsers/edge.svg', Firefox: '/browsers/firefox.svg' } as Record<string, string>)[store.browser];
  /** Writes the label; with a logo, it sits just before the browser's name: "Add to [logo] Chrome". */
  const label = (a: HTMLAnchorElement, template: string) => {
    const [before, after = ''] = template.split('{browser}');
    a.textContent = '';
    if (!template.includes('{browser}')) { a.textContent = template; return; }
    const mark = logo ? Object.assign(document.createElement('img'), { className: 'blogo', src: logo, alt: '', width: 16, height: 16 }) : null;
    // One inline run inside the button, so its flex gap doesn't push the logo away from the name.
    const run = document.createElement('span');
    run.append(before, ...(mark ? [mark] : []), store.browser, after);
    a.append(run);
  };
  for (const a of primaries) {
    a.href = store.url;
    a.rel = 'noopener';
    label(a, a.dataset.add ?? 'Add to {browser}');
  }
  if (!(await installation)) return;
  for (const a of primaries) {
    a.removeAttribute('href');
    a.setAttribute('role', 'button');
    a.tabIndex = 0;
    label(a, a.dataset.open ?? 'Open bleib');
    a.addEventListener('click', openBleib);
    a.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBleib(); } });
  }
}
