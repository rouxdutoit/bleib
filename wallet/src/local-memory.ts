import type { CaptureSlot, Kind } from './domain.js';
import { everydayFact } from './everyday-facts.js';
import { plainQuotes } from './plain-text.js';

// Two memories that differ only in case, spacing or closing punctuation are the same memory.
export const cleanFact = (text: string) => plainQuotes(text).trim().replace(/\s+/gu, ' ').replace(/[\s.!…]+$/u, '').toLowerCase();

const sensitive = /\b(health|doctor|dentist|allerg\w*|diagnos\w*|medication|therapy|salary|income|bank|debt|mortgage|tax|partner|spouse|family|child\w*|parents?|address|email|phone|password|passphrase|token|secret|api key|recovery|gesund\w*|arzt|zahnarzt|allergie\w*|medikament\w*|gehalt|konto|steuer\w*|familie|kinder|adresse|passwort|kennwort)\b/iu;
const transient = /\b(today|tonight|this time|right now|for now|if|unless|heute|diesmal|gerade|wenn|falls)\b/iu;
const topics = {
  travel: /\b(trip|travel|flight|flights|fly|seat|seats|aisle|window|train|rail|hotel|hotels|holiday|vacation|reise\w*|flug\w*|gangplatz|fensterplatz|zug|bahn|urlaub)\b/iu,
  drink: /\b(tea|coffee|drink|drinks|jasmine|mint|oolong|chamomile|tee|kaffee|trink\w*)\b/iu,
  food: /\b(food|meal|meals|menu|recipe|recipes|dinner|vegetarian|vegan|eat|spicy|chocolate|schokolade|essen|rezept\w*|vegetar\w*|vegan\w*|scharf\w*)\b/iu,
  health: /\b(health|doctor|dentist|allerg\w*|medication|therapy|gesund\w*|arzt|zahnarzt|allergie\w*)\b/iu,
  money: /\b(finance\w*|salary|income|bank|budget|mortgage|tax|debt|gehalt|konto|steuer\w*)\b/iu,
  location: /\b(live|lives|moved|based|hometown|location|wohn\w*|umgezogen|ort)\b/iu,
  work: /\b(work|project|code|coding|office|team|employer|job|program\w*|arbeit\w*|projekt\w*)\b/iu,
  people: /\b(partner|spouse|family|child\w*|parents?|familie|kinder|beziehung\w*)\b/iu,
  contact: /\b(email|phone|contact|address|telefon|kontakt|adresse)\b/iu,
  format: /\b(metric|units|concise|brief|bullets|language|tone|format|metrisch\w*|einheiten|kurz|stichpunkte|sprache)\b/iu,
};
type Topic = keyof typeof topics;
const primary = (text: string) => (Object.keys(topics) as Topic[]).filter(topic => topics[topic].test(text));
const topicKinds: Partial<Record<Topic, Kind[]>> = {
  travel: ['preferences', 'activities'], drink: ['preferences'], food: ['preferences'],
  health: ['health', 'private', 'schedule'], money: ['finances', 'private'],
  location: ['location', 'private'], work: ['work', 'education', 'private'],
  people: ['relationships', 'private'], contact: ['contact', 'private'],
  format: ['preferences'],
};

export function relevance(request: string, line: string, kind: Kind) {
  const wanted = primary(request);
  if (wanted.length) {
    return wanted.some(topic => topics[topic].test(line) && topicKinds[topic]?.includes(kind));
  }
  const ignored = new Set(['prefer', 'preferred', 'preferences', 'like', 'likes', 'always', 'share', 'all', 'memory', 'context', 'information', 'need', 'want']);
  const terms = request.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return terms.some(term => !ignored.has(term) && new RegExp(`(?:^|[^\\p{L}\\p{N}])${term}(?:$|[^\\p{L}\\p{N}])`, 'iu').test(line));
}

