import { day, tipActionPerformed, type TipContent, type TipRule } from './ui/tips';
import { providers, sites, type Site } from './providers';
import { addKeyLabel } from './lock-keys';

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
  // A developer: three drafts in the AIs that look like code. Connecting an app retires it.
  { id: 'connect-app', surface: 'library', after: { 'chat-code': 3 }, invalidatedBy: ['app-connected'] },
  { id: 'first-visit-review', surface: 'review', after: { 'visit-review': 1 } },
  { id: 'first-visit-activity', surface: 'activity', after: { 'visit-activity': 1 } },
  { id: 'protect', surface: 'popup', maxDisplays: Infinity, cooldown: 0, reminder: true },
  // Until an AI is allowed, the popup teaches Use bleib with an AI with a tip; the row keeps its place (loop 2 P2-6).
  { id: 'popup-chat-access', surface: 'popup', maxDisplays: 3 },
  { id: 'connect-app', surface: 'popup', after: { 'chat-code': 3 }, invalidatedBy: ['app-connected'] },
  // Chat: taught the first time each moment happens there, at bleib's own control. Protection is paced by the
  // background (decision 12: at most one automatic offer a day), so it outranks the moment it rides on. Using one kind
  // of ask retires only that ask's tip (`add-ask-used`, `warning-used`, …), as TipKit invalidates one tip per action.
  { id: 'protect', surface: 'chat', maxDisplays: Infinity, cooldown: 0, reminder: true },
  { id: 'first-warning', surface: 'chat', after: { 'draft-warning': 1 }, invalidatedBy: ['draft-replaced', 'warning-used'], cooldown: 0 },
  // Always add is offered after two confirmed one-time adds of a kind (decision 9); its first offer is taught.
  { id: 'always-add', surface: 'chat', after: { 'always-add-offered': 1 }, invalidatedBy: ['always-add-chosen', 'always-used'], cooldown: 0 },
  // The first ask's tip goes on first use of the ask: Add, a pill's × or Escape.
  { id: 'first-card', surface: 'chat', after: { 'chat-ask-shown': 1 }, invalidatedBy: ['chat-added', 'add-ask-used'], cooldown: 0 },
  { id: 'first-automatic', surface: 'chat', after: { 'chat-automatic': 1 }, cooldown: 0 },
  { id: 'first-save-ask', surface: 'chat', after: { 'save-ask-shown': 1 }, invalidatedBy: ['save-ask-used'], cooldown: 0 },
  { id: 'everyday-save-ask', surface: 'chat', after: { 'everyday-save-ask-shown': 1 }, invalidatedBy: ['save-ask-used'], cooldown: 0 },
  { id: 'first-saved', surface: 'chat', after: { 'chat-saved': 1 }, cooldown: 0 },
  { id: 'working-rule', surface: 'chat', after: { 'rule-offered': 1 }, invalidatedBy: ['rule-saved', 'rule-ask-used'], cooldown: 0 },
  // Gentle nudges wait for the day's cooldown: manual fill after a few visits, an AI not yet imported after days of use.
  { id: 'use-from-bleib', surface: 'chat', after: { 'chat-visit': 3 }, invalidatedBy: ['manual-fill'] },
  ...sites.map(site => ({ id: importTip(site), surface: 'chat' as const, after: { [visitEvent(site)]: 5, imported: 1 },
    ageDays: { [visitEvent(site)]: 3 }, invalidatedBy: [importedEvent(site)] })),
];

export function visitEvent(site: Site) { return 'visit-' + site; }
export function importedEvent(site: Site) { return 'imported-' + site; }
export function importTip(site: Site) { return 'import-' + site; }
// Importing from an AI retires that AI's import nudge; any import unlocks the nudges for the others.
export function recordImported(name: string) {
  const site = sites.find(item => providers[item].name === name);
  return Promise.all(['imported', ...(site ? [importedEvent(site)] : [])].map(event => tipActionPerformed(event)));
}

export const chatTipIds = [...new Set(tipRules.filter(rule => rule.surface === 'chat').map(rule => rule.id))];

