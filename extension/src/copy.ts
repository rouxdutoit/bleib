const en = {
  undo: 'Undo', autoSaved: 'Saved', savedTo: 'Saved to bleib', alreadySaved: 'Already in your bleib', saveTitle: 'Save to bleib?', save: 'Save', notNow: 'Not now',
  add: 'Add', added: 'Added', allowed: 'Allowed', automatic: 'Automatic', aboutMe: 'About me',
  shareTitle: (name: string) => `Share only what ${name} needs`,
  privateForTask: (health: boolean, work: boolean): string => health && work ? 'Health and work stay private.'
    : health ? 'Health stays private.' : work ? 'Work stays private.' : 'Other details stay in your bleib.',
  removeSuggestion: (label: string) => `Remove ${label}`,
  asksFirst: (label: string) => `${label} · Ask first`,
  staysPrivate: (labels: string) => `These stay private too: ${labels}.`,
  privatePreview: 'Review sensitive details in your bleib before adding them.',
  sharingRules: 'bleib asks every time before sharing sensitive details, including contact details, identity and sign-in details. “Always” permissions expire after 90 days without use.',
  autoAdded: 'Shared when added from your bleib', reviewNeeded: 'Review sharing',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Your bleib has shared nothing this week.'
    : `${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'thing' : 'things'}. ${privacy === 'ordinary' ? 'Nothing sensitive.' : 'Review your receipts for details.'}`,
  weekly: (count: number) => `${count} memories are ready to review in your bleib.`,
  bring: 'Import my memories', import_started: 'Opened your AI memory pages to import visible memories.',
  undone: 'Undone.', removeDraft: 'Remove About me from draft', draftRemoved: 'Removed from your draft. The AI may already have seen it.',

  review: 'Review in your bleib', use: 'Use from bleib', import: 'Import into bleib',

  emptyMemory: 'There are no memories to import.', queued: (number: number) =>
    number === 0 ? 'These memories are already in your bleib.'
      : number === 1 ? 'Added 1 memory for review.' : `Added ${number} memories for review.`,
  paused: 'bleib paused here: the page changed.', report: 'Report a Page Change',
  setup: 'Settings', wallet: 'Open your bleib', connectPending: (code: string) => `In the bleib desktop app, open AIs and tools and approve this browser only if the code matches ${code}.`,
  connectExpired: 'This request expired. Start the browser connection again.', pairTitle: 'Connect your browser',
  pairCopy: 'Connect your browser to save preferences and share details when you choose.',
  connect: 'Connect to bleib', ready: 'Connected to your bleib.',
  consentTitle: 'Allow bleib to read your drafts?',
  consentRead: 'bleib reads your drafts on chatgpt.com, claude.ai, and gemini.google.com to save preferences and find useful details to share. When you import memories, it also reads the memories those sites show.',
  consentLocal: 'bleib processes the text it reads on this device. bleib reads nothing on these pages until you choose Allow.',
  consentFill: 'When you allow it, bleib can add short facts about you to your draft before you send it.',
  consentAllow: 'Allow bleib to read drafts and memories',
  consentWithdraw: 'Stop reading my chats',
  consent_required: 'Open bleib Settings to allow access to drafts and memories.',
  paired: 'Your browser is connected.', locked: 'Unlock your bleib and try again.',
  host_missing: 'Install the local browser connection and try again.',
  offline: 'Start bleib and try again.', unpaired: 'Connect this browser to your bleib.',
  denied: 'Check the sharing permissions in your bleib.',
  invalid: 'Check the information and try again.', unavailable: 'bleib couldn’t finish this step.',
  stale: 'Preview again because the previous preview changed or expired.', no_match: 'There are no matching details to share.',
  changed: 'Return to an empty chat draft and open bleib again.',
  released_but_changed: 'The draft changed after your receipt was written, so bleib stopped.',
  optionsDesc: 'bleib works on ChatGPT, Claude, and Gemini. Your memories and receipts stay in your bleib on this device.',
  siteSettings: 'Save and add details automatically', access: 'Manage sharing',
  fillTitle: (name: string) => `Use bleib in ${name}`, topic: 'What are you asking your AI?',
  preview: 'Preview', request: 'Review in your bleib', check: 'Check Again', approval: 'Choose what to share in your bleib.',
  fillCopy: (name: string) => `This adds the text below to your ${name} draft. The AI can see it as soon as you add it. You decide when to send it.`,
  cancel: 'Cancel',
  pageLabel: 'bleib controls', previewLabel: 'Exact draft text',
  sharedWhenAdded: 'The AI can see this as soon as you add it.',
};
const de: typeof en = {
  undo: 'Rückgängig', autoSaved: 'Gespeichert', savedTo: 'In bleib gespeichert', alreadySaved: 'Schon in deinem bleib', saveTitle: 'In bleib speichern?', save: 'Speichern', notNow: 'Jetzt nicht',
  add: 'Hinzufügen', added: 'Hinzugefügt', allowed: 'Erlaubt', automatic: 'Automatisch', aboutMe: 'Über mich',
  shareTitle: (name: string) => `Teile nur, was ${name} braucht`,
  privateForTask: (health: boolean, work: boolean): string => health && work ? 'Gesundheit und Beruf bleiben privat.'
    : health ? 'Gesundheit bleibt privat.' : work ? 'Berufliche Angaben bleiben privat.' : 'Weitere Angaben bleiben in deinem bleib.',
  removeSuggestion: (label: string) => `${label} entfernen`,
  asksFirst: (label: string) => `${label} · Erst fragen`,
  staysPrivate: (labels: string) => `Auch das bleibt privat: ${labels}.`,
  privatePreview: 'Prüfe sensible Angaben in deinem bleib, bevor du sie hinzufügst.',
  sharingRules: 'Bei sensiblen Angaben fragt bleib jedes Mal nach, auch bei Kontaktdaten, Angaben zu deiner Identität und Zugangsdaten. Nach 90 Tagen ohne Nutzung läuft „Immer erlauben“ ab.',
  autoAdded: 'Beim Einfügen aus deinem bleib geteilt', reviewNeeded: 'Freigabe prüfen',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Dein bleib hat diese Woche noch nichts geteilt.'
    : `${agents} ${agents === 1 ? 'KI hat' : 'KIs haben'} ${facts} ${facts === 1 ? 'Angabe' : 'Angaben'} gesehen. ${privacy === 'ordinary' ? 'Keine sensiblen Daten.' : 'Die Einzelheiten findest du in deinen Belegen.'}`,
  weekly: (count: number) => `In deinem bleib warten ${count} Erinnerungen auf dich.`,
  bring: 'Meine Erinnerungen mitnehmen', import_started: 'Deine KI-Erinnerungsseiten sind zum Importieren geöffnet.',
  undone: 'Rückgängig gemacht.', removeDraft: '„Über mich“ aus Entwurf entfernen', draftRemoved: 'Aus deinem Entwurf entfernt. Die KI hat es möglicherweise schon gesehen.',

  review: 'In deinem bleib prüfen', use: 'Aus bleib einfügen', import: 'In bleib importieren',

  emptyMemory: 'Es gibt keine Erinnerungen zum Importieren.', queued: (number: number) =>
    number === 0 ? 'Diese Erinnerungen wurden dir schon zur Prüfung vorgelegt.'
      : number === 1 ? 'Eine Erinnerung wartet auf deine Prüfung.' : `${number} Erinnerungen warten auf deine Prüfung.`,
  paused: 'bleib pausiert hier, weil sich die Seite geändert hat.', report: 'Seitenänderung melden',
  setup: 'Einstellungen', wallet: 'Dein bleib öffnen', connectPending: (code: string) => `Öffne in der bleib-App „KI und Programme“ und bestätige diesen Browser nur, wenn der Code ${code} übereinstimmt.`,
  connectExpired: 'Diese Anfrage ist abgelaufen. Starte die Verbindung noch einmal.', pairTitle: 'Browser verbinden',
  pairCopy: 'Verbinde deinen Browser, damit du Vorlieben speichern und passende Angaben teilen kannst.',
  connect: 'Mit bleib verbinden', ready: 'Mit deinem bleib verbunden.',
  consentTitle: 'Darf bleib deine Entwürfe lesen?',
  consentRead: 'bleib liest deine Entwürfe auf chatgpt.com, claude.ai und gemini.google.com, um Vorlieben zu speichern und passende Angaben zum Teilen zu finden. Wenn du Erinnerungen importierst, liest bleib auch die sichtbaren Einträge auf den Erinnerungsseiten dieser Dienste.',
  consentLocal: 'bleib verarbeitet den gelesenen Text auf diesem Gerät. Erst wenn du zustimmst, liest bleib etwas auf diesen Seiten.',
  consentFill: 'Wenn du es erlaubst, kann bleib kurze Angaben über dich in deinen Entwurf einfügen, bevor du ihn abschickst.',
  consentAllow: 'Lesen von Entwürfen und Erinnerungen erlauben',
  consentWithdraw: 'Meine Chats nicht mehr lesen',
  consent_required: 'Erlaube den Zugriff auf Entwürfe und Erinnerungen in den bleib-Einstellungen.',
  paired: 'Dein Browser ist verbunden.', locked: 'Entsperre dein bleib und versuch es noch einmal.',
  host_missing: 'Installiere die lokale Browserverbindung und versuch es noch einmal.',
  offline: 'Starte bleib und versuch es noch einmal.', unpaired: 'Verbinde diesen Browser mit deinem bleib.',
  denied: 'Prüfe in deinem bleib, was du zum Teilen freigegeben hast.',
  invalid: 'Prüfe deine Angaben und versuch es noch einmal.', unavailable: 'bleib konnte diesen Schritt nicht abschließen.',
  stale: 'Öffne die Vorschau erneut, weil sie sich geändert hat oder abgelaufen ist.', no_match: 'Es gibt keine passenden Angaben zum Teilen.',
  changed: 'Öffne bleib erneut in einem leeren Chatentwurf.',
  released_but_changed: 'Nach dem Speichern des Belegs hat sich der Entwurf geändert und bleib hat den Vorgang beendet.',
  optionsDesc: 'bleib funktioniert mit ChatGPT, Claude und Gemini. Deine Erinnerungen und Belege bleiben in deinem bleib auf diesem Gerät.',
  siteSettings: 'Automatisch speichern und ergänzen', access: 'Freigaben verwalten',
  fillTitle: (name: string) => `bleib in ${name} verwenden`, topic: 'Was möchtest du deine KI fragen?',
  preview: 'Vorschau', request: 'In deinem bleib prüfen', check: 'Erneut prüfen', approval: 'Wähle in deinem bleib, was du teilen möchtest.',
  fillCopy: (name: string) => `bleib fügt den Text unten in deinen Entwurf in ${name} ein. Die KI kann ihn sehen, sobald du ihn einfügst. Du entscheidest, wann du ihn abschickst.`,
  cancel: 'Abbrechen',
  pageLabel: 'bleib-Bedienelemente', previewLabel: 'Genauer Entwurfstext',
  sharedWhenAdded: 'Die KI kann das sehen, sobald du es einfügst.',
};
export const german = /^de\b/i.test(navigator.language);
export const copy = german ? de : en;
export const language = german ? 'de' : 'en';

export function statusText(state: string) {
  const value = Object.hasOwn(copy, state) && copy[state as keyof typeof copy];
  return typeof value === 'string' ? value : copy.unavailable;
}