// Foods and dishes people like or avoid, in English and German, so "I love anchovies" files under Food.
// It chooses a category and the kind of a food like; what an AI receives is chosen elsewhere.
export const foods = new RegExp('(?<![\\p{L}\\p{N}])(?:' + [
  'anchov(?:y|ies)', 'olives?', 'coriander', 'cilantro', 'mushrooms?', 'garlic', 'onions?', 'cheese', 'tomato(?:es)?', 'avocados?',
  'sushi', 'pizza', 'pasta', 'noodles', 'rice', 'bread', 'fish', 'seafood', 'shellfish', 'shrimps?', 'prawns?', 'salmon', 'tuna',
  'oysters?', 'meat', 'beef', 'pork', 'chicken', 'lamb', 'eggs?', 'tofu', 'curry', 'chil(?:l)?i(?:es)?', 'spinach', 'broccoli',
  'aubergines?', 'eggplants?', 'peanuts?', 'nuts', 'cake', 'desserts?', 'sweets', 'ice cream', 'fruit', 'berries', 'salads?',
  'soups?', 'breakfast', 'lunch', 'snacks?', 'cuisine', 'dish(?:es)?', 'ginger', 'basil', 'liquorice', 'licorice', 'marzipan',
  'capers', 'pickles', 'mayo(?:nnaise)?', 'mustard',
  'sardellen', 'oliven', 'koriander', 'pilze', 'champignons', 'knoblauch', 'zwiebeln', 'käse', 'tomaten', 'nudeln', 'reis', 'brot',
  'fisch', 'meeresfrüchte', 'garnelen', 'lachs', 'thunfisch', 'austern', 'fleisch', 'rindfleisch', 'schweinefleisch', 'hähnchen',
  'huhn', 'lamm', 'eier', 'spinat', 'brokkoli', 'auberginen?', 'erdnüsse', 'nüsse', 'kuchen', 'nachtisch', 'süßigkeiten', 'obst',
  'beeren', 'salate?', 'suppen?', 'frühstück', 'mittagessen', 'ingwer', 'basilikum', 'lakritz', 'kapern', 'gurken', 'senf',
].join('|') + ')(?![\\p{L}\\p{N}])', 'iu');

const seat = /^(?:i prefer|ich bevorzuge) (?:an? |einen? )?(aisle seats?|window seats?|gangplatz|fensterplatz)[.!]?$/iu;
// Where someone lives, also with whom and since when: "I live with my partner in Lisbon.", "Ich wohne mit meinem Partner
// in Lissabon." are Places in both languages (classifier gaps, 0.9.8); "I just moved to Hamburg" / "Ich bin gerade nach
// Hamburg gezogen" update the home city.
const household = '(?:with (?:my )?(?:partner|wife|husband|girlfriend|boyfriend|family|kids|children|dog|cat|flatmates?|roommates?|parents) )?';
const haushalt = '(?:mit (?:meine[mnr]|unsere[mnr]) (?:partner(?:in)?|frau|mann|freund(?:in)?|familie|kindern|hund|katze|mitbewohner(?:in|n|innen)?|eltern) )?';
const residence = new RegExp('^(?:i (?:(?:now |currently )?live ' + household + 'in|(?:just |recently )?moved to)|i(?: have|[\'’]ve) (?:just |recently )?moved to' +
  '|ich (?:(?:wohne|lebe) (?:jetzt |seit kurzem |inzwischen )?' + haushalt + 'in|bin (?:gerade |kürzlich |neulich |vor kurzem |jetzt )?nach))' +
  ' ([\\p{L}][\\p{L} -]{1,60}?)(?: gezogen)?[.!]?$', 'iu');
