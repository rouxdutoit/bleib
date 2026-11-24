import type { Category } from './messages';

const en = {
  close: 'Close', saveTitle: 'Save this to bleib?', save: 'Save', notNow: 'Not Now', never: 'Never on This Site',
  saved: 'Added to your review queue.', review: 'Review in Wallet', use: 'Use from bleib', import: 'Import into bleib',
  importTitle: 'Import these memories?', importBody: 'Review each memory in your wallet before saving it.',
  emptyMemory: 'There are no memories to import.', queued: (number: number) =>
    number === 0 ? 'These memories are already in your wallet review history.'
      : number === 1 ? 'Added 1 memory for review.' : `Added ${number} memories for review.`,
  paused: 'bleib paused here: the page changed.', report: 'Report a Page Change',
  setup: 'Settings', wallet: 'Open Wallet', pair: 'Pair', pairTitle: 'Pair your browser',
  pairCopy: 'Create a code in your unlocked wallet, then enter it here.',
  connect: 'Get Pairing Code', code: 'Pairing code', ready: 'Wallet connected.',
  paired: 'Your browser is paired.', locked: 'Unlock your wallet and try again.',
  host_missing: 'Install the local browser connection and try again.',
  offline: 'Start the bleib wallet and try again.', unpaired: 'Pair this browser with your wallet.',
  invalid_code: 'Enter a new pairing code from your wallet.', denied: 'Your wallet hasn’t allowed this.',
  invalid: 'Check the information and try again.', unavailable: 'bleib couldn’t finish this step.',
  stale: 'Preview again because the previous preview changed or expired.', no_match: 'There’s no matching note available for sharing.',
  changed: 'Return to an empty chat draft and open bleib again.',
  released_but_changed: 'The draft changed after your receipt was written, so bleib stopped.',
  optionsDesc: 'bleib works on ChatGPT, Claude, and Gemini. Your notes and receipts stay in your wallet on this device.',
  siteSettings: 'Save suggestions', access: 'Manage Access in Wallet',
  fillTitle: (name: string) => `Use bleib in ${name}`, kind: 'Kind of information', topic: 'Match a topic (optional)',
  preview: 'Preview', request: 'Review in Wallet', check: 'Check Again', approval: 'Choose who can see this in your wallet.',
  fillCopy: (name: string) => `This adds the text below to your ${name} draft. The site can read it when it’s inserted. You decide when to send it.`,
  insert: 'Insert', inserted: 'Added to your draft.', cancel: 'Cancel',
  pageLabel: 'bleib controls', previewLabel: 'Exact draft text',
};
const de: typeof en = {
  close: 'Schließen', saveTitle: 'In bleib speichern?', save: 'Speichern', notNow: 'Nicht jetzt', never: 'Nie auf dieser Website',
  saved: 'Die Notiz wartet jetzt auf deine Prüfung.', review: 'Im Wallet prüfen', use: 'Aus bleib einfügen', import: 'In bleib importieren',
  importTitle: 'Diese Erinnerungen importieren?', importBody: 'Prüfe jede Erinnerung in deinem Wallet, bevor du sie speicherst.',
  emptyMemory: 'Es gibt keine Erinnerungen zum Importieren.', queued: (number: number) =>
    number === 0 ? 'Diese Erinnerungen wurden dir schon zur Prüfung vorgelegt.'
      : number === 1 ? 'Eine Erinnerung wartet auf deine Prüfung.' : `${number} Erinnerungen warten auf deine Prüfung.`,
  paused: 'bleib pausiert hier, weil sich die Seite geändert hat.', report: 'Seitenänderung melden',
  setup: 'Einstellungen', wallet: 'Wallet öffnen', pair: 'Verbinden', pairTitle: 'Browser verbinden',
  pairCopy: 'Erstelle in deinem entsperrten Wallet einen Code und gib ihn hier ein.',
  connect: 'Code erstellen', code: 'Verbindungscode', ready: 'Dein Wallet ist verbunden.',
  paired: 'Dein Browser ist verbunden.', locked: 'Entsperre dein Wallet und versuch es noch einmal.',
  host_missing: 'Installiere die lokale Browserverbindung und versuch es noch einmal.',
  offline: 'Starte das bleib-Wallet und versuch es noch einmal.', unpaired: 'Verbinde diesen Browser mit deinem Wallet.',
  invalid_code: 'Gib einen neuen Verbindungscode aus deinem Wallet ein.', denied: 'Dein Wallet hat das nicht erlaubt.',
  invalid: 'Prüfe deine Angaben und versuch es noch einmal.', unavailable: 'bleib konnte diesen Schritt nicht abschließen.',
  stale: 'Öffne die Vorschau erneut, weil sie sich geändert hat oder abgelaufen ist.', no_match: 'Du hast keine passende Notiz zum Teilen freigegeben.',
  changed: 'Öffne bleib erneut in einem leeren Chatentwurf.',
  released_but_changed: 'Nach dem Speichern des Belegs hat sich der Entwurf geändert und bleib hat den Vorgang beendet.',
  optionsDesc: 'bleib funktioniert mit ChatGPT, Claude und Gemini. Deine Notizen und Belege bleiben in deinem Wallet auf diesem Gerät.',
  siteSettings: 'Speichervorschläge', access: 'Zugriff im Wallet verwalten',
  fillTitle: (name: string) => `bleib in ${name} verwenden`, kind: 'Art der Information', topic: 'Thema eingeben (optional)',
  preview: 'Vorschau', request: 'Im Wallet prüfen', check: 'Erneut prüfen', approval: 'Lege in deinem Wallet fest, wer das sehen darf.',
  fillCopy: (name: string) => `bleib fügt den Text unten in deinen Entwurf in ${name} ein. Die Website kann ihn dann lesen. Du entscheidest, wann du ihn abschickst.`,
  insert: 'Einfügen', inserted: 'Der Text steht in deinem Entwurf.', cancel: 'Abbrechen',
  pageLabel: 'bleib-Bedienelemente', previewLabel: 'Genauer Entwurfstext',
};
export const german = /^de\b/i.test(navigator.language);
export const copy = german ? de : en;
export const language = german ? 'de' : 'en';

const categoryNames: Record<Category, [string, string]> = {
  preferences: ['Preferences', 'Vorlieben'], activities: ['Activities', 'Aktivitäten'],
  schedule: ['Schedule', 'Termine'], location: ['Location', 'Orte'], education: ['Education', 'Bildung'],
  work: ['Work', 'Arbeit'], identity: ['Identity', 'Identität'], contact: ['Contact', 'Kontakt'],
  relationships: ['Relationships', 'Beziehungen'], health: ['Health', 'Gesundheit'], finances: ['Finances', 'Finanzen'],
};
export const categoryLabel = (category: Category) => categoryNames[category][german ? 1 : 0];

export function statusText(state: string) {
  const value = Object.hasOwn(copy, state) && copy[state as keyof typeof copy];
  return typeof value === 'string' ? value : copy.unavailable;
}
