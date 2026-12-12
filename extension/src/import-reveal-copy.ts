// The words of the reveal that ends every import from an AI (founder, 28 Nov): what that AI kept, counted, and the one
// next step. Pure, so the unit tests read every singular, plural and zero in both languages.
type Language = 'en' | 'de';
type Group = 'about' | 'preferences' | 'memories' | 'asked';

const words = (language: Language, en: string, de: string) => language === 'de' ? de : en;
const counted = (language: Language, count: number, one: string, many: string) =>
  `${new Intl.NumberFormat(language).format(count)} ${count === 1 ? one : many}`;

// “Claude’s”, and a name that already ends in s takes the apostrophe alone.
export const possessive = (name: string) => /s$/iu.test(name) ? `${name}’` : `${name}’s`;

export const revealTitle = (language: Language, name: string) =>
  words(language, `This is what ${name} kept about you.`, `Das hat ${name} über dich gespeichert.`);

// “47 memories, 12 preferences”; a part that is zero is left out. The count describes everything the AI kept, and what
// bleib already had is said after it: “3 memories · 2 already in your bleib”.
export function revealCount(language: Language, memories: number, preferences: number, already = 0) {
  const kept = [
    memories ? counted(language, memories, words(language, 'memory', 'Erinnerung'), words(language, 'memories', 'Erinnerungen')) : '',
    preferences ? counted(language, preferences, words(language, 'preference', 'Vorliebe'), words(language, 'preferences', 'Vorlieben')) : '',
  ].filter(Boolean).join(', ');
  return already ? `${kept} · ${counted(language, already, alreadyLabel(language), alreadyLabel(language))}` : kept;
}

// The figure supplies the total; its caption names the kinds without repeating numbers.
export function revealCaption(language: Language, memories: number, preferences: number, already = 0) {
  const kinds = [
    memories ? words(language, memories === 1 ? 'memory' : 'memories', memories === 1 ? 'Erinnerung' : 'Erinnerungen') : '',
    preferences ? words(language, preferences === 1 ? 'preference' : 'preferences', preferences === 1 ? 'Vorliebe' : 'Vorlieben') : '',
  ].filter(Boolean).join(', ');
  const known = already && (already < memories + preferences
    ? words(language, 'some already in your bleib', 'teilweise schon in deinem bleib')
    : words(language, 'already in your bleib', 'schon in deinem bleib'));
  return [kinds, known].filter(Boolean).join(' · ');
}

const alreadyLabel = (language: Language) => words(language, 'already in your bleib', 'schon in deinem bleib');
// The quiet pill on a row the AI kept that bleib already had.
export const alreadyPill = (language: Language) => words(language, 'Already in your bleib', 'Schon in deinem bleib');
// The quiet pill on a row the AI kept that the person left unticked in the review.
export const leftPill = (language: Language) => words(language, 'Not kept', 'Nicht behalten');

// The founder's line when everything the AI kept is now in bleib ("Now they're yours."); when a line went
// unread or a row was left out, it says only what is true: the ones you kept are yours.
// With nothing ticked it says what to do instead of claiming anything is kept.
export const revealLine = (language: Language, complete = true, none = false) => none
  ? words(language, 'Tick what you want to keep.', 'Hak an, was du behalten möchtest.')
  : complete
    ? words(language, 'Now they’re yours.', 'Jetzt gehören sie dir.')
    : words(language, 'Now the ones you kept are yours.', 'Jetzt gehören dir die, die du behalten hast.');

// The reveal's leading choice keeps that AI's memory as it is, and says whose it is.
export const keepMemoryOn = (language: Language, name: string) =>
  words(language, `Leave ${possessive(name)} Memory On`, `Gedächtnis von ${name} anlassen`);

