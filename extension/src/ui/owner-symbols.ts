import type { SymbolName } from './icons';
import { ownerIcon } from './layout';

export const ownerSymbols = {
  your: 'collections_bookmark',
  review: 'checklist',
  approvals: 'inbox',
  ais: 'forum',
  receipts: 'receipt_long',
  settings: 'settings',
  language: 'language',
  suggestions: 'lightbulb',
  defaults: 'tune',
  backup: 'settings_backup_restore',
  export: 'ios_share',
  providerMemory: 'history_toggle_off',
  unlockMethods: 'key',
  chatAccess: 'visibility_off',
  delete: 'delete',
  lock: 'lock',
} as const satisfies Record<string, SymbolName>;

export function ownerSymbol(role: keyof typeof ownerSymbols) {
  const icon = ownerIcon(ownerSymbols[role]);
  icon.dataset.ownerSymbol = role;
  return icon;
}
