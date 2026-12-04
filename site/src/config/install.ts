// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Switches for the install experience. Everything is off until the store listings (and the npm package) exist, so the
 * site looks exactly as it does without them.
 *
 * To switch the install button on: fill in the store URLs and the extension ID, then set `launched: true`.
 * To show "Connect your desktop AI apps" on the Developers page: publish @bleib/wallet to npm, then set `walletCli: true`.
 */
export const INSTALL = {
  /** Chrome Web Store listing. Chrome, Brave, Arc, Opera and Edge (which can install Chrome extensions) use it. */
  chromeStoreUrl: '',
  /** Optional Microsoft Edge Add-ons listing; Edge falls back to the Chrome Web Store when this is empty. */
  edgeStoreUrl: '',
  /** Firefox Add-ons (AMO) listing; Firefox shows its own install prompt from there. */
  firefoxStoreUrl: '',
  /** The extension's Chrome Web Store ID. The page asks it {type: 'bleib-installed'} and waits 300 ms for {installed: true}. */
  extensionId: '',
  /** Its Edge Add-ons ID, which differs from the Chrome one. Firefox needs no ID: it marks the page instead. */
  edgeExtensionId: '',
  /** "Connect your desktop AI apps" on the Developers page, once `npx @bleib/wallet connect …` is on npm. */
  walletCli: false,
  /** Replace the example CTAs with browser installation and the mobile share action. */
  launched: false,
  /** Offer the ChatGPT and Claude connectors once their listings are available. */
  connectors: false,
  /** Where those two links go (the bleib connector in each AI's own directory). */
  chatgptConnectorUrl: '',
  claudeConnectorUrl: '',
  /** Download links for the released companion builds. */
  linuxCompanionUrl: '',
  macosCompanionUrl: '',
  /** The installable web app, once LAUNCH.phone is on. */
  phoneAppUrl: '',
  /** Show a desktop app only after it passes release acceptance. */
  desktopApps: [
    { name: 'Claude Code', accepted: false },
    { name: 'Codex CLI', accepted: false },
    { name: 'Gemini CLI', accepted: false },
    { name: 'Claude Desktop', accepted: false },
    { name: 'Cursor', accepted: false },
    { name: 'Antigravity CLI', accepted: false },
    { name: 'OpenClaw', accepted: false },
    { name: 'Hermes', accepted: false },
  ],
} as const;
