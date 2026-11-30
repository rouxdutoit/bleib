import type { BrowserCommand } from './browser-memory.js';
import type { WalletCore } from './wallet-core.js';

export type BrowserAction = Exclude<BrowserCommand, {action: 'begin-connect' | 'connection' | 'wallet'}>;

export function runBrowserCore(wallet: WalletCore, command: BrowserAction) {
  switch (command.action) {
    case 'propose': return wallet.proposeBrowser(command);
    case 'undo-save': return wallet.undoCapture(command);
    case 'quiet': return wallet.quietBrowser(command);
    case 'picks': return wallet.picksBrowser(command);
    case 'pick': return wallet.pickBrowser(command);
    case 'undo-add': return wallet.undoBrowserAdd(command);
    case 'always-offer': return wallet.alwaysOfferBrowser(command);
    case 'ask-words': return wallet.askWordsBrowser(command);
    case 'preview': return wallet.previewBrowser(command);
    case 'release': return wallet.releaseBrowser(command);
    case 'status': return wallet.browserStatus(command.credential);
    case 'review-status': return wallet.reviewStatus(command.credential);
  }
}
