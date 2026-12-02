// SPDX-License-Identifier: AGPL-3.0-or-later
import { INSTALL } from '../config/install';

type Store = { browser: string; url: string };

/** The visitor's browser on a computer, from User-Agent Client Hints where the browser offers them, otherwise from the
 *  user agent, with its store URL ('' until that listing exists). Null on phones and in browsers bleib doesn't run in. */
export function browser(): Store | null {
  const nav = navigator as Navigator & { userAgentData?: { brands: { brand: string }[]; mobile: boolean } };
  const ua = navigator.userAgent;
  const mobile = nav.userAgentData?.mobile ?? /Android|iPhone|iPad|Mobile/i.test(ua);
  if (mobile) return null;
  const brands = nav.userAgentData?.brands.map((b) => b.brand) ?? [];
  const chrome = INSTALL.chromeStoreUrl;
  if (/Firefox\//.test(ua) && !/Seamonkey/i.test(ua)) return { browser: 'Firefox', url: INSTALL.firefoxStoreUrl };
  if (brands.includes('Microsoft Edge') || /Edg\//.test(ua)) return { browser: 'Edge', url: INSTALL.edgeStoreUrl || chrome };
  const chromium = brands.some((b) => /Chrom|Opera|Brave/.test(b)) || (/Chrome\//.test(ua) && !/Edg\//.test(ua));
  if (chromium) return { browser: 'Chrome', url: chrome };
  return null;
}

/** Asks one extension ID {type: 'bleib-installed'}; true when it answers {installed: true} within 300 ms. */
function ask(id: string): Promise<boolean> {
  const runtime = (window as Window & { chrome?: { runtime?: { sendMessage?: Function } } }).chrome?.runtime;
  if (!id || !runtime?.sendMessage) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 300);
    try {
      runtime.sendMessage!(id, { type: 'bleib-installed' }, (answer?: { installed?: boolean }) => {
        clearTimeout(timer);
        void (window as Window & { chrome?: { runtime?: { lastError?: unknown } } }).chrome?.runtime?.lastError;
        resolve(answer?.installed === true);
      });
    } catch {
      clearTimeout(timer);
      resolve(false);
    }
  });
}

/** True when bleib is installed. Chrome and Edge answer a message (each store gives the extension its own ID); Firefox
 *  can't, so after its optional bleib.dev permission it marks the page with data-bleib-installed="true". The page
 *  could set that itself, so it only ever changes the button's label. */
export async function installed(): Promise<boolean> {
  if (document.documentElement.dataset.bleibInstalled === 'true') return true;
  const answers = await Promise.all([INSTALL.extensionId, INSTALL.edgeExtensionId].filter(Boolean).map(ask));
  return answers.some(Boolean);
}
