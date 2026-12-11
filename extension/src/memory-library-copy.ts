import type { ActivityReceipt, Entry } from '../../wallet/src/domain';
import type { MemoryCategory, SharingChoice } from '../../wallet/src/memory-assistance';

export const words = (language: 'en' | 'de', en: string, de: string) => language === 'de' ? de : en;
export type MemoryIndex = Entry & { privateEntry: boolean; lastUsed?: string; automaticFor?: string[] };
// A sharing choice as its pop-up button says it (macOS title case), on the memory and in Sharing Defaults. An
// everyday detail that isn't always added is suggested and goes in on the person's Add tap; only a Private one asks
// each time, in a chat in the private ask (one tap on Share), elsewhere in the approval window.
export const sharingLabel = (language: 'en' | 'de', choice: SharingChoice, privateEntry = false) =>
  choice === 'always' ? words(language, 'Always Add', 'Immer hinzufügen')
    : privateEntry ? words(language, 'Ask Each Time', 'Jedes Mal fragen') : words(language, 'Suggest', 'Vorschlagen');
type SharingRow = { id: string; name: string; allowed: boolean; choice: SharingChoice; override?: SharingChoice };
export type MemoryDetail = Entry & {
  body: string; created: string; origin?: string; source?: string;
  privateEntry: boolean; fixedPrivacy: boolean;
  workingConflict?: boolean;
  choices: SharingRow[];
  history: { time: string; agent: string; id: string; insertion?: ActivityReceipt['insertion'] }[];
};

export function receiptStateLabel(language: 'en' | 'de', insertion: ActivityReceipt['insertion'], automatic = false) {
  if (insertion === 'unconfirmed') return words(language, 'Insertion not confirmed', 'Einfügen nicht bestätigt');
  if (insertion === 'removed') return words(language, 'Removed before sending', 'Vor dem Senden entfernt');
  if (insertion === 'unsent') return words(language, 'Added to a draft · not sent', 'Zu einem Entwurf hinzugefügt · nicht gesendet');
  if (insertion === 'sent') return automatic ? words(language, 'Added automatically · sent', 'Automatisch hinzugefügt · gesendet')
    : words(language, 'Sent with your message', 'Mit deiner Nachricht gesendet');
}

export function storedCategory(category: MemoryCategory) {
  if (category === 'food' || category === 'travel') return { kind: 'preferences' as const, category };
  return { kind: category, category: undefined };
}

// One date style everywhere in the owner window, as in Finder and Photos.
export function formatDate(value: string | number, language: 'en' | 'de') {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(language, { dateStyle: 'medium' }).format(date) : '';
}

export function formatDateTime(value: string | number, language: 'en' | 'de') {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(date) : '';
}
