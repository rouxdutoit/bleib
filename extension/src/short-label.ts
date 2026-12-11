import { isSlot, type Slot } from '../../wallet/src/slots';
import { kinds, type Kind } from '../../wallet/src/domain';
import { everydayFact } from '../../wallet/src/everyday-facts';
import { memoryCategory } from '../../wallet/src/memory-assistance';
import { knownFactLabel } from './fact-labels';
import { kindLabels, kindSymbol } from './owner-copy';
import type { SymbolName } from './ui/icons';

export type ShortLabel = { text: string; symbol: SymbolName };
type Language = 'en' | 'de';

// The pill for one memory, derived on this device: "Berlin", "Product designer", "Gangplatz", "Zug", "Sam · Partner".
// The ask, Save to bleib?, the Saved tell, Use from bleib and receipts all name a memory with this
// one naming rule. The preview keeps the full sentence.

// The wallet may hand over a projected fact ("travelling by train", "einen Gangplatz"); the everyday forms are whole
// sentences, so the usual opening is put back before matching.
const openings = ['', 'i prefer ', 'i like ', 'ich bevorzuge ', 'ich mag '];
// Also with whom and since when: "I live with my partner in Lisbon", "I just moved to Hamburg", "Ich bin gerade nach Hamburg gezogen".
const residence = /^(?:i (?:(?:now |currently )?live (?:with [\p{L} ]{2,30}? )?in|(?:just |recently )?moved to|(?:have|['’]ve) (?:just |recently )?moved to|am based in|['’]m based in)|ich (?:wohne|lebe) (?:jetzt |seit kurzem |inzwischen )?(?:mit [\p{L} ]{2,30}? )?in|ich bin (?:gerade |kürzlich |neulich |vor kurzem |jetzt )?nach) (\p{L}[\p{L}'’ -]{1,40}?)(?: gezogen)?$/iu;
const role = /^(?:i (?:work as|am|['’]m) an? |i work as |ich (?:arbeite als|bin) )(\p{L}[\p{L}-]*(?: \p{L}[\p{L}-]*){0,2})$/iu;
// Who the person is to them stays in the pill, in the reader's language: "Mia · Sister" / "Mia · Schwester".
const relations: Readonly<Record<string, readonly [string, string]>> = {
  partner: ['Partner', 'Partner'], partnerin: ['Partner', 'Partnerin'], wife: ['Wife', 'Frau'], frau: ['Wife', 'Frau'],
  husband: ['Husband', 'Mann'], mann: ['Husband', 'Mann'], girlfriend: ['Girlfriend', 'Freundin'], freundin: ['Girlfriend', 'Freundin'],
  boyfriend: ['Boyfriend', 'Freund'], freund: ['Boyfriend', 'Freund'], daughter: ['Daughter', 'Tochter'], tochter: ['Daughter', 'Tochter'],
  son: ['Son', 'Sohn'], sohn: ['Son', 'Sohn'], mother: ['Mother', 'Mutter'], mutter: ['Mother', 'Mutter'], mum: ['Mum', 'Mama'],
  mom: ['Mom', 'Mama'], mama: ['Mum', 'Mama'], father: ['Father', 'Vater'], vater: ['Father', 'Vater'], dad: ['Dad', 'Papa'],
  papa: ['Dad', 'Papa'], sister: ['Sister', 'Schwester'], schwester: ['Sister', 'Schwester'], brother: ['Brother', 'Bruder'],
  bruder: ['Brother', 'Bruder'],
};
const relation = `(${Object.keys(relations).sort((a, b) => b.length - a.length).join('|')})`;
const person = new RegExp(`^(?:my|mein(?:e|er)?) ${relation}(?:['’]s name)? (?:is called|is named|is|heißt|ist) (\\p{Lu}\\p{Ll}{1,19})$`, 'iu');
const condition = /^(?:i have|ich habe) (\p{L}[\p{L}-]*(?: \p{L}[\p{L}-]*)?)$/iu;
// A like reads as its object, as the site shows "Aisle seat": "I love anchovies" becomes "Anchovies". A dislike
// falls back to its category, so nothing is turned around.
const like = /^(?:i (?:really )?(?:like|love|enjoy|prefer)|ich (?:mag|liebe|esse gern|bevorzuge)) (?!(?:kein\p{L}*|nicht|no|not|nothing) )((?:[\p{L}-]+ ?){1,3})$/iu;

// What someone trains for and whom they cook for read as the thing itself, beside "Vegetarian":
// "I am training for a 10k run" is "10k run", "I cook for two most weeknights" is "Cooks for two", as "I cook for two." already reads.
const seasonalTraining = /^(?:i(?: am|['’]m) training for (?:a |my )?|ich trainiere für (?:einen |meinen )?)(10k(?: run)?|10[- ]?km(?:[- ]Lauf)?)(?: in(?: the)? | im )(spring|summer|autumn|fall|winter|frühling|sommer|herbst)$/iu;
const seasons: Record<string, readonly [string, string]> = {
  spring: ['spring', 'Frühling'], frühling: ['spring', 'Frühling'],
  summer: ['summer', 'Sommer'], sommer: ['summer', 'Sommer'],
  autumn: ['autumn', 'Herbst'], fall: ['autumn', 'Herbst'], herbst: ['autumn', 'Herbst'], winter: ['winter', 'Winter'],
};
const training = /^(?:i(?: am|['’]m) (?:currently |now )?training for|ich trainiere (?:gerade |jetzt )?für) (?:a |an |the |my (?:first |next )?|einen |eine |den |meinen (?:ersten |nächsten )?)?(\p{L}?[\p{L}\p{N}-]+(?: (?:run|race))?)$/iu;
const servings = /^(?:i (?:usually |mostly |often )?cook for|ich koche (?:meistens |oft |normalerweise )?für) (\p{L}+|\d+)(?: (?:people|personen|most (?:weeknights|days|evenings)|(?:at|on) weeknights|unter der woche|meistens))*$/iu;
// A trip and how answers should read, which real imports state as whole sentences (0.9.11 real-site run): "I'm planning
// a trip to Japan in October" is "Trip to Japan · October", "I prefer short answers with bullet points" is "Short
// bulleted answers".
const trip = /^(?:i(?: am|['’]m) (?:currently |now )?(?:planning|going on|taking|booking) (?:a |an |my )?(?:trip|holiday|vacation|journey) to|ich plane (?:eine |meine |einen )?(?:reise|urlaub|trip) nach) (\p{L}[\p{L}-]*(?: \p{L}[\p{L}-]*)?)(?: (?:in|im) (\p{L}+))?$/iu;
const answers = /^(?:i (?:prefer|like|want)|ich (?:bevorzuge|mag|möchte)) (short|brief|concise|long|detailed|kurze|knappe|lange|ausführliche) (?:answers|replies|antworten)(?: (?:with|in) (?:bullet points|bullets|lists)| (?:mit|in) (?:stichpunkten|aufzählungen|listen))?$/iu;
const answerLabels = { short: [['Short answers', 'Kurze Antworten'], ['Short bulleted answers', 'Kurze Stichpunkte']],
  long: [['Long answers', 'Lange Antworten'], ['Long bulleted answers', 'Lange Stichpunkte']] } as const;
// Only these explicit weekly exceptions have this meaning; another fish, frequency or qualification keeps its words.
const mostlyVegetarian = /^(?:i eat fish once a week, otherwise vegetarian|i am mostly vegetarian; i eat fish once a week|ich esse einmal pro woche fisch, (?:sonst|ansonsten) vegetarisch|ich esse überwiegend vegetarisch; einmal pro woche esse ich fisch)$/iu;
const dentistVisit = /^(?:my dentist (?:visit|appointment) (?:was )?moved to|mein zahnarzttermin wurde auf) \p{L}+(?: verschoben)?$/iu;
const jasmineTea = /^(?:my (?:preferred|favou?rite) tea is jasmine(?: tea)?|mein lieblingstee ist jasmintee)$/iu;
const isKind = (kind: string | undefined): kind is Kind => (kinds as readonly string[]).includes(kind ?? '');
// The same symbols the wallet's closed facts use: a cup for a drink, the Preferences slider for how answers read.
const slotSymbols: Partial<Record<string, SymbolName>> = { 'food.drink': 'local_cafe', 'format.length': 'tune', 'format.language': 'tune' };
const capitalized = (text: string, language: Language) => text.charAt(0).toLocaleUpperCase(language) + text.slice(1);

function everydayLabel(statement: string, language: Language): ShortLabel | undefined {
  for (const opening of openings) {
    const fact = everydayFact(opening + statement);
    if (fact) return { text: fact.label[language === 'de' ? 1 : 0], symbol: slotSymbols[fact.slot] ?? kindSymbol(memoryCategory({ kind: 'preferences', title: '', slot: fact.slot })) };
  }
}

function sentenceLabel(statement: string, kind: string | undefined, language: Language): ShortLabel | undefined {
  if ((kind === 'private' || kind === 'health' || kind === 'schedule') && dentistVisit.test(statement)) {
    return { text: language === 'de' ? 'Zahnarzttermin' : 'Dentist visit', symbol: kindSymbol(kind) };
  }
  if (kind === 'preferences' && jasmineTea.test(statement)) {
    return { text: language === 'de' ? 'Jasmintee' : 'Jasmine tea', symbol: 'restaurant' };
  }
  const place = residence.exec(statement)?.[1];
  if (place) return { text: capitalized(place, language), symbol: 'location_on' };
  const [, who, name] = person.exec(statement) ?? [];
  if (who && name) return { text: `${name} · ${relations[who.toLowerCase()]![language === 'de' ? 1 : 0]}`, symbol: 'person' };
  const job = kind === 'work' && role.exec(statement)?.[1];
  if (job) return { text: capitalized(job, language), symbol: 'work' };
  const season = seasonalTraining.exec(statement)?.[2]?.toLowerCase();
  if (season && seasons[season]) {
    const race = language === 'de' ? '10-km-Lauf' : '10k run';
    return { text: `${race} · ${seasons[season][language === 'de' ? 1 : 0]}`, symbol: 'directions_run' };
  }
  const race = training.exec(statement)?.[1];
  if (race) return { text: capitalized(race, language), symbol: 'directions_run' };
  const cooking = servings.exec(statement)?.[1];
  if (cooking) return { text: language === 'de' ? `Kocht für ${cooking}` : `Cooks for ${cooking}`, symbol: 'group' };
  const [, goal, month] = trip.exec(statement) ?? [];
  if (goal) {
    const name = `${language === 'de' ? 'Reise nach' : 'Trip to'} ${capitalized(goal, language)}`;
    const when = month && `${name} · ${capitalized(month, language)}`;
    return { text: when && when.length <= 24 ? when : name, symbol: 'flight' };
  }
  const answer = answers.exec(statement);
  if (answer) {
    const length = /^(?:long|detailed|lange|ausführliche)$/iu.test(answer[1]!) ? 'long' : 'short';
    const bulleted = /(?:bullet|list|stichpunkt|aufzählung|liste)/iu.test(statement);
    return { text: answerLabels[length][bulleted ? 1 : 0][language === 'de' ? 1 : 0], symbol: 'tune' };
  }
  const health = kind === 'health' && condition.exec(statement)?.[1];
  if (health) return { text: capitalized(health, language), symbol: 'favorite' };
  // An English article goes ("an unknown blend" reads "Unknown blend"); a German one stays, as its case marks the noun.
  const object = like.exec(statement)?.[1]?.trim().replace(/^(?:a|an|the) (?=\p{L})/iu, match => /^i /iu.test(statement) ? '' : match);
  if (object) return { text: capitalized(object, language), symbol: kindSymbol(memoryCategory({ kind: isKind(kind) ? kind : 'preferences', title: statement })) };
}

const fitsLabel = (text: string) => /^[^\s·…]+(?: [^\s·…]+){0,2}(?: · [^\s·…]{1,20})?$/u.test(text);

function memoryLabel(memory: string, kind: string | undefined, language: Language, category?: string, slot?: Slot) {
  const statement = memory.normalize('NFKC').trim().replace(/\s+/gu, ' ').replace(/[.!]+$/u, '');
  const filed = category && Object.hasOwn(kindLabels, category) ? category as keyof typeof kindLabels
    : isKind(kind) && kind !== 'private' ? memoryCategory({ kind, title: statement, slot }) : 'private';
  const fallback = { text: kindLabels[filed][language === 'de' ? 1 : 0], symbol: kindSymbol(filed) };
  const named = kind === 'preferences' && mostlyVegetarian.test(statement)
    ? { text: language === 'de' ? 'Meist vegetarisch' : 'Mostly vegetarian', symbol: 'eco' as const }
    : knownFactLabel(statement, kind, language, true) ?? everydayLabel(statement, language) ?? sentenceLabel(statement, kind, language);
  return { named: named && fitsLabel(named.text) ? named : undefined, fallback };
}

export function shortLabel(memory: string, kind: string | undefined, language: Language): ShortLabel {
  const { named, fallback } = memoryLabel(memory, kind, language);
  return named ?? fallback;
}

// In the sealed ask, keep the category alongside a one-word name when both fit the pill's word rule.
export function compactLabel(memory: string, kind: string | undefined, language: Language, slot?: string, category?: string): ShortLabel {
  const { named, fallback } = memoryLabel(memory, kind, language, category, slot && isSlot(slot) ? slot : undefined);
  if (!named) return fallback;
  const text = `${fallback.text} · ${named.text}`;
  return category && named.text !== fallback.text && fitsLabel(text) ? { ...named, text } : named;
}
