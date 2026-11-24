const en = {
  undo: 'Undo', autoSaved: 'Saved', autoAdded: 'Shared when added from bleib', reviewNeeded: 'Review sharing',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Your wallet has shared nothing this week.'
    : `${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'thing' : 'things'}. ${privacy === 'ordinary' ? 'Nothing sensitive.' : 'Review your receipts for details.'}`,
  weekly: (count: number) => `bleib learned ${count} things. Review them in your wallet.`,
  bring: 'Bring My Memory', import_started: 'Opened your AI memory pages to import visible memories.',
  undone: 'Undone.', removeDraft: 'Remove from Draft', draftRemoved: 'Removed from your draft; the earlier sharing remains recorded.',

  review: 'Review in Wallet', use: 'Use from bleib', import: 'Import into bleib',

  emptyMemory: 'There are no memories to import.', queued: (number: number) =>
    number === 0 ? 'These memories are already in your wallet review history.'
      : number === 1 ? 'Added 1 memory for review.' : `Added ${number} memories for review.`,
  paused: 'bleib paused here: the page changed.', report: 'Report a Page Change',
  setup: 'Settings', wallet: 'Open Wallet', pairTitle: 'Pair your browser',
  pairCopy: 'Connect your wallet once to save ordinary facts quietly and share relevant context.',
  connect: 'Connect Wallet', ready: 'Wallet connected.',
  consentTitle: 'Allow bleib to read your drafts?',
  consentRead: 'bleib reads your drafts on chatgpt.com, claude.ai, and gemini.google.com to save preferences and find relevant notes. When you import memories, it also reads the visible entries on those sites’ memory pages.',
  consentLocal: 'bleib processes the text it reads on this device. bleib reads nothing on these pages until you choose Allow.',
  consentFill: 'When you allow it, bleib can add short facts about you to your draft before you send it.',
  consentAllow: 'Allow bleib to read drafts and memories',
  consentWithdraw: 'Stop reading my chats',
  consent_required: 'Open bleib Settings to allow access to drafts and memories.',
  paired: 'Your browser is paired.', locked: 'Unlock your wallet and try again.',
  host_missing: 'Install the local browser connection and try again.',
  offline: 'Start the bleib wallet and try again.', unpaired: 'Pair this browser with your wallet.',
  denied: 'Your wallet hasn’t allowed this.',
  invalid: 'Check the information and try again.', unavailable: 'bleib couldn’t finish this step.',
  stale: 'Preview again because the previous preview changed or expired.', no_match: 'There’s no matching note available for sharing.',
  changed: 'Return to an empty chat draft and open bleib again.',
  released_but_changed: 'The draft changed after your receipt was written, so bleib stopped.',
  optionsDesc: 'bleib works on ChatGPT, Claude, and Gemini. Your notes and receipts stay in your wallet on this device.',
  siteSettings: 'Quiet saving and filling', access: 'Manage Access in Wallet',
  fillTitle: (name: string) => `Use bleib in ${name}`, topic: 'What are you asking your AI?',
  preview: 'Preview', request: 'Review in Wallet', check: 'Check Again', approval: 'Choose who can see this in your wallet.',
  fillCopy: (name: string) => `This adds the text below to your ${name} draft. It is shared when added; removing it cannot recall that sharing. You decide when to send it.`,
  insert: 'Insert', cancel: 'Cancel',
  pageLabel: 'bleib controls', previewLabel: 'Exact draft text',
};
const de: typeof en = {
  undo: 'Rückgängig', autoSaved: 'Gespeichert', autoAdded: 'Beim Einfügen aus bleib geteilt', reviewNeeded: 'Freigabe prüfen',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Dein Wallet hat diese Woche noch nichts geteilt.'
    : `${agents} ${agents === 1 ? 'KI hat' : 'KIs haben'} ${facts} ${facts === 1 ? 'Angabe' : 'Angaben'} gesehen. ${privacy === 'ordinary' ? 'Keine sensiblen Daten.' : 'Die Einzelheiten findest du in deinen Belegen.'}`,
  weekly: (count: number) => `bleib hat ${count} Dinge gelernt. Prüfe sie in deinem Wallet.`,
  bring: 'Meine Erinnerungen mitnehmen', import_started: 'Deine KI-Erinnerungsseiten sind zum Importieren geöffnet.',
  undone: 'Rückgängig gemacht.', removeDraft: 'Aus Entwurf entfernen', draftRemoved: 'Aus deinem Entwurf entfernt; die frühere Freigabe bleibt im Beleg.',

  review: 'Im Wallet prüfen', use: 'Aus bleib einfügen', import: 'In bleib importieren',

  emptyMemory: 'Es gibt keine Erinnerungen zum Importieren.', queued: (number: number) =>
    number === 0 ? 'Diese Erinnerungen wurden dir schon zur Prüfung vorgelegt.'
      : number === 1 ? 'Eine Erinnerung wartet auf deine Prüfung.' : `${number} Erinnerungen warten auf deine Prüfung.`,
  paused: 'bleib pausiert hier, weil sich die Seite geändert hat.', report: 'Seitenänderung melden',
  setup: 'Einstellungen', wallet: 'Wallet öffnen', pairTitle: 'Browser verbinden',
  pairCopy: 'Verbinde dein Wallet einmal, damit bleib alltägliche Fakten leise speichern und passenden Kontext ergänzen kann.',
  connect: 'Wallet verbinden', ready: 'Dein Wallet ist verbunden.',
  consentTitle: 'Darf bleib deine Entwürfe lesen?',
  consentRead: 'bleib liest deine Entwürfe auf chatgpt.com, claude.ai und gemini.google.com, um Vorlieben zu speichern und passende Notizen zu finden. Wenn du Erinnerungen importierst, liest bleib auch die sichtbaren Einträge auf den Erinnerungsseiten dieser Dienste.',
  consentLocal: 'bleib verarbeitet den gelesenen Text auf diesem Gerät. Erst wenn du zustimmst, liest bleib etwas auf diesen Seiten.',
  consentFill: 'Wenn du es erlaubst, kann bleib kurze Angaben über dich in deinen Entwurf einfügen, bevor du ihn abschickst.',
  consentAllow: 'Lesen von Entwürfen und Erinnerungen erlauben',
  consentWithdraw: 'Meine Chats nicht mehr lesen',
  consent_required: 'Erlaube den Zugriff auf Entwürfe und Erinnerungen in den bleib-Einstellungen.',
  paired: 'Dein Browser ist verbunden.', locked: 'Entsperre dein Wallet und versuch es noch einmal.',
  host_missing: 'Installiere die lokale Browserverbindung und versuch es noch einmal.',
  offline: 'Starte das bleib-Wallet und versuch es noch einmal.', unpaired: 'Verbinde diesen Browser mit deinem Wallet.',
  denied: 'Dein Wallet hat das nicht erlaubt.',
  invalid: 'Prüfe deine Angaben und versuch es noch einmal.', unavailable: 'bleib konnte diesen Schritt nicht abschließen.',
  stale: 'Öffne die Vorschau erneut, weil sie sich geändert hat oder abgelaufen ist.', no_match: 'Du hast keine passende Notiz zum Teilen freigegeben.',
  changed: 'Öffne bleib erneut in einem leeren Chatentwurf.',
  released_but_changed: 'Nach dem Speichern des Belegs hat sich der Entwurf geändert und bleib hat den Vorgang beendet.',
  optionsDesc: 'bleib funktioniert mit ChatGPT, Claude und Gemini. Deine Notizen und Belege bleiben in deinem Wallet auf diesem Gerät.',
  siteSettings: 'Automatisch speichern und ergänzen', access: 'Zugriff im Wallet verwalten',
  fillTitle: (name: string) => `bleib in ${name} verwenden`, topic: 'Was möchtest du deine KI fragen?',
  preview: 'Vorschau', request: 'Im Wallet prüfen', check: 'Erneut prüfen', approval: 'Lege in deinem Wallet fest, wer das sehen darf.',
  fillCopy: (name: string) => `bleib fügt den Text unten in deinen Entwurf in ${name} ein. Beim Einfügen wird er geteilt; das Entfernen kann diese Freigabe nicht zurücknehmen. Du entscheidest, wann du ihn abschickst.`,
  insert: 'Einfügen', cancel: 'Abbrechen',
  pageLabel: 'bleib-Bedienelemente', previewLabel: 'Genauer Entwurfstext',
};
export const german = /^de\b/i.test(navigator.language);
export const copy = german ? de : en;
export const language = german ? 'de' : 'en';

export function statusText(state: string) {
  const value = Object.hasOwn(copy, state) && copy[state as keyof typeof copy];
  return typeof value === 'string' ? value : copy.unavailable;
}
