import { reply, type Reply } from './messages';

// L10: when an update changes a default or adds automatic behaviour, bleib tells the person once ("New: …" or
// "Changed: …"), and Settings keeps the full list under What's New. An entry with a setting opens it (rule 9), so the
// text never gives directions.

export type WhatsNewEntry = {
  id: string;
  // The release that introduces the change.
  version: string;
  kind: 'default-changed' | 'new';
  text: { en: string; de: string };
  // The owner window route where it can be changed, such as settings/suggestions (owner.html#settings/suggestions).
  settings?: string;
};

// Add an entry with every release that changes a default or adds something bleib does by itself.
export const whatsNew: readonly WhatsNewEntry[] = [
  { id: 'use-from-bleib', version: '0.9.5', kind: 'new', text: {
    en: 'New: Use from bleib lists your memories at the message box, and one click adds one.',
    de: 'Neu: „Aus bleib einfügen“ zeigt deine Erinnerungen direkt am Eingabefeld, ein Klick fügt eine hinzu.',
  } },
  { id: 'always-add-adds', version: '0.9.5', kind: 'default-changed', settings: 'settings/ais', text: {
    en: 'Changed: Always Add now adds by itself in your next chats of that kind.',
    de: 'Geändert: „Immer hinzufügen“ fügt in deinen nächsten Chats dieser Art jetzt von selbst hinzu.',
  } },
  { id: 'everyday-not-private', version: '0.9.5', kind: 'default-changed', settings: 'settings/ais', text: {
    en: 'Changed: Everyday memories are no longer Private by default. bleib still asks for health, money and other private kinds.',
    de: 'Geändert: Alltägliche Erinnerungen sind nicht mehr von vornherein privat. Bei Gesundheit, Geld und anderem Privatem fragt bleib weiter.',
  } },
  { id: 'typed-secrets', version: '0.9.5', kind: 'new', text: {
    en: 'New: bleib also catches secrets you type, such as an API key, before you send.',
    de: 'Neu: bleib erkennt auch Geheimnisse, die du tippst, etwa einen API-Schlüssel, bevor du sendest.',
  } },
  { id: 'live-library', version: '0.9.5', kind: 'new', text: {
    en: 'New: Your bleib shows a memory saved elsewhere without a reload.',
    de: 'Neu: Dein bleib zeigt eine anderswo gespeicherte Erinnerung, ohne neu zu laden.',
  } },
  { id: 'tab-adds', version: '0.9.5', kind: 'new', settings: 'settings/suggestions', text: {
    en: 'New: Tab adds bleib’s suggestion while it’s showing.',
    de: 'Neu: Tab fügt bleibs Vorschlag hinzu, solange er angezeigt wird.',
  } },
  { id: 'unlock-window', version: '0.9.6', kind: 'new', text: {
    en: 'New: Unlocking from a chat opens a small window and brings you straight back to your draft.',
    de: 'Neu: Entsperren aus einem Chat öffnet ein kleines Fenster und bringt dich direkt zu deinem Entwurf zurück.',
  } },
  { id: 'sent-receipts', version: '0.9.6', kind: 'default-changed', text: {
    en: 'Changed: Activity distinguishes an insertion into a draft from an observed Send. An AI site can read its own draft before you send.',
    de: 'Geändert: Die Aktivität zeigt getrennt, was im Entwurf stand und wann bleib das Senden erkannt hat. Die KI-Website kann ihren Entwurf schon vor dem Senden lesen.',
  } },
  { id: 'save-after-send', version: '0.9.6', kind: 'default-changed', text: {
    en: 'Changed: bleib offers to save what you said only after you send it, never while you type.',
    de: 'Geändert: bleib bietet erst nach dem Senden an, etwas zu speichern, nie während du tippst.',
  } },
  { id: 'always-add-where-needed', version: '0.9.6', kind: 'default-changed', settings: 'settings/defaults', text: {
    en: 'Changed: Always Add adds a detail only where a chat needs it, and you can switch it off for a whole category.',
    de: 'Geändert: „Immer hinzufügen“ fügt eine Angabe nur dort hinzu, wo ein Chat sie braucht, und du kannst es für eine ganze Kategorie ausschalten.',
  } },
  { id: 'chat-access-per-ai', version: '0.9.6', kind: 'new', settings: 'settings/chatAccess', text: {
    en: 'New: Chat Access has one switch for each AI.',
    de: 'Neu: Der Chat-Zugriff hat einen Schalter für jede KI.',
  } },
  { id: 'restore-in-window', version: '0.9.6', kind: 'new', settings: 'settings/backup', text: {
    en: 'New: A backup brings back missing memories right in this window.',
    de: 'Neu: Eine Sicherung holt fehlende Erinnerungen direkt in diesem Fenster zurück.',
  } },
  { id: 'card-numbers', version: '0.9.6', kind: 'new', text: {
    en: 'New: The before-you-send check also spots card numbers and AWS keys.',
    de: 'Neu: Die Prüfung vor dem Senden erkennt auch Kartennummern und AWS-Schlüssel.',
  } },
  { id: 'import-reveal', version: '0.9.7', kind: 'new', text: {
    en: 'New: After an import, bleib shows what the AI kept about you, and one click takes you to its memory switch.',
    de: 'Neu: Nach einem Import zeigt bleib, was die KI über dich gespeichert hat, und ein Klick bringt dich zu ihrem Gedächtnis-Schalter.',
  } },
  { id: 'private-offered', version: '0.9.7', kind: 'default-changed', settings: 'settings/defaults', text: {
    en: 'Changed: What you keep with Save to bleib? is offered when a chat needs it. bleib asks before it adds anything private.',
    de: 'Geändert: Was du mit „In bleib speichern?“ behältst, wird angeboten, wenn ein Chat es braucht. Bevor bleib etwas Privates hinzufügt, fragt es dich.',
  } },
  { id: 'more-everyday', version: '0.9.7', kind: 'default-changed', settings: 'settings/defaults', text: {
    en: 'Changed: More everyday memories save by themselves, such as how you pack, how you like to travel, foods you like and how long answers should be. Places you travel to ask first.',
    de: 'Geändert: Mehr alltägliche Erinnerungen werden von selbst gespeichert, etwa wie du packst, wie du am liebsten reist, was du gern isst und wie lang Antworten sein sollen. Bei Orten, an die du reist, fragt bleib zuerst.',
  } },
  // Rewritten for 0.9.10: bleib now reads the answer from the chat, so the clipboard part no longer holds.
  { id: 'import-secrets', version: '0.9.8', kind: 'default-changed', text: {
    en: 'Changed: An import never ticks a line that looks like a password or key.',
    de: 'Geändert: Ein Import hakt nie eine Zeile an, die wie ein Passwort oder Schlüssel aussieht.',
  } },
  { id: 'import-everyday', version: '0.9.8', kind: 'default-changed', text: {
    en: 'Changed: Imports keep everyday lines, such as the language you write in, your devices and your routines, out of Private.',
    de: 'Geändert: Importe lassen alltägliche Angaben wie die Sprache, in der du schreibst, deine Geräte und deine Gewohnheiten nicht privat.',
  } },
  // Rewritten for 0.9.10: the library fills in once you choose, not behind the reveal.
  { id: 'import-reveal-all', version: '0.9.8', kind: 'new', text: {
    en: 'New: The reveal lists everything an AI kept, with what was already in your bleib.',
    de: 'Neu: Die Übersicht nach einem Import zeigt alles, was eine KI gespeichert hat, auch was schon in deinem bleib war.',
  } },
  { id: 'import-reads-page', version: '0.9.9', kind: 'new', text: {
    en: 'New: During an import, bleib reads the AI’s answer to its prompt from the chat itself, you review it in the reveal, and the import goes straight on to the next AI.',
    de: 'Neu: Beim Import liest bleib die Antwort der KI auf seine Anfrage direkt im Chat, du prüfst sie in der Übersicht, und danach geht es gleich mit der nächsten KI weiter.',
  } },
  { id: 'private-approval-window', version: '0.9.9', kind: 'default-changed', text: {
    en: 'Changed: Add on a private detail opens a small bleib window over the chat at once, with your device’s own check.',
    de: 'Geändert: „Hinzufügen“ bei einem privaten Detail öffnet sofort ein kleines bleib-Fenster über dem Chat, mit der Bestätigung deines Geräts.',
  } },
  { id: 'tell-saves', version: '0.9.9', kind: 'default-changed', text: {
    en: 'Changed: What you tell bleib, in its window or the toolbar popup, is saved at once, with Undo.',
    de: 'Geändert: Was du bleib erzählst, im Fenster oder im Popup in der Symbolleiste, wird sofort gespeichert, mit Rückgängig.',
  } },
  { id: 'places-ask', version: '0.9.9', kind: 'default-changed', text: {
    en: 'Changed: Your home city and other places go into a message only when you choose Add, never by themselves.',
    de: 'Geändert: Dein Wohnort und andere Orte kommen nur in eine Nachricht, wenn du „Hinzufügen“ wählst, nie von selbst.',
  } },
  { id: 'import-saves-on-choice', version: '0.9.10', kind: 'default-changed', text: {
    en: 'Changed: An import saves nothing until you switch off the AI’s memory or choose Not Now in the reveal. Lines that read like instructions to an AI wait unticked, as passwords and keys do.',
    de: 'Geändert: Ein Import speichert nichts, bis du in der Übersicht das Gedächtnis der KI ausschaltest oder „Nicht jetzt“ wählst. Zeilen, die wie Anweisungen an eine KI klingen, bleiben wie Passwörter und Schlüssel unangehakt.',
  } },
  { id: 'suggested-passphrase', version: '0.9.10', kind: 'new', text: {
    en: 'New: When you create your bleib, it suggests a strong passphrase you can copy into your password manager.',
    de: 'Neu: Beim Erstellen schlägt bleib eine starke Passphrase vor, die du in deinen Passwort-Manager kopieren kannst.',
  } },
  { id: 'green-switches', version: '0.9.10', kind: 'default-changed', text: {
    en: 'Changed: A switch that is on is green, as Apple draws it.',
    de: 'Geändert: Ein eingeschalteter Schalter ist grün, wie Apple ihn zeichnet.',
  } },
  { id: 'switch-off-for-you', version: '0.9.10', kind: 'default-changed', text: {
    en: 'Changed: After your tap on Switch Off, bleib brings the AI’s settings to the front, switches its memory off there while you watch and checks the switch. If bleib can’t, it points at the AI’s switch for you.',
    de: 'Geändert: Nach deinem Tipp auf „Ausschalten“ holt bleib die Seite der KI mit ihrem Gedächtnis nach vorn, schaltet es dort vor deinen Augen aus und prüft den Schalter. Klappt das nicht, zeigt bleib dir den Schalter der KI.',
  } },
  { id: 'turn-on-window', version: '0.9.10', kind: 'default-changed', text: {
    en: 'Changed: Turn On in a chat asks in a small bleib window before an AI you disconnected gets your memories again.',
    de: 'Geändert: „Einschalten“ in einem Chat fragt in einem kleinen bleib-Fenster, bevor eine getrennte KI wieder deine Erinnerungen bekommt.',
  } },
  { id: 'popup-secrets', version: '0.9.10', kind: 'default-changed', text: {
    en: 'Changed: The toolbar popup doesn’t save what looks like a password or key unless you choose Save Anyway.',
    de: 'Geändert: Das Popup in der Symbolleiste speichert nichts, was wie ein Passwort oder Schlüssel aussieht, außer du wählst „Trotzdem speichern“.',
  } },
  { id: 'any-memory-offered', version: '0.9.11', kind: 'default-changed', text: {
    en: 'Changed: Any memory whose words fit what you type can be offered, not only a few kinds, and the ask shows at most three.',
    de: 'Geändert: Jede Erinnerung, deren Worte zu deiner Eingabe passen, kann angeboten werden, nicht nur einige Arten, und die Frage zeigt höchstens drei.',
  } },
  { id: 'add-is-consent', version: '0.9.11', kind: 'default-changed', text: {
    en: 'Changed: Add puts an everyday detail in your message at once, with no extra window. A private detail asks every time in bleib’s black notice, and your own tap on Share is the yes.',
    de: 'Geändert: „Hinzufügen“ setzt ein alltägliches Detail sofort in deine Nachricht, ohne weiteres Fenster. Ein privates Detail fragt jedes Mal in bleibs schwarzer Mitteilung, und dein eigener Tipp auf „Teilen“ ist die Zustimmung.',
  } },
  { id: 'asked-group', version: '0.9.11', kind: 'default-changed', text: {
    en: 'Changed: An import lists what you once asked an AI in its own group, unticked, and keeps only private details Private.',
    de: 'Geändert: Ein Import zeigt, was du eine KI einmal gefragt hast, in einer eigenen Gruppe ohne Haken und hält nur private Details privat.',
  } },
  { id: 'import-run', version: '0.9.11', kind: 'default-changed', text: {
    en: 'Changed: Bring your memories sends bleib’s question to each AI for you and asks them all before the first reveal.',
    de: 'Geändert: „Erinnerungen mitnehmen“ schickt bleibs Frage selbst an jede KI und fragt alle, bevor die erste Übersicht kommt.',
  } },
  { id: 'select-delete', version: '0.9.11', kind: 'new', text: {
    en: 'New: Select several memories in Your bleib and delete them in one step, with one Undo. Search Your bleib searches in place at the chat.',
    de: 'Neu: Wähle in deinem bleib mehrere Erinnerungen aus und lösche sie in einem Schritt, mit einem Rückgängig. „In deinem bleib suchen“ sucht direkt im Chat.',
  } },
  { id: 'quiet-chat-feedback', version: '0.9.14', kind: 'default-changed', settings: 'settings/appearance', text: {
    en: 'Changed: Routine chat feedback is now quiet by default. Choose Quiet, Icon or Details in Appearance.',
    de: 'Geändert: Hinweise im Chat sind standardmäßig leise. Unter „Darstellung“ kannst du „Leise“, „Symbol“ oder „Details“ wählen.',
  } },
  { id: 'guided-import-hints', version: '0.10.0', kind: 'new', text: {
    en: 'New: Review what ChatGPT, Claude and Gemini remember, including the hints bleib uses to suggest a memory. Guesses start unticked.',
    de: 'Neu: Prüfe, was ChatGPT, Claude und Gemini über dich gespeichert haben, und sieh dir die Stichwörter für bleibs Vorschläge an. Bei Vermutungen ist das Häkchen zunächst aus.',
  } },
  { id: 'guided-import-draft-return', version: '0.10.0', kind: 'default-changed', text: {
    en: 'Changed: After an interruption, bleib brings back an unsent import question for you to send. When you finish, the tab returns to your earlier chat if there was one.',
    de: 'Geändert: Nach einer Unterbrechung stellt bleib die ungesendete Import-Anfrage wieder her. Du kannst sie dann abschicken. Wenn du fertig bist, kehrt der Tab zu deinem vorherigen Chat zurück, falls einer offen war.',
  } },
  { id: 'hybrid-recovery-kit', version: '0.10.0', kind: 'default-changed', settings: 'settings/backup', text: {
    en: 'Changed: bleib uses hybrid keys (ML-KEM-768 together with X25519). A bleib made by an older version can’t be opened. Start a new bleib and save its encrypted backup and recovery kit.',
    de: 'Geändert: bleib nutzt Hybridschlüssel (ML-KEM-768 zusammen mit X25519). Ein bleib aus einer älteren Version lässt sich nicht mehr öffnen. Lege ein neues an und sichere es mit einer verschlüsselten Sicherung und einem Wiederherstellungspaket.',
  } },
  { id: 'automatic-everyday-facts', version: '0.10.1', kind: 'default-changed', text: {
    en: 'Changed: bleib can now add your reply style and length, food preferences, home or work city, family members’ ages and cities, marital status, weekly availability, courses, loyalty programme membership, travel preferences and work tools automatically. It still asks about health, religion, names of people close to you and money. A street address or anything Private needs Share.',
    de: 'Geändert: bleib kann jetzt deinen bevorzugten Antwortstil und die gewünschte Antwortlänge, Essgewohnheiten, deinen Wohn- oder Arbeitsort auf Stadtebene, Alter und Wohnorte von Familienmitgliedern, deinen Familienstand, deine Verfügbarkeit im Wochenverlauf, Kurse, Mitgliedschaften in Bonusprogrammen, Reisevorlieben und Arbeitswerkzeuge von selbst hinzufügen. Bei Gesundheit, Religion, Namen von Menschen, die dir nahestehen, und Geld fragt bleib weiterhin. Eine Straßenadresse oder private Angaben brauchen deine Freigabe.',
  } },
];

