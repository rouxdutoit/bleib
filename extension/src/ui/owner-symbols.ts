import { markGlyph, type SymbolName } from './icons';
import { ownerIcon } from './layout';

// Your bleib is the app itself, so wherever it is a destination it carries the bleib mark as a sidebar glyph.
export const markSymbols = {
  your: 'bleib',
} as const;

export const ownerSymbols = {
  review: 'checklist',
  approvals: 'inbox',
  ais: 'forum',
  receipts: 'receipt_long',
  settings: 'settings',
  language: 'language',
  appearance: 'contrast',
  suggestions: 'lightbulb',
  defaults: 'tune',
  backup: 'settings_backup_restore',
  providerMemory: 'history_toggle_off',
  unlockMethods: 'key',
  chatAccess: 'visibility_off',
  delete: 'delete',
  lock: 'lock',
  setupCheck: 'check_circle',
  // Setup Check while something is left to fix.
  setupCheckOpen: 'warning',
  keyboard: 'keyboard',
  whatsNew: 'info',
} as const satisfies Record<string, SymbolName>;

export function markIcon() {
  const icon = markGlyph();
  icon.classList.add('owner-icon');
  return icon;
}

export function ownerSymbol(role: keyof typeof ownerSymbols | keyof typeof markSymbols) {
  const icon = role === 'your' ? markIcon() : ownerIcon(ownerSymbols[role]);
  icon.dataset.ownerSymbol = role;
  return icon;
}