// The quiet line under the founder's line when bleib itself left lines out for safety: the line
// keeps "all", and this says what bleib held back, with Show beside it.
export function heldBackLine(language: Language, secrets: number, instructions: number) {
  const parts = [
    secrets ? counted(language, secrets, words(language, 'secret', 'Geheimnis'), words(language, 'secrets', 'Geheimnisse')) : '',
    instructions ? counted(language, instructions, words(language, 'instruction', 'Anweisung'), words(language, 'instructions', 'Anweisungen')) : '',
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ')} ${words(language, 'left out', 'weggelassen')}` : '';
}

// The closing line as the reveal sets it, one sentence per line; the words are revealLine's, unchanged.
export const revealSentences = (line: string) => line.split(/(?<=\.) /u);

// The lines bleib couldn't read, one quiet click away from the line that says not everything came over.
export const unreadToggle = (language: Language, count: number, shown: boolean) => count === 1
  ? shown ? words(language, 'Hide Unread Line', 'Ungelesene Zeile ausblenden') : words(language, 'Show Unread Line', 'Ungelesene Zeile anzeigen')
  : shown ? words(language, 'Hide Unread Lines', 'Ungelesene Zeilen ausblenden') : words(language, 'Show Unread Lines', 'Ungelesene Zeilen anzeigen');
export const unreadHeading = (language: Language) => words(language, 'Lines bleib couldn’t read', 'Zeilen, die bleib nicht lesen konnte');

// The one command that opens an AI's Memory settings with bleib's memory guide, named the same everywhere.
export const switchOffMemory = (language: Language, name: string) =>
  words(language, `Switch Off ${possessive(name)} Memory`, `Gedächtnis von ${name} ausschalten`);

// The same button while bleib switches it off: dimmed and busy, it still names whose memory.
export const switchingOffMemory = (language: Language, name: string) =>
  words(language, `Switching Off ${possessive(name)} Memory…`, `Gedächtnis von ${name} wird ausgeschaltet …`);

// The review's groups, in its order; the reveal lists what was kept under the same headings.
export const importGroupOrder: readonly Group[] = ['about', 'preferences', 'memories', 'asked'];
export const importGroupLabel = (language: Language, group: Group, name = 'ChatGPT') => ({
  about: words(language, 'About you', 'Über dich'),
  preferences: words(language, 'How AIs should answer', 'Wie KIs antworten sollen'),
  memories: words(language, 'Memories', 'Erinnerungen'),
  // ChatGPT keeps "I have asked about …" as chat history: its own group, unticked.
  asked: words(language, `Things you asked ${name} about`, `Was du ${name} gefragt hast`),
})[group];
// Under the past questions: why they wait unticked, in one line.
export const askedNote = (language: Language) =>
  words(language, 'Past questions, rarely useful as context. Tick any you want to keep.', 'Frühere Fragen, als Kontext selten nützlich. Hak an, was du behalten möchtest.');

// A password or key bleib left out is shown with its middle hidden, so the reveal never prints it.
export function maskSecret(text: string) {
  return text.replace(/[^\s"“”'‘’,;:()]{6,}/gu, word => /\p{L}/u.test(word) && (/\d/u.test(word) || word.length >= 20)
    ? `${word.slice(0, Math.min(8, Math.floor(word.length / 2)))}••••${word.slice(-3)}` : word);
}

// Gemini answers with what its location setting tells it ("I am currently (located) in …"): that is where the person is,
// not something Gemini remembered, so the reveal files it under Places and says where it came from.
const locationSetting = /^(?:I am|I'm|I’m) (?:currently (?:located )?in|located in)\b|^(?:Ich bin|Ich befinde mich) (?:derzeit|gerade|aktuell) in\b|^Mein (?:aktueller )?Standort\b/iu;
export const fromLocationSetting = (site: string, content: string) => site === 'gemini' && locationSetting.test(content.trim());
export const locationSettingNote = (language: Language, name: string) =>
  words(language, `From ${possessive(name)} location setting`, `Aus der Standorteinstellung von ${name}`);
