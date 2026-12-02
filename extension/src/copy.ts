const en = {
  undo: 'Undo', undoDetail: (detail: string) => 'Undo: ' + detail, autoSaved: 'Saved', savedTo: 'Saved. It’s yours now.', alreadySaved: 'Already in your bleib', saveTitle: 'Save to bleib?', save: 'Save', notNow: 'Not Now',
  updateTitle: (memory: string, value: string) => `Update “${memory}” → ${value}`, update: 'Update',
  add: 'Add', added: 'Added', aboutMe: 'About me',
  shareTitle: 'Add to your message?', alwaysAdd: 'Always Add', alwaysOn: 'Always add is on',
  // The private ask (founder, 30 Nov): one tap on Share is the consent.
  privateAsk: { title: (name: string) => `Share with ${name}?`, share: 'Share', needsOk: 'Needs your OK', once: 'Just this once' },
  // A private ask whose frame couldn't show: the Private detail waits in bleib's own window. The page never gets its
  // category or words, so the line names neither.
  privateWaiting: 'Open bleib to share your private detail', privateDetail: 'Private detail',
  remembered: 'bleib remembered', justWhat: (name: string) => `Just what ${name} needs`,
  alwaysOffer: (category: string, name: string) => `Add ${category} details in ${name} by yourself from now on?`,
  accountQuestion: (name: string) => `Is this your personal or work ${name}?`, personal: 'Personal', work: 'Work',
  ordinaryScope: (name: string) => `Allow bleib to add details from these categories in this ${name} account. It still asks about private details.`,
  exactFor: (name: string) => `Only these details go into this ${name} draft.`,
  shortcut: (keys: string) => `Add with ${keys}`,
  removeSuggestion: (label: string) => `Leave out ${label}`, removeToDismiss: 'Remove to dismiss.',
  privateInBleib: 'Private details need your approval.',
  sharingRules: 'bleib always asks before sharing contact details, identity, sign-in details and anything else sensitive. “Always Add” switches itself off after 90 days without use.',
  approveWaiting: 'Confirm in the bleib window.', showWindow: 'Show Window',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Your bleib has shared nothing this week.'
    : `${agents} ${agents === 1 ? 'AI' : 'AIs'} saw ${facts} ${facts === 1 ? 'detail' : 'details'}. ${privacy === 'ordinary' ? 'Nothing sensitive.' : 'Some of it was sensitive.'}`,
  weekly: (count: number) => count === 1 ? 'One memory is ready to review in your bleib.' : `${count} memories are ready to review in your bleib.`,
  receipts: 'Receipts', bring: 'Bring Your Memories',
  firstAdded: (name: string) => `${name} knows just enough. Nothing more.`,
  undone: 'Undone.', removeDraft: 'Remove About me from draft', draftRemoved: 'Removed from your draft.',
  notRemoved: 'Couldn’t take it out. Delete it in the box.', nothingFits: 'Nothing in your bleib fits this yet.',

  review: 'Review in Your bleib', use: 'Use from bleib', fromBleib: 'From Your bleib', searchBleib: 'Search Your bleib…',
  privatePick: (category: string) => `${category} · Private`,
  search: { search: 'Search Your bleib', clear: 'Clear Search', results: 'Memories', looking: 'Looking…',
    nothing: 'Nothing in your bleib to add here yet.', none: (query: string) => `No memories match “${query}”.`,
    privateHidden: 'Private details don’t show here.',
    count: (count: number) => count === 1 ? '1 memory' : `${count} memories` },
  paused: 'bleib paused here: the page changed.', reportChange: 'Report…',
  memoryNotOff: (name: string) => `bleib couldn’t switch off ${name}’s memory here.`,
  setup: 'Settings', wallet: 'Open bleib', ready: 'Your bleib is ready.',
  storage_lost: 'Open your bleib to restore your memories from a backup.',
  storage_full: 'Your bleib is out of space.',
  consentTitle: 'Allow bleib to read your drafts?',
  consentRead: 'bleib reads your drafts on chatgpt.com, claude.ai, and gemini.google.com to save preferences and find useful details to share.',
  consentLocal: 'bleib processes the text it reads on this device. bleib reads nothing on these pages until you choose Allow.',
  consentFill: 'When you allow it, bleib can add short facts about you to your draft before you send it.',
  consentAllow: 'Allow bleib to Read Drafts',
  consentWithdraw: 'Stop Reading My Drafts',
  consent_required: 'bleib can’t read drafts yet.', allowAccess: 'Allow Access',
  locked: 'Unlock your bleib and try again.',
  lockedChat: 'bleib is locked.', unlock: 'Unlock',


  denied: 'Sharing isn’t allowed for this yet.',
  invalid: 'Check the information and try again.', unavailable: 'bleib couldn’t do that. Try again.',
  stale: 'This preview has expired. Preview again.', no_match: 'There are no matching details to share.',
  changed: 'Clear your message, then open bleib again.',
  released_but_changed: 'Your message changed while bleib was adding details, so it stopped. Check Activity.',
  optionsDesc: 'bleib works on ChatGPT, Claude, and Gemini. Your memories and receipts stay in your bleib on this device.',
  siteSettings: 'Save and suggest details', access: 'Manage Sharing',
  fillTitle: (name: string) => `Use bleib in ${name}`, topic: 'What are you asking your AI?',
  preview: 'Preview', request: 'Review in Your bleib', check: 'Check Again', approval: 'Choose what to share in your bleib.',
  fillCopy: (name: string) => `This adds the text below to your ${name} draft. The chat site can read it as soon as you add it. You decide when to send it.`,
  cancel: 'Cancel',
  pageLabel: 'bleib controls', previewLabel: 'Exact draft text',
  keysAdd: (keys: string) => `bleib suggestion available. Tab adds it. ${keys} for options.`,
  keysOptions: (keys: string) => `bleib suggestion available. ${keys} for options.`,
  keysNotice: (keys: string) => `bleib notice available. ${keys} to reach it.`,
  keysNoRoom: (keys?: string) => 'There isn’t room to show bleib’s preview here. ' + (keys ? `${keys} reaches Open bleib.` : 'Open bleib from the browser toolbar.'),
  keysUndo: (keys: string) => `${keys} to undo.`,
  tabOr: (keys: string) => `Tab or ${keys}`,
  addsExact: (text: string) => `Adds: ${text}`,
  moreOptions: 'More Options', notOnSite: 'Not on This Site', dontSuggest: (kind: string) => `Don’t Suggest ${kind}`,
  notHere: 'bleib won’t suggest here anymore.', notKind: (kind: string) => `bleib won’t suggest ${kind} anymore.`,
  pausedHere: 'bleib is paused on this site', resumeHere: 'Resume on This Site',
  updated: 'bleib was updated.', reload: 'Reload',
  offFor: (name: string) => `bleib is off for ${name}`, turnOn: 'Turn On', onFor: (name: string) => `bleib is on for ${name}.`,
  receipt: (provider: string) => ({ button: 'View Receipt', title: 'Added for ' + provider, loading: 'Opening receipt…',
    unavailable: 'Open Activity to see this receipt.', state: 'Added to a draft · not sent', sent: 'Sent with your message',
    activity: 'Open Activity' }),
};
const de: typeof en = {
  undo: 'Rückgängig', undoDetail: (detail: string) => 'Rückgängig: ' + detail, autoSaved: 'Gespeichert', savedTo: 'Gespeichert. Jetzt gehört es dir.', alreadySaved: 'Schon in deinem bleib', saveTitle: 'In bleib speichern?', save: 'Speichern', notNow: 'Nicht jetzt',
  updateTitle: (memory: string, value: string) => `„${memory}“ auf ${value} aktualisieren`, update: 'Aktualisieren',
  add: 'Hinzufügen', added: 'Hinzugefügt', aboutMe: 'Über mich',
  shareTitle: 'Zu deiner Nachricht hinzufügen?', alwaysAdd: 'Immer hinzufügen', alwaysOn: '„Immer hinzufügen“ ist an',
  privateAsk: { title: (name: string) => `Mit ${name} teilen?`, share: 'Teilen', needsOk: 'Braucht dein OK', once: 'Nur dieses Mal' },
  privateWaiting: 'Öffne bleib, um deine private Angabe zu teilen', privateDetail: 'Private Angabe',
  remembered: 'bleib hat’s gemerkt', justWhat: (name: string) => `Nur das Nötige für ${name}`,
  alwaysOffer: (category: string, name: string) => `Angaben zu ${category} in ${name} ab jetzt von selbst hinzufügen?`,
  accountQuestion: (name: string) => `Nutzt du dieses ${name} privat oder für die Arbeit?`, personal: 'Privat', work: 'Arbeit',
  ordinaryScope: (name: string) => `bleib darf Angaben dieser Art in diesem ${name}-Konto hinzufügen. Bei Privatem fragt bleib jedes Mal.`,
  exactFor: (name: string) => `Nur diese Angaben kommen in deinen Entwurf bei ${name}.`,
  shortcut: (keys: string) => `Mit ${keys} hinzufügen`,
  removeSuggestion: (label: string) => `${label} weglassen`, removeToDismiss: 'Zum Schließen entfernen.',
  privateInBleib: 'Bei privaten Angaben fragt bleib jedes Mal.',
  sharingRules: 'Bei Kontaktdaten, Angaben zu deiner Identität, Anmeldedaten und anderen sensiblen Angaben fragt bleib jedes Mal. „Immer hinzufügen“ schaltet sich nach 90 Tagen ohne Nutzung von selbst aus.',
  approveWaiting: 'Bestätige im bleib-Fenster.', showWindow: 'Fenster zeigen',
  week: (agents: number, facts: number, privacy: string) => agents === 0 ? 'Dein bleib hat diese Woche noch nichts geteilt.'
    : `${agents} ${agents === 1 ? 'KI hat' : 'KIs haben'} ${facts} ${facts === 1 ? 'Angabe' : 'Angaben'} gesehen. ${privacy === 'ordinary' ? 'Keine sensiblen Daten.' : 'Darunter war Sensibles.'}`,
  weekly: (count: number) => count === 1 ? 'In deinem bleib wartet eine Erinnerung auf dich.' : `In deinem bleib warten ${count} Erinnerungen auf dich.`,
  receipts: 'Belege', bring: 'Erinnerungen mitnehmen',
  firstAdded: (name: string) => `${name} weiß genau so viel wie nötig. Mehr nicht.`,
  undone: 'Rückgängig gemacht.', removeDraft: '„Über mich“ aus Entwurf entfernen', draftRemoved: 'Aus deinem Entwurf entfernt.',
  notRemoved: 'Ließ sich nicht herausnehmen. Lösch es im Feld.', nothingFits: 'Noch passt nichts in deinem bleib dazu.',

  review: 'In deinem bleib prüfen', use: 'Aus bleib einfügen', fromBleib: 'Aus deinem bleib', searchBleib: 'In deinem bleib suchen …',
  privatePick: (category: string) => `${category} · Privat`,
  search: { search: 'In deinem bleib suchen', clear: 'Suche leeren', results: 'Erinnerungen', looking: 'Wird gesucht …',
    nothing: 'In deinem bleib gibt es hier noch nichts zum Einfügen.', none: (query: string) => `Keine Erinnerung passt zu „${query}“.`,
    privateHidden: 'Private Angaben erscheinen hier nicht.',
    count: (count: number) => count === 1 ? '1 Erinnerung' : `${count} Erinnerungen` },
  paused: 'bleib pausiert hier, weil sich die Seite geändert hat.', reportChange: 'Melden …',
  memoryNotOff: (name: string) => `bleib konnte das Gedächtnis von ${name} hier nicht ausschalten.`,
  setup: 'Einstellungen', wallet: 'Dein bleib öffnen', ready: 'Dein bleib ist bereit.',
  storage_lost: 'Öffne dein bleib, um deine Erinnerungen aus einer Sicherung wiederherzustellen.',
  storage_full: 'Dein bleib hat keinen freien Speicher mehr.',
  consentTitle: 'Darf bleib deine Entwürfe lesen?',
  consentRead: 'bleib liest deine Entwürfe auf chatgpt.com, claude.ai und gemini.google.com, um Vorlieben zu speichern und passende Angaben zum Teilen zu finden.',
  consentLocal: 'bleib verarbeitet den gelesenen Text auf diesem Gerät. Erst wenn du zustimmst, liest bleib etwas auf diesen Seiten.',
  consentFill: 'Wenn du es erlaubst, kann bleib kurze Angaben über dich in deinen Entwurf einfügen, bevor du ihn abschickst.',
  consentAllow: 'Lesen von Entwürfen erlauben',
  consentWithdraw: 'Meine Entwürfe nicht mehr lesen',
  consent_required: 'bleib darf noch keine Entwürfe lesen.', allowAccess: 'Zugriff erlauben',
  locked: 'Entsperre dein bleib und versuch es noch einmal.',
  lockedChat: 'bleib ist gesperrt.', unlock: 'Entsperren',


  denied: 'Das Teilen ist dafür noch nicht freigegeben.',
  invalid: 'Prüfe deine Angaben und versuch es noch einmal.', unavailable: 'Das hat nicht geklappt. Versuch es noch einmal.',
  stale: 'Die Vorschau ist abgelaufen. Öffne sie noch einmal.', no_match: 'Es gibt keine passenden Angaben zum Teilen.',
  changed: 'Leere dein Nachrichtenfeld und öffne bleib dann noch einmal.',
  released_but_changed: 'Deine Nachricht hat sich geändert, während bleib Angaben eingefügt hat. bleib hat deshalb aufgehört. Sieh unter „Aktivität“ nach.',
  optionsDesc: 'bleib funktioniert mit ChatGPT, Claude und Gemini. Deine Erinnerungen und Belege bleiben in deinem bleib auf diesem Gerät.',
  siteSettings: 'Angaben speichern und vorschlagen', access: 'Freigaben verwalten',
  fillTitle: (name: string) => `bleib in ${name} verwenden`, topic: 'Was möchtest du deine KI fragen?',
  preview: 'Vorschau', request: 'In deinem bleib prüfen', check: 'Erneut prüfen', approval: 'Wähle in deinem bleib, was du teilen möchtest.',
  fillCopy: (name: string) => `bleib fügt den Text unten in deinen Entwurf in ${name} ein. Die Chatseite kann ihn lesen, sobald du ihn einfügst. Du entscheidest, wann du ihn abschickst.`,
  cancel: 'Abbrechen',
  pageLabel: 'bleib-Bedienelemente', previewLabel: 'Genauer Entwurfstext',
  keysAdd: (keys: string) => `bleib-Vorschlag verfügbar. Tab fügt ihn hinzu. ${keys} für Optionen.`,
  keysOptions: (keys: string) => `bleib-Vorschlag verfügbar. ${keys} für Optionen.`,
  keysNotice: (keys: string) => `bleib-Hinweis verfügbar. Mit ${keys} erreichst du ihn.`,
  keysNoRoom: (keys?: string) => 'Hier ist zu wenig Platz für die bleib-Vorschau. ' + (keys ? `Mit ${keys} erreichst du „Dein bleib öffnen“.` : 'Öffne dein bleib über das Symbol in der Browserleiste.'),
  keysUndo: (keys: string) => `Mit ${keys} machst du es rückgängig.`,
  tabOr: (keys: string) => `Tab oder ${keys}`,
  addsExact: (text: string) => `Fügt hinzu: ${text}`,
  moreOptions: 'Weitere Optionen', notOnSite: 'Nicht auf dieser Website', dontSuggest: (kind: string) => `${kind} nicht vorschlagen`,
  notHere: 'bleib schlägt hier nichts mehr vor.', notKind: (kind: string) => `bleib schlägt ${kind} nicht mehr vor.`,
  pausedHere: 'bleib ist auf dieser Website pausiert', resumeHere: 'Auf dieser Website fortsetzen',
  updated: 'bleib wurde aktualisiert.', reload: 'Neu laden',
  offFor: (name: string) => `bleib ist für ${name} ausgeschaltet`, turnOn: 'Einschalten', onFor: (name: string) => `bleib ist für ${name} eingeschaltet.`,
  // A link names where it goes, as Apple's "Show in Finder": no quoted destination.
  receipt: (provider: string) => ({ button: 'Beleg ansehen', title: 'Für ' + provider + ' hinzugefügt', loading: 'Beleg wird geöffnet …',
    unavailable: 'Öffne „Aktivität“, um den Beleg zu sehen.', state: 'Zu einem Entwurf hinzugefügt · nicht gesendet',
    sent: 'Mit deiner Nachricht gesendet', activity: 'In Aktivität öffnen' }),
};
export const providerCopy = (language: 'en' | 'de') => language === 'de' ? de : en;

