const en = {
  undo: 'Undo', undoDetail: (detail: string) => 'Undo: ' + detail, autoSaved: 'Saved', savedTo: 'Saved. It’s yours now.', alreadySaved: 'Already in your bleib', saveTitle: 'Save to bleib?', save: 'Save', notNow: 'Not Now',
  add: 'Add', added: 'Added', allowed: 'Allowed', aboutMe: 'About me',
  shareTitle: 'Add to your message?', alwaysAdd: 'Always Add', alwaysOn: 'Always on',
  ordinaryScope: (name: string) => `Allow bleib to add these kinds of details in this ${name} account. It still asks about private details.`,
  exactFor: (name: string) => `Only these details go into this ${name} draft.`,
  shortcut: (keys: string) => `Add with ${keys}`,
  removeSuggestion: (label: string) => `Leave out ${label}`, removeToDismiss: 'Remove to dismiss.',
  asksFirst: (label: string) => `${label} · Ask first`,
  privateInBleib: 'Private details need your approval.',
  sharingRules: 'bleib asks every time before sharing sensitive details, including contact details, identity and sign-in details. “Always” permissions expire after 90 days without use.',
  reviewNeeded: 'Review Sharing',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Your bleib has shared nothing this week.'
    : `${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'thing' : 'things'}. ${privacy === 'ordinary' ? 'Nothing sensitive.' : 'Review your receipts for details.'}`,
  weekly: (count: number) => `${count} memories are ready to review in your bleib.`,
  bring: 'Import Memories',
  undone: 'Undone.', removeDraft: 'Remove About me from draft', draftRemoved: 'Removed from your draft. The chat site may already have read it.',

  review: 'Review in Your bleib', use: 'Use from bleib',
  paused: 'bleib paused here: the page changed.', report: 'Report a Page Change',
  setup: 'Settings', wallet: 'Open bleib', ready: 'Your bleib is ready.',
  backup_required: 'Save your recovery kit to start using your bleib.',
  storage_lost: 'Open your bleib to restore your memories from a backup.',
  storage_full: 'Your bleib is out of space.',
  consentTitle: 'Allow bleib to read your drafts?',
  consentRead: 'bleib reads your drafts on chatgpt.com, claude.ai, and gemini.google.com to save preferences and find useful details to share.',
  consentLocal: 'bleib processes the text it reads on this device. bleib reads nothing on these pages until you choose Allow.',
  consentFill: 'When you allow it, bleib can add short facts about you to your draft before you send it.',
  consentAllow: 'Allow bleib to Read Drafts',
  consentWithdraw: 'Stop Reading My Chats',
  consent_required: 'bleib can’t read drafts yet.', allowAccess: 'Allow Access',
  locked: 'Unlock your bleib and try again.',
  lockedChat: 'bleib is locked.', unlock: 'Unlock',


  denied: 'Sharing isn’t allowed for this yet.',
  invalid: 'Check the information and try again.', unavailable: 'bleib couldn’t finish this step.',
  stale: 'Preview again because the previous preview changed or expired.', no_match: 'There are no matching details to share.',
  changed: 'Return to an empty chat draft and open bleib again.',
  released_but_changed: 'The draft changed after your receipt was written, so bleib stopped.',
  optionsDesc: 'bleib works on ChatGPT, Claude, and Gemini. Your memories and receipts stay in your bleib on this device.',
  siteSettings: 'Save and suggest details', access: 'Manage Sharing',
  fillTitle: (name: string) => `Use bleib in ${name}`, topic: 'What are you asking your AI?',
  preview: 'Preview', request: 'Review in Your bleib', check: 'Check Again', approval: 'Choose what to share in your bleib.',
  fillCopy: (name: string) => `This adds the text below to your ${name} draft. The chat site can read it as soon as you add it. You decide when to send it.`,
  cancel: 'Cancel',
  pageLabel: 'bleib controls', previewLabel: 'Exact draft text',
};
const de: typeof en = {
  undo: 'Rückgängig', undoDetail: (detail: string) => 'Rückgängig: ' + detail, autoSaved: 'Gespeichert', savedTo: 'Gespeichert. Jetzt gehört es dir.', alreadySaved: 'Schon in deinem bleib', saveTitle: 'In bleib speichern?', save: 'Speichern', notNow: 'Jetzt nicht',
  add: 'Hinzufügen', added: 'Hinzugefügt', allowed: 'Erlaubt', aboutMe: 'Über mich',
  shareTitle: 'Zum Entwurf hinzufügen?', alwaysAdd: 'Immer hinzufügen', alwaysOn: 'Immer an',
  ordinaryScope: (name: string) => `bleib darf Angaben dieser Art in diesem ${name}-Konto hinzufügen. Bei Privatem fragt bleib jedes Mal.`,
  exactFor: (name: string) => `Nur diese Angaben kommen in deinen Entwurf bei ${name}.`,
  shortcut: (keys: string) => `Mit ${keys} hinzufügen`,
  removeSuggestion: (label: string) => `${label} weglassen`, removeToDismiss: 'Zum Schließen entfernen.',
  asksFirst: (label: string) => `${label} · Erst fragen`,
  privateInBleib: 'Bei privaten Angaben fragt bleib jedes Mal.',
  sharingRules: 'Bei sensiblen Angaben fragt bleib jedes Mal nach, auch bei Kontaktdaten, Angaben zu deiner Identität und Zugangsdaten. Nach 90 Tagen ohne Nutzung läuft „Immer erlauben“ ab.',
  reviewNeeded: 'Freigabe prüfen',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Dein bleib hat diese Woche noch nichts geteilt.'
    : `${agents} ${agents === 1 ? 'KI hat' : 'KIs haben'} ${facts} ${facts === 1 ? 'Angabe' : 'Angaben'} gesehen. ${privacy === 'ordinary' ? 'Keine sensiblen Daten.' : 'Die Einzelheiten findest du in deinen Belegen.'}`,
  weekly: (count: number) => `In deinem bleib warten ${count} Erinnerungen auf dich.`,
  bring: 'Meine Erinnerungen mitnehmen',
  undone: 'Rückgängig gemacht.', removeDraft: '„Über mich“ aus Entwurf entfernen', draftRemoved: 'Aus deinem Entwurf entfernt. Die Chatseite hat den Text möglicherweise schon gelesen.',

  review: 'In deinem bleib prüfen', use: 'Aus bleib einfügen',
  paused: 'bleib pausiert hier, weil sich die Seite geändert hat.', report: 'Seitenänderung melden',
  setup: 'Einstellungen', wallet: 'Dein bleib öffnen', ready: 'Dein bleib ist bereit.',
  backup_required: 'Speichere dein Wiederherstellungspaket, um dein bleib zu nutzen.',
  storage_lost: 'Öffne dein bleib, um deine Erinnerungen aus einer Sicherung wiederherzustellen.',
  storage_full: 'Dein bleib hat keinen freien Speicher mehr.',
  consentTitle: 'Darf bleib deine Entwürfe lesen?',
  consentRead: 'bleib liest deine Entwürfe auf chatgpt.com, claude.ai und gemini.google.com, um Vorlieben zu speichern und passende Angaben zum Teilen zu finden.',
  consentLocal: 'bleib verarbeitet den gelesenen Text auf diesem Gerät. Erst wenn du zustimmst, liest bleib etwas auf diesen Seiten.',
  consentFill: 'Wenn du es erlaubst, kann bleib kurze Angaben über dich in deinen Entwurf einfügen, bevor du ihn abschickst.',
  consentAllow: 'Lesen von Entwürfen erlauben',
  consentWithdraw: 'Meine Chats nicht mehr lesen',
  consent_required: 'bleib darf noch keine Entwürfe lesen.', allowAccess: 'Zugriff erlauben',
  locked: 'Entsperre dein bleib und versuch es noch einmal.',
  lockedChat: 'bleib ist gesperrt.', unlock: 'Entsperren',


  denied: 'Das Teilen ist dafür noch nicht freigegeben.',
  invalid: 'Prüfe deine Angaben und versuch es noch einmal.', unavailable: 'bleib konnte diesen Schritt nicht abschließen.',
  stale: 'Öffne die Vorschau erneut, weil sie sich geändert hat oder abgelaufen ist.', no_match: 'Es gibt keine passenden Angaben zum Teilen.',
  changed: 'Öffne bleib erneut in einem leeren Chatentwurf.',
  released_but_changed: 'Nach dem Speichern des Belegs hat sich der Entwurf geändert und bleib hat den Vorgang beendet.',
  optionsDesc: 'bleib funktioniert mit ChatGPT, Claude und Gemini. Deine Erinnerungen und Belege bleiben in deinem bleib auf diesem Gerät.',
  siteSettings: 'Angaben speichern und vorschlagen', access: 'Freigaben verwalten',
  fillTitle: (name: string) => `bleib in ${name} verwenden`, topic: 'Was möchtest du deine KI fragen?',
  preview: 'Vorschau', request: 'In deinem bleib prüfen', check: 'Erneut prüfen', approval: 'Wähle in deinem bleib, was du teilen möchtest.',
  fillCopy: (name: string) => `bleib fügt den Text unten in deinen Entwurf in ${name} ein. Die Chatseite kann ihn lesen, sobald du ihn einfügst. Du entscheidest, wann du ihn abschickst.`,
  cancel: 'Abbrechen',
  pageLabel: 'bleib-Bedienelemente', previewLabel: 'Genauer Entwurfstext',
};
export const german = /^de\b/i.test(navigator.language);
export const providerCopy = (language: 'en' | 'de') => language === 'de' ? de : en;
export const copy = providerCopy(german ? 'de' : 'en');
export const language = german ? 'de' : 'en';

// A status that names a place carries the one button that goes there, never only directions.
export function statusPlace(state: string): { label: string; action: string; values?: Record<string, unknown> } | undefined {
  if (state === 'consent_required') return { label: copy.allowAccess, action: 'open-place', values: { place: 'chatAccess' } };
  if (state === 'denied') return { label: copy.access, action: 'open-place', values: { place: 'ais' } };
  if (['locked', 'storage_lost', 'storage_full', 'backup_required'].includes(state)) return { label: state === 'locked' ? copy.unlock : copy.wallet, action: 'wallet' };
  return undefined;
}

export function statusText(state: string) {
  const value = Object.hasOwn(copy, state) && copy[state as keyof typeof copy];
  return typeof value === 'string' ? value : copy.unavailable;
}
