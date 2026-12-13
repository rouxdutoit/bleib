// SPDX-License-Identifier: AGPL-3.0-or-later
/** Public listings and switches for the browser-specific install experience. */
export const INSTALL = {
  /** Chrome Web Store listing. Chrome, Brave, Arc, Opera and Edge (which can install Chrome extensions) use it. */
  chromeStoreUrl: 'https://chromewebstore.google.com/detail/bleib/bmcoilibioidobnekjogmdjbjknjcnne',
  /** Optional Microsoft Edge Add-ons listing; Edge falls back to the Chrome Web Store when this is empty. */
  edgeStoreUrl: 'https://microsoftedge.microsoft.com/addons/detail/bleib/ihpigbhnmellmbekobmdmenkdkikehbm',
  /** Firefox Add-ons (AMO) listing; Firefox shows its own install prompt from there. */
  firefoxStoreUrl: 'https://addons.mozilla.org/firefox/addon/bleib/',
  /** The extension's Chrome Web Store ID. The page asks it {type: 'bleib-installed'} and waits 300 ms for {installed: true}. */
  extensionId: 'bmcoilibioidobnekjogmdjbjknjcnne',
  /** Its Edge Add-ons ID, which differs from the Chrome one. Firefox needs no ID: it marks the page instead. */
  edgeExtensionId: 'ihpigbhnmellmbekobmdmenkdkikehbm',
  walletCli: {
    url: 'https://www.npmjs.com/package/@bleib/wallet',
    version: '0.10.1',
  },
  /** Enable browser-specific buttons and mobile sharing after the other stores go live. */
  launched: true,
  /** Offer the ChatGPT and Claude connectors once their listings are available. */
  connectors: false,
  /** Where those two links go (the bleib connector in each AI's own directory). */
  chatgptConnectorUrl: '',
  claudeConnectorUrl: '',
} as const;