// bleib's Language setting (Settings → General), which the bleib window keeps in its own localStorage and mirrors here for
// the chat, the private ask and the popup; without a choice, the browser's language (LOOPFIX 8).
export const languageKey = 'bleibLanguageV1';
const ownerLanguageKey = 'bleib-owner-language';
const browserLanguage = () => /^de\b/i.test(navigator.language) ? 'de' as const : 'en' as const;
export const chosenLanguage = (value: unknown) => value === 'de' || value === 'en' ? value : undefined;
// An extension page (the popup) reads the bleib window's choice at once; a content script never reads the page's storage.
function ownChoice() {
  if (typeof window === 'undefined' || !/^(?:chrome|moz)-extension:$/u.test(location.protocol) || window.top !== window) return;
  try { return chosenLanguage(localStorage.getItem(ownerLanguageKey)); } catch { return undefined; }
}
export let language: 'en' | 'de' = ownChoice() ?? browserLanguage();
export let german = language === 'de';
export let copy = providerCopy(language);
export function useLanguage(choice: unknown) {
  language = chosenLanguage(choice) ?? browserLanguage();
  german = language === 'de';
  copy = providerCopy(language);
}
export async function loadLanguage() {
  try { useLanguage((await chrome.storage.local.get(languageKey))[languageKey]); } catch { /* the browser's language */ }
}

// A status that names a place carries the one button that goes there, never only directions.
export function statusPlace(state: string): { label: string; action: string; values?: Record<string, unknown> } | undefined {
  if (state === 'consent_required') return { label: copy.allowAccess, action: 'open-place', values: { place: 'chatAccess' } };
  if (state === 'denied') return { label: copy.access, action: 'open-place', values: { place: 'ais' } };
  // The popup's weekly line: memories waiting open Review, what AIs saw opens the receipts in Activity.
  if (state === 'review_waiting') return { label: copy.review, action: 'open-place', values: { place: 'review' } };
  if (state === 'week_shared') return { label: copy.receipts, action: 'open-place', values: { place: 'activity' } };
  if (['locked', 'storage_lost', 'storage_full'].includes(state)) return { label: state === 'locked' ? copy.unlock : copy.wallet, action: 'wallet' };
  return undefined;
}

export function statusText(state: string) {
  const value = Object.hasOwn(copy, state) && copy[state as keyof typeof copy];
  return typeof value === 'string' ? value : copy.unavailable;
}