// Personal places can be written under any kind, including Preferences. Match the statement, not a city list.
const place = /^(?:(?:i (?:(?:now |currently )?(?:live|reside|am based) in|come from|commute (?:from|to)|(?:work|am working) remotely from)|i(?: am|'m) from|(?:(?:my|our) )?(?:home|hometown) is(?: in)?|where i live is|ich (?:wohne in|lebe in|komme aus|pendle? (?:aus|von|nach|zu)|arbeite (?:remote|im homeoffice) (?:in|aus|von))|(?:(?:meine?|unser) )?(?:zuhause|wohnort|heimatort) ist(?: in)?)\s+\p{L})/iu;
export function personalPlace(text: string) {
  const content = plainQuotes(text).normalize('NFKC').trim().replace(/\s+/gu, ' ');
  return residence.test(content) || place.test(content);
}

// A move is kept as the home it names: "I just moved to Hamburg" becomes "I live in Hamburg."
const move = /^(?:(?:i (?:just |recently )?moved to|i(?: have|'ve) (?:just |recently )?moved to) ([\p{L}\p{M} ',.-]{2,100}?)|ich bin (?:gerade |kürzlich |neulich |vor kurzem |jetzt )?nach ([\p{L}\p{M} ',.-]{2,100}?) gezogen)[.!]?$/iu;
export function homeStatement(text: string) {
  const content = plainQuotes(text).trim();
  const places = move.exec(content);
  if (!places) return text;
  return places[2] ? 'Ich wohne in ' + places[2] + '.' : 'I live in ' + places[1] + '.';
}
const everyday = /^(?:(?:i (?:prefer|like|love|avoid|always choose)|my (?:preferred|favorite|favourite) (?:tea|coffee|drink|food|seat|format) is|ich (?:bevorzuge|mag|meide)) [\p{L}\p{N}][\p{L}\p{N} ,’'–-]{2,96}|i(?: am|['’]m) (?:a )?(?:vegetarian|vegan)|ich (?:bin|esse) (?:vegetarier(?:in)?|veganer(?:in)?|vegetarisch|vegan))[.!]?$/iu;

// The site promises that everyday diet and drink choices save quietly, so these closed forms count as ordinary.
const diet = /^(?:i(?: am|['’]m) (?:a )?(?:vegetarian|vegan|pescatarian)|i (?:eat|cook) (?:vegetarian|vegan|pescatarian)|i (?:don['’]t|do not|never) eat meat|ich (?:bin|esse|koche) (?:vegetarier(?:in)?|veganer(?:in)?|pescetarier(?:in)?|vegetarisch|vegan|pescetarisch)|ich esse kein fleisch)[.!]?$/iu;
const drinkValue = '(?:(?:green|black|mint|peppermint|chamomile|oolong|jasmine|herbal|iced|decaf) tea|tea|(?:black |decaf |iced )?coffee|decaf|espresso|cappuccino|flat whites?|lattes?|oat milk|soy milk|sparkling water|still water)';
const getränk = '(?:(?:grünen|schwarzen|kalten) tee|tee|(?:schwarzen |entkoffeinierten )?kaffee|espresso|cappuccino|hafermilch|sojamilch|sprudelwasser|stilles wasser)';
const drinks = new RegExp(`^(?:my (?:preferred|favorite|favourite) (?:drink|tea|coffee) is (?:an? )?${drinkValue}|i (?:only |usually |mostly )?drink ${drinkValue}|i (?:take|drink|like) my (?:coffee|tea) (?:black|with (?:oat |soy )?milk|without sugar)|i (?:prefer|like|love) (?:an? )?${drinkValue}|ich trinke (?:nur |meistens |gern |am liebsten )?${getränk}|ich trinke meinen (?:kaffee|tee) (?:schwarz|mit (?:hafer|soja)?milch|ohne zucker)|ich (?:bevorzuge|mag) ${getränk}|mein lieblingsgetränk ist ${getränk})[.!]?$`, 'iu');
// German says where it likes to sit with gern or lieber rather than a verb of preference.
const germanSeat = /^ich sitze (?:gern|gerne|lieber|am liebsten) am (?:fenster|gang)[.!]?$/iu;

const ordinaryValues = /^(?:(?:aisle|window) seats?|(?:green|black|mint|peppermint|chamomile|oolong|jasmine|cold|hot|iced|decaf|herbal) tea|tea|coffee|dark chocolate|quiet (?:hotels|rooms)|rail travel|train travel|metric units|short answers|grünen? tee|eiskalten? tee|tee|kaffee|einen? gangplatz|einen? fensterplatz|gangplatz|fensterplatz|kurze antworten)$/iu;

function ordinaryPreference(content: string) {
  const value = content.replace(/[.!]$/, '').replace(/^(?:i (?:prefer|like|love|avoid)|ich (?:bevorzuge|mag|meide)) /iu, '');
  return ordinaryValues.test(value) || /^(?:my (?:preferred|favorite|favourite) tea is (?:jasmine|mint|oolong|saffron|cardamom)|i(?: am|['’]m) (?:a )?(?:vegetarian|vegan)|ich (?:bin|esse) (?:vegetarier(?:in)?|veganer(?:in)?|vegetarisch|vegan))[.!]?$/iu.test(content);
}

// Travel habits, holiday places and favourite cities are everyday (founder, 28 Nov 2026); only precise personal places
// (an address, the street someone lives on, an exact location) and sensitive details stay private.
const travelHabit = /^(?:i(?: am|['’]m) (?:planning|going on|taking|booking) (?:a |an |my )?(?:trip|holiday|vacation|journey|city break|weekend away) to|ich plane (?:(?:im|ab|für|zu|nächsten|nächste|nächstes|diesen|diese|dieses|kommenden|kommende|kommendes) [\p{L}\p{N}]{2,12} (?:[\p{L}\p{N}]{2,12} )?)?(?:eine |einen |meinen |meine )?(?:reise|urlaub|trip|städtereise) nach) [\p{L}][\p{L}\p{N} ,’'–-]{1,60}[.!]?$|^(?:i (?:travel|fly|go|holiday|vacation|visit|spend (?:my |the )?(?:summers?|winters?|holidays?|weekends?)|love travel(?:l)?ing to)|ich (?:reise|fliege|fahre|verbringe (?:den |meinen |die )?(?:sommer|winter|urlaub|ferien|wochenenden?)|besuche|mache (?:gern )?urlaub)) [\p{L}\p{N}][\p{L}\p{N} ,’'–-]{1,90}[.!]?$|^(?:my (?:favou?rite) (?:city|place|country|holiday (?:place|destination)|destination) is|meine lieblings(?:stadt|reiseziel|land) ist|mein lieblings(?:ort|reiseziel|land) ist) [\p{L}][\p{L}\p{N} ,’'–-]{1,60}[.!]?$/iu;
const precisePlace = /\b(address|street|road|avenue|postcode|zip|apartment|flat|floor|exact|coordinates|adresse|straße|strasse|weg|platz|hausnummer|postleitzahl|wohnung|stock)\b|\d{3,}/iu;

const everydayTravel = (content: string) =>
  travelHabit.test(content) && !precisePlace.test(content) && !sensitive.test(content) && !transient.test(content);

export function assessFact(text: string): { kind: Kind; automatic: boolean; slot?: CaptureSlot } {
  const content = plainQuotes(text);
  if (content.length > 240 || /[\p{Cc}\p{Cf}]/u.test(content)) return { kind: 'private', automatic: false };
  if (residence.test(content)) return { kind: 'location', automatic: false, slot: 'residence' };
  const closed = diet.test(content) || drinks.test(content) || germanSeat.test(content) || everydayFact(content) !== undefined;
  // A closed everyday fact ("I travel with hand luggage only.") keeps its slot; other travel habits are Activities.
  if (!closed && everydayTravel(content)) return { kind: 'activities', automatic: false };
  const automatic = !sensitive.test(content) && !transient.test(content) && (closed ||
    everyday.test(content) && ordinaryPreference(content) && primary(content).some(topic => ['travel', 'drink', 'food', 'format'].includes(topic)));
  return { kind: automatic ? 'preferences' : 'private', automatic,
    ...(seat.test(content) || germanSeat.test(content) ? { slot: 'seat' } : /^(?:i prefer .*tea|my (?:preferred|favorite|favourite) tea is .+|ich bevorzuge .*tee)[.!]?$/iu.test(content) ? { slot: 'tea' } : {}) };
}

export function safeExcerpt(line: string, kind: Kind) {
  return kind === 'preferences' && assessFact(line).automatic;
}