// A first session would otherwise carry a tip on almost every moment (design loop 4 P2-8). TipKit caps how often tips
// show, so one chat session presents at most one teaching tip. The first ask's tip, the secret warning's tip and
// protection (paced by the background, decision 12) are exempt: they explain something before it matters.
const sessionExempt = new Set(['first-card', 'first-warning', 'protect']);
export const countsTowardSessionCap = (id: string) => chatTipIds.includes(id) && !sessionExempt.has(id);

// Parameters that hold back every capped chat tip once one has shown in this chat session.
export function chatSessionTips(shownThisSession: boolean): Record<string, boolean> {
  return shownThisSession ? Object.fromEntries(chatTipIds.filter(countsTowardSessionCap).map(id => [id, false])) : {};
}

// Parameters that let only the named chat tips show, so one moment never presents another moment's tip.
export function onlyTips(...ids: string[]) {
  return Object.fromEntries(chatTipIds.map(id => [id, ids.includes(id)]));
}

export const tipCooldown = day;

type Language = 'en' | 'de';
type Actions = Partial<Record<string, () => void | Promise<void>>>;

export function tipContents(language: Language, actions: Actions = {}, options: { passphrase?: boolean; shortcut?: string; fillShortcut?: string } = {}) {
  const de = language === 'de';
  const t = (en: string, german: string) => de ? german : en;
  const close = t('Close tip', 'Tipp schließen');
  const action = (id: string, label: string) => actions[id] ? { label, run: actions[id]! } : undefined;
  const contents: Record<string, Omit<TipContent, 'close'>> = {
    'chat-access': { title: t('Use bleib in your AIs', 'Nutze bleib in deinen KIs'),
      message: t('Choose the AIs where bleib can check your drafts.', 'Wähl die KIs, in denen bleib deine Entwürfe prüfen darf.'),
      action: action('chat-access', t('Choose AIs', 'KIs auswählen')) },
    // The popup's row Use bleib with an AI is the way in, so this tip points at it and carries no button of its own: one
    // action is never offered twice (loop 3 P2-4).
    'popup-chat-access': { title: t('Use bleib in your AIs', 'Nutze bleib in deinen KIs'),
      message: t('Choose Use bleib with an AI to pick the AIs where bleib can check your drafts.',
        'Wähl „bleib mit einer KI nutzen“, um die KIs festzulegen, in denen bleib deine Entwürfe prüfen darf.') },
    'passkey-domain': { title: t('Move your passkey to bleib.dev', 'Passkey zu bleib.dev verschieben'),
      message: t('So your password manager can offer it on every device.', 'Damit dein Passwortmanager ihn auf jedem Gerät anbietet.'),
      action: action('passkey-domain', t('Move Passkey', 'Passkey verschieben')) },
    protect: { title: t('Protect your bleib', 'Dein bleib schützen'),
      message: options.passphrase
        ? t('The recovery kit gets you back in if you forget your passphrase.', 'Mit dem Wiederherstellungspaket kommst du wieder rein, falls du deine Passphrase vergisst.')
        : t('The recovery kit gets you back in if you lose your passkey.', 'Mit dem Wiederherstellungspaket kommst du wieder rein, falls du deinen Passkey verlierst.'),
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
      message: t('Anything bleib wasn’t sure about waits here for you.', 'Alles, bei dem bleib unsicher war, wartet hier auf dich.') },
    'first-visit-activity': { title: t('Every share has a receipt', 'Jede Weitergabe hat einen Beleg'),
      message: t('See what each AI got, and when.', 'Sieh, was jede KI bekommen hat und wann.') },
    'first-card': { title: t('Add it to your message', 'Füg es deiner Nachricht hinzu'),
      // Promise audit X05: the site can read its own composer, so a tip never says nothing leaves before Send.
      message: t('Remove any detail you don’t want. Once it’s in the box, the site can read it, even before you press Send.',
        'Nimm raus, was nicht mit soll. Sobald es im Feld steht, kann die Seite es lesen, auch vor dem Senden.') },
    'first-automatic': { title: t('Added for you', 'Für dich hinzugefügt'),
      message: t('You chose Always add for these, in this account only. Remove any you don’t want here.',
        'Für diese hast du Immer hinzufügen gewählt, nur in diesem Konto. Nimm raus, was hier nicht mit soll.') },
    'first-saved': { title: t('Saved means yours', 'Gespeichert heißt: deins'),
      message: t('Remove a detail to take it back out of your bleib.', 'Nimmst du eine Angabe raus, ist sie wieder aus deinem bleib.') },
    'first-warning': { title: t('bleib checks before you send', 'bleib prüft vor dem Senden'),
      message: t('Replace puts a placeholder in your draft. The site can read your message as soon as it’s in the box, even before you press Send.',
        'Ersetzen setzt einen Platzhalter in deinen Entwurf. Die Seite kann deine Nachricht lesen, sobald sie im Feld steht, auch vor dem Senden.') },
    'always-add': { title: t('Always add, if you like', 'Immer hinzufügen, wenn du magst'),
      message: t('bleib then adds these for you in this account, without asking. You can switch it off any time.',
        'Dann fügt bleib sie in diesem Konto ohne Nachfrage für dich hinzu. Du kannst das jederzeit ausschalten.'),
      action: action('sharing-defaults', t('Sharing Defaults', 'Voreinstellungen zum Teilen')) },
    'first-save-ask': { title: t('Private things ask first', 'Privates fragt zuerst'),
      message: t('Save keeps it in your bleib, where only you can open it.', 'Speichern legt es in dein bleib. Nur du kannst es öffnen.') },
    'everyday-save-ask': { title: t('bleib asks once', 'bleib fragt einmal'),
      message: t('After this, bleib keeps everyday things you tell your AI by itself. Each one has Undo.',
        'Danach behält bleib Alltägliches, das du deiner KI sagst, von selbst. Jedes lässt sich rückgängig machen.') },
    'working-rule': { title: t('Say it once', 'Einmal sagen reicht'),
      message: t('A rule goes to every AI you use, when it fits. You can change it any time.',
        'Eine Regel bekommt jede KI, die du nutzt, wenn sie passt. Du kannst sie jederzeit ändern.'),
      action: action('working-rules', t('Working Rules', 'Arbeitsregeln')) },
    'use-from-bleib': { title: addFromBleib(language),
      message: t(`Choose what this AI should know. Or press ${options.fillShortcut ?? addKeyLabel(language)}.`,
        `Wähl, was diese KI wissen soll. Oder drück ${options.fillShortcut ?? addKeyLabel(language)}.`) },
    'connect-app': { title: t('Use bleib in your coding tools', 'Nutze bleib in deinen Coding-Tools'),
      message: t('Connect Claude Code, Cursor or Codex, and they follow your rules too.',
        'Verbinde Claude Code, Cursor oder Codex, dann halten auch sie sich an deine Regeln.'),
      action: action('connect-app', t('Connect an App', 'App verbinden')) },
    ...Object.fromEntries(sites.map(site => {
      const name = providers[site].name;
      return [importTip(site), { title: t(`Bring what ${name} knows`, `Hol, was ${name} weiß`),
        message: t('Import it once, and every AI you use can have it.', 'Einmal importieren, dann hat es jede KI, die du nutzt.'),
        action: action(importTip(site), t(`Import from ${name}`, `Aus ${name} importieren`)) }];
    })),
  };
  return Object.fromEntries(Object.entries(contents).map(([id, content]) => [id, { ...content, close }])) as Record<string, TipContent>;
}

// The Alt+Shift+U command has one name wherever it shows: its tip, Keyboard Shortcuts and the browser's shortcut page
// (build.mjs writes the same words into the manifest's messages).
export function addFromBleib(language: Language) {
  return language === 'de' ? 'Aus bleib einfügen' : 'Add from bleib';
}

export function protectionTitle(language: Language) {
  return language === 'de' ? 'Dein bleib schützen' : 'Protect your bleib';
}

export function shortcutLabel() {
  return /Mac|iPhone|iPad/u.test(navigator.platform) ? '⌘N' : 'Ctrl+N';
}
