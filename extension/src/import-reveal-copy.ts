// The words of the reveal that ends every import from an AI (founder, 28 Nov): what that AI kept, counted, and the one
// next step. Pure, so the unit tests read every singular, plural and zero in both languages.
type Language = 'en' | 'de';
type Group = 'about' | 'preferences' | 'memories';

const words = (language: Language, en: string, de: string) => language === 'de' ? de : en;
const counted = (language: Language, count: number, one: string, many: string) =>
  `${new Intl.NumberFormat(language).format(count)} ${count === 1 ? one : many}`;

// “Claude’s”, and a name that already ends in s takes the apostrophe alone.
export const possessive = (name: string) => /s$/iu.test(name) ? `${name}’` : `${name}’s`;

export const revealTitle = (language: Language, name: string) =>
  words(language, `This is what ${name} kept about you.`, `Das hat ${name} über dich gespeichert.`);

// “47 memories, 12 preferences”; a part that is zero is left out.
export function revealCount(language: Language, memories: number, preferences: number) {
  return [
    memories ? counted(language, memories, words(language, 'memory', 'Erinnerung'), words(language, 'memories', 'Erinnerungen')) : '',
    preferences ? counted(language, preferences, words(language, 'preference', 'Vorliebe'), words(language, 'preferences', 'Vorlieben')) : '',
  ].filter(Boolean).join(', ');
}

export const revealLine = (language: Language, name: string) =>
  words(language, `Now you see what ${name} owns of yours. Now you own it all.`, `Jetzt siehst du, was ${name} von dir hat. Jetzt gehört alles dir.`);

// The one command that opens an AI's Memory settings with bleib's memory guide, named the same everywhere.
export const switchOffMemory = (language: Language, name: string) =>
  words(language, `Switch Off ${possessive(name)} Memory`, `Gedächtnis von ${name} ausschalten`);

// The review's groups, in its order; the reveal lists what was kept under the same headings.
export const importGroupOrder: readonly Group[] = ['about', 'preferences', 'memories'];
export const importGroupLabel = (language: Language, group: Group) => ({
  about: words(language, 'About you', 'Über dich'),
  preferences: words(language, 'How AIs should answer', 'Wie KIs antworten sollen'),
  memories: words(language, 'Memories', 'Erinnerungen'),
})[group];
