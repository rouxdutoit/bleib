import { day, type TipContent, type TipRule } from './ui/tips';

// Every tip bleib shows, in priority order per surface. Events are counted locally.
export const tipRules: TipRule[] = [
  // Library: the person's own memories. Chat access comes first: without it bleib does nothing in the AIs.
  { id: 'chat-access', surface: 'library', cooldown: 0 },
  // The move is offered right after unlocking with a pilot passkey (decision 13), whatever else the library taught that day.
  { id: 'passkey-domain', surface: 'library', maxDisplays: 3, cooldown: 0 },
  // The background decides when protection is due (decision 12), so this rule only adds the one-at-a-time lock.
  { id: 'protect', surface: 'library', maxDisplays: Infinity, cooldown: 0, reminder: true },
  { id: 'answers', surface: 'library' },
  { id: 'try-chat', surface: 'library' },
  { id: 'shortcut', surface: 'library', after: { 'manual-add': 3 }, invalidatedBy: ['shortcut-used'] },
  { id: 'first-visit-review', surface: 'review', after: { 'visit-review': 1 } },
  { id: 'first-visit-activity', surface: 'activity', after: { 'visit-activity': 1 } },
  { id: 'protect', surface: 'popup', maxDisplays: Infinity, cooldown: 0, reminder: true },
  // Chat: taught the first time each moment happens there.
  { id: 'first-card', surface: 'chat', after: { 'chat-ask-shown': 1 }, cooldown: 0 },
  { id: 'first-automatic', surface: 'chat', after: { 'chat-automatic': 1 }, cooldown: 0 },
  { id: 'first-saved', surface: 'chat', after: { 'chat-saved': 1 }, cooldown: 0 },
];

export const tipCooldown = day;

type Language = 'en' | 'de';
type Actions = Partial<Record<string, () => void | Promise<void>>>;

export function tipContents(language: Language, actions: Actions = {}, options: { passphrase?: boolean; shortcut?: string } = {}) {
  const de = language === 'de';
  const t = (en: string, german: string) => de ? german : en;
  const close = t('Close tip', 'Tipp schließen');
  const action = (id: string, label: string) => actions[id] ? { label, run: actions[id]! } : undefined;
  const contents: Record<string, Omit<TipContent, 'close'>> = {
    'chat-access': { title: t('Use bleib in your AIs', 'Nutze bleib in deinen KIs'),
      message: t('Choose the AIs where bleib can check your drafts.', 'Wähl die KIs, in denen bleib deine Entwürfe prüfen darf.'),
      action: action('chat-access', t('Choose AIs', 'KIs auswählen')) },
    'passkey-domain': { title: t('Move your passkey to bleib.dev', 'Passkey zu bleib.dev verschieben'),
      message: t('So your password manager can offer it on every device.', 'Damit dein Passwortmanager ihn auf jedem Gerät anbietet.'),
      action: action('passkey-domain', t('Move Passkey', 'Passkey verschieben')) },
    protect: { title: t('Protect your bleib', 'Dein bleib schützen'),
      message: options.passphrase
        ? t('The recovery kit gets you back in if you forget your passphrase.', 'Mit dem Paket kommst du wieder rein, falls du deine Passphrase vergisst.')
        : t('The recovery kit gets you back in if you lose your passkey.', 'Mit dem Paket kommst du wieder rein, falls du deinen Passkey verlierst.'),
      action: action('protect', t('Set Up Protection', 'Schutz einrichten')) },
    answers: { title: t('How do you like answers?', 'Wie magst du Antworten?'),
      message: t('Tell bleib once, and every AI gets it right.', 'Sag es bleib einmal, und jede KI macht es richtig.'),
      action: action('answers', t('Choose', 'Auswählen')) },
    'try-chat': { title: t('Try it in a chat', 'Probier es im Chat'),
      message: t('Ask an AI about something you saved.', 'Frag eine KI nach etwas, das du gespeichert hast.'),
      action: action('try-chat', t('Choose an AI', 'KI auswählen')) },
    shortcut: { title: t('Add faster', 'Schneller hinzufügen'),
      message: t(`Press ${options.shortcut ?? 'Ctrl+N'} for a new memory.`, `Drück ${options.shortcut ?? 'Strg+N'} für eine neue Erinnerung.`) },
    'first-visit-review': { title: t('Keep what’s right', 'Behalte, was stimmt'),
      message: t('Imports and anything bleib wasn’t sure about wait here for you.', 'Importe und alles, bei dem bleib unsicher war, warten hier auf dich.') },
    'first-visit-activity': { title: t('Every share has a receipt', 'Jede Weitergabe hat einen Beleg'),
      message: t('See what each AI got, and when.', 'Sieh, was jede KI bekommen hat und wann.') },
    'first-card': { title: t('Add puts it in your message', 'Hinzufügen setzt es in deine Nachricht'),
      message: t('× leaves a detail out. Nothing is sent until you press Send.', '× lässt eine Angabe weg. Gesendet wird erst, wenn du auf Senden drückst.') },
    'first-automatic': { title: t('Added for you', 'Für dich hinzugefügt'),
      message: t('You chose Always add for these, in this account only. × takes one back out.',
        'Für diese hast du Immer hinzufügen gewählt, nur in diesem Konto. Mit × nimmst du eine wieder heraus.') },
    'first-saved': { title: t('Saved means yours', 'Gespeichert heißt: deins'),
      message: t('× on a detail takes it back out of your bleib.', '× bei einer Angabe nimmt sie wieder aus deinem bleib.') },
  };
  return Object.fromEntries(Object.entries(contents).map(([id, content]) => [id, { ...content, close }])) as Record<string, TipContent>;
}

export function protectionTitle(language: Language) {
  return language === 'de' ? 'Dein bleib schützen' : 'Protect your bleib';
}

export function shortcutLabel() {
  return /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘N' : 'Ctrl+N';
}