const whatsNewKey = 'whatsNewV1';
export type WhatsNewState = { queue: string[]; seen: string[] };
type Area = Pick<chrome.storage.StorageArea, 'get' | 'set'>;

export function compareVersions(a: string, b: string) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] || 0) - (right[index] || 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export function readWhatsNew(value: unknown, registry = whatsNew): WhatsNewState {
  const known = new Set(registry.map(entry => entry.id));
  const ids = (list: unknown) => Array.isArray(list) ? [...new Set(list.filter(id => known.has(id)))] as string[] : [];
  const stored = value && typeof value === 'object' ? value as Partial<Record<keyof WhatsNewState, unknown>> : {};
  const seen = ids(stored.seen);
  return { queue: ids(stored.queue).filter(id => !seen.includes(id)), seen };
}

// A fresh install starts with today's defaults, so it has nothing to be told; an update queues each change
// newer than the version it came from, once.
export function afterInstall(state: WhatsNewState, reason: string, previous: string | undefined, current: string,
  registry = whatsNew): WhatsNewState {
  const released = registry.filter(entry => compareVersions(entry.version, current) <= 0);
  if (reason === 'install') return { queue: [], seen: [...new Set([...state.seen, ...released.map(entry => entry.id)])] };
  if (reason !== 'update' || !previous) return state;
  const fresh = released.filter(entry => compareVersions(entry.version, previous) > 0 &&
    !state.seen.includes(entry.id) && !state.queue.includes(entry.id));
  return { ...state, queue: [...state.queue, ...fresh.map(entry => entry.id)] };
}

export const nextTell = (state: WhatsNewState, registry = whatsNew) => registry.find(entry => entry.id === state.queue[0]);

export function dismissTell(state: WhatsNewState, id: string): WhatsNewState {
  return { queue: state.queue.filter(item => item !== id), seen: [...new Set([...state.seen, id])] };
}

// What's New in Settings: every change up to this version, newest first.
export const whatsNewList = (current: string, registry = whatsNew) =>
  registry.filter(entry => compareVersions(entry.version, current) <= 0).sort((a, b) => compareVersions(b.version, a.version));

export async function recordInstall(reason: string, previous: string | undefined, current: string, area: Area = chrome.storage.local) {
  const state = readWhatsNew((await area.get(whatsNewKey))[whatsNewKey]);
  await area.set({ [whatsNewKey]: afterInstall(state, reason, previous, current) });
}

export async function whatsNewReply(message: Record<string, unknown>, current: string, area: Area = chrome.storage.local): Promise<Reply> {
  const state = readWhatsNew((await area.get(whatsNewKey))[whatsNewKey]);
  switch (message.action) {
    case 'whats-new': {
      const entry = nextTell(state);
      return entry ? { state: 'ready', value: entry } : reply('quiet');
    }
    case 'whats-new-dismiss':
      if (typeof message.id !== 'string' || !whatsNew.some(entry => entry.id === message.id)) return reply('invalid');
      await area.set({ [whatsNewKey]: dismissTell(state, message.id) });
      return reply('updated');
    case 'whats-new-list': return { state: 'ready', value: whatsNewList(current) };
    default: return reply('denied');
  }
}
