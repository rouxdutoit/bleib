import { plainQuotes } from './plain-text.js';

// On-device lexical relevance for every memory, slot or not (real-site finding 13: with 268 imported lines, 13 founder
// tasks found nothing, because only memories with a recognised slot were ever offered and release builds ship no
// picker model). BM25 over the person's own memories, with a light English and German stemmer and a small bilingual
// concept table, so "Finde einen Hersteller für eine Kleinserie" meets "I want a manufacturer for a small run". Pure:
// no store, no model, nothing leaves the device.

export type LexicalDoc = { id: string; text: string; hints?: readonly string[] };
export type LexicalHit = { id: string; score: number; terms: string[]; qualified: boolean };

// Words that carry no topic: grammar, the person, the task's verbs and fillers, in both languages.
const stopWords = new Set(`
a an and are as at be been but by can could did do does doing done for from get got had has have having he her here
him his how i i'd i'll i'm i've if in into is it it's its just me mine more most my myself no not now of off on once
only or other our ours out over own please same she should so some such than that the their them then there these they
this those through to too under until up very was we were what when where which while who whom why will with would
you your yours yourself also about any each few all both again further am let lets let's us one two
help helps plan plans planning write writing draft suggest suggestion suggestions recommend recommendations recommendation
find finding make making give tell show list ideas idea good best great nice new need needs want wants wanted like likes
liked love prefer prefers preferred usually always often really something things thing way ways time times today tomorrow
next week year years day days quick simple short long some few lot lots kind sort around near me
ich du er sie es wir ihr mich mir dich dir uns euch mein meine meinen meinem meiner meines dein deine sein seine unser
unsere der die das den dem des ein eine einen einem einer eines und oder aber auch noch nur schon sehr mit von zu zum
zur bei für fur auf aus nach vor über uber unter im in an am ist sind war waren bin bist hat habe haben hast wird werden
kann kannst können konnen soll sollte möchte mochte will wollen bitte mal was wer wie wo wann warum welche welcher
welches hilf hilfe helfen plane planen schreib schreibe schreiben finde finden such suche suchen empfiehl empfehlen
vorschlag vorschläge vorschlage mach mache machen gib geben zeig zeige liste ideen idee gut gute guten beste besten
neu neue neuen brauche brauchen gern gerne immer meistens oft etwas dinge ding heute morgen nächste nachste woche jahr
tag tage kurz einfach paar viele nah nähe nahe
monday tuesday wednesday thursday friday saturday sunday montag dienstag mittwoch donnerstag freitag samstag sonntag
called named call's heißt heisst genannt ohne without
three four five six seven eight nine ten twenty hundred eins zwei drei vier fünf funf sechs sieben acht neun zehn zwanzig hundert first second erste zweite night nights nacht nächte nachte
practise practice practising üben ube übe open opening prepare preparing improve outline create build organise organize check review start choose pick decide compare walk through
erstelle erstellen bereite vorbereiten verbessere überarbeite uberarbeite organisiere wähle wahle vergleiche starte
`.split(/\s+/u).filter(Boolean));

// Bilingual concepts: every stem in a group also yields the group's id, so a memory and a draft that say the same thing
// in different words, or different languages, still meet. Kept small and concrete on purpose: a broad concept would
// let near misses through, and a suggestion is relevant or it isn't shown.
const concepts: Record<string, string[]> = {
  trip: ['trip', 'travel', 'journey', 'holiday', 'vacation', 'getaway', 'reis', 'urlaub', 'ausflug', 'kurztrip', 'citytrip', 'städtereis', 'stadtereis'],
  weekend: ['weekend', 'wochenend'],
  appointment: ['appointment', 'visit', 'checkup', 'termin', 'besuch', 'vorsorgeuntersuchung'],
  home: ['live', 'liv', 'home', 'hometown', 'local', 'nearby', 'wohn', 'wohnort', 'zuhaus', 'heimat', 'umgebung', 'neighbourhood', 'neighborhood'],
  make: ['manufactur', 'factory', 'fabrik', 'hersteller', 'herstell', 'producer', 'supplier', 'lieferant', 'zuliefer', 'production', 'produktion', 'fertig', 'fertigung'],
  batch: ['batch', 'run', 'kleinseri', 'seri', 'stückzahl', 'stuckzahl'],
  small: ['small', 'klein', 'kleinseri'],
  food: ['dinner', 'meal', 'cook', 'cooking', 'recip', 'lunch', 'supper', 'abendess', 'mittagess', 'koch', 'rezept', 'ess', 'eat', 'food', 'dish', 'gericht', 'grocer', 'einkaufslist', 'wocheneinkauf', 'supermarket', 'supermarkt'],
  cafe: ['coffe', 'cafe', 'café', 'kaffe', 'espresso', 'latt', 'cappuccino', 'flat'],
  run: ['run', 'runn', 'jog', 'marathon', '10k', '5k', 'lauf', 'jogg', 'halbmarathon'],
  train: ['training', 'train', 'trainingsplan', 'workout', 'fitness', 'trainier'],
  hike: ['hik', 'hike', 'wander', 'trail', 'walk', 'trek'],
  gift: ['gift', 'present', 'geschenk', 'schenk', 'birthday', 'geburtstag'],
  book: ['book', 'read', 'novel', 'buch', 'büch', 'buch', 'les', 'roman', 'scifi', 'fiction'],
  language: ['german', 'deutsch', 'portugues', 'portugiesisch', 'spanish', 'spanisch', 'french', 'französisch', 'franzosisch', 'languag', 'sprach', 'grammar', 'grammatik', 'vocabulary', 'vokabel'],
  learn: ['learn', 'study', 'practis', 'practic', 'lern', 'üb', 'ub', 'kurs', 'cours', 'lesson', 'unterricht'],
  flight: ['flight', 'fly', 'flug', 'flieg', 'seat', 'sitzplatz', 'airlin', 'plane'],
  rail: ['train', 'rail', 'zug', 'bahn', 'nightjet'],
  hotel: ['hotel', 'accommod', 'unterkunft', 'stay', 'room', 'zimmer'],
  pack: ['pack', 'luggag', 'suitcas', 'carry', 'gepäck', 'gepack', 'koffer', 'einpack'],
  company: ['company', 'startup', 'business', 'brand', 'firma', 'unternehm', 'marke', 'gründ', 'grund', 'founder', 'venture'],
  invest: ['investor', 'invest', 'funding', 'seed', 'pitch', 'financ', 'finanzier', 'förder', 'forder', 'grant', 'crowdfund', 'kickstart'],
  shop: ['shop', 'store', 'retail', 'laden', 'händler', 'handler', 'wholesal', 'großhandel', 'grosshandel', 'boutiqu'],
  price: ['price', 'pric', 'preis', 'cost', 'kost', 'margin', 'marg'],
  customer: ['customer', 'client', 'kund', 'user', 'nutzer'],
  pack2: ['packag', 'verpack', 'box', 'karton', 'cardboard'],
  lamp: ['lamp', 'lampe', 'leucht', 'light', 'licht', 'shade'],
  ceramic: ['ceramic', 'keramik', 'pottery', 'töpfer', 'topfer', 'stonewar', 'glaz', 'glasur', 'porcelain'],
  newsletter: ['newsletter', 'email', 'mail', 'subscriber', 'abonnent'],
  design: ['design', 'designer', 'gestalt', 'figma'],
  knee: ['knee', 'knie', 'kniescheib'],
  injury: ['injur', 'surgery', 'operation', 'verletz', 'op', 'knieoperation', 'rehab', 'reha'],
  partner: ['partner', 'wife', 'husband', 'girlfriend', 'boyfriend', 'frau', 'mann', 'freundin', 'freund'],
  music: ['music', 'musik', 'speaker', 'lautsprech', 'hifi', 'audio', 'headphon', 'kopfhör', 'kopfhor'],
  bike: ['bike', 'bicycl', 'cycl', 'fahrrad', 'rad', 'velo'],
  climb: ['boulder', 'climb', 'kletter'],
  photo: ['photo', 'camera', 'kamera', 'foto', 'film'],
  diet: ['vegetarian', 'vegan', 'vegetar', 'pescatarian', 'meat', 'fleisch', 'fish', 'fisch'],
  spicy: ['spicy', 'scharf', 'chili', 'hot'],
  tea: ['tea', 'tee', 'matcha'],
  call: ['call', 'phone', 'anruf', 'telefon', 'meeting'],
  calendar: ['friday', 'monday', 'tuesday', 'wednesday', 'thursday', 'saturday', 'sunday', 'freitag', 'montag', 'dienstag', 'mittwoch', 'donnerstag', 'samstag', 'sonntag', 'schedul', 'calendar', 'kalender'],
  cat: ['cat', 'katz', 'kitten', 'dog', 'hund', 'pet', 'haustier'],
  code: ['typescript', 'react', 'frontend', 'backend', 'javascript'],
  japan: ['japan', 'tokyo', 'kyoto', 'osaka'],
  // Booking a seat or a table is a reservation, never a book to read.
  reserve: ['reserv', 'reservier'],
};

// A time of day is a theme, never a shared word on its own: "tonight" and "before bed" meet, but "heute Abend kochen"
// doesn't meet "Ich lese abends gern Krimis" by the evening alone.
const themeOnly: Record<string, string> = { tonight: 'evening', evening: 'evening', evenings: 'evening', bed: 'evening', bedtime: 'evening', abend: 'evening', abends: 'evening' };

export function hintStopWord(word: string) {
  return stopWords.has(word) || stopWords.has(stem(fold(word)));
}

function hintWords(text: string) {
  return (plainQuotes(text).toLowerCase().match(/[\p{L}\p{Nd}]+(?:'[\p{L}]+)?/gu) ?? []).filter(word => !hintStopWord(word));
}

export function hintKey(hint: string) {
  return hintWords(hint).map(word => stem(fold(word))).join(' ');
}

// German umlauts and ß fold so "Gepäck" and "Gepack" meet; accents fold too.
function fold(word: string) {
  return word.replace(/ß/gu, 'ss').normalize('NFKD').replace(/\p{M}/gu, '');
}

const suffixes = ['ungen', 'ingen', 'ings', 'ung', 'ing', 'ers', 'ern', 'ies', 'ied', 'est', 'er', 'en', 'es', 'ed', 'em', 'e', 's'];

// A light stemmer for both languages: the longest common inflection goes, keeping at least three letters, and a doubled
// final consonant is single ("running" → "run"). Crude on purpose: both sides of a match go through it.
export function stem(word: string) {
  let base = word;
  if (base.endsWith('ies') && base.length > 4) return base.slice(0, -3) + 'y';
  for (const suffix of suffixes) {
    if (base.length - suffix.length >= (suffix === 's' ? 3 : 4) && base.endsWith(suffix)) { base = base.slice(0, -suffix.length); break; }
  }
  if (/([bdfgklmnprt])\1$/u.test(base) && base.length > 3) base = base.slice(0, -1);
  return base;
}

// German words and their English equivalents, as stems of the English words: a German draft meets an English memory
// (and the reverse) word for word, which counts as much as the same word. Long German compounds contribute each part
// this table knows ("Wochenendausflug" → weekend, trip).
const translations: Record<string, string> = {
  hersteller: 'manufacturer', herstell: 'manufacturer', fabrik: 'factory', lieferant: 'supplier', kleinserie: 'small run', serie: 'run',
  lampe: 'lamp', lampen: 'lamp', leuchte: 'lamp', keramik: 'ceramic', glasur: 'glaze', verpackung: 'packaging', plastik: 'plastic',
  messe: 'trade fair', produktbeschreibung: 'product description', beschreibung: 'description', produkt: 'product',
  abonnenten: 'subscribers', kampagne: 'campaign', investoren: 'investors', firma: 'company', unternehmen: 'company',
  marke: 'brand', kunden: 'customers', preis: 'price', preise: 'prices', anschreiben: 'cover letter', stelle: 'job',
  produktdesign: 'product design', produktdesignerin: 'product designer', produktdesigner: 'product designer', designerin: 'designer',
  abendessen: 'dinner', mittagessen: 'lunch', frühstück: 'breakfast', rezept: 'recipe', kochen: 'cook', koche: 'cook',
  kaffee: 'coffee', tee: 'tea', zug: 'train', bahn: 'train', reise: 'trip', urlaub: 'holiday', ausflug: 'trip',
  wochenende: 'weekend', wochenend: 'weekend', wanderung: 'hike', wandern: 'hike', wander: 'hike', schwarzwald: 'black forest',
  trainingsplan: 'training plan', halbmarathon: 'half marathon', laufen: 'running', lauf: 'run', knie: 'knee',
  zahnarzt: 'dentist', zahnärzt: 'dentist', termin: 'appointment', besuch: 'visit',
  portugiesisch: 'portuguese', deutsch: 'german', lernen: 'learn', lerne: 'learn', geschenk: 'gift',
  schenken: 'gift', geburtstag: 'birthday', fenster: 'window', gang: 'aisle', flug: 'flight', handgepäck: 'carry-on',
  krimi: 'crime novel', krimis: 'crime novels', buch: 'book', bücher: 'books', roman: 'novel', lesen: 'read', lese: 'read',
  wohne: 'live', wohnen: 'live', katze: 'cat', hund: 'dog', vegetarisch: 'vegetarian', scharf: 'spicy', wien: 'vienna',
  japan: 'japan', hotel: 'hotel', fahrrad: 'bike', klettern: 'climbing', bouldern: 'bouldering', segeln: 'sailing',
  telefonate: 'calls', anrufe: 'calls', gründung: 'founding', förderung: 'grant', zuschuss: 'grant', newsletter: 'newsletter',
};

const conceptIndex = new Map<string, string>();
for (const [id, members] of Object.entries(concepts)) for (const member of members) conceptIndex.set(fold(member), id);

// Each word's stem, plus its concept (marked "~") when the stem starts a concept member, or a member starts it.
function conceptOf(word: string, root: string) {
  for (const candidate of [word, root]) {
    const direct = conceptIndex.get(candidate);
    if (direct) return direct;
  }
  if (root.length < 4) return;
  for (const [member, id] of conceptIndex) if (member.length >= 4 && root.startsWith(member)) return id;
}

// "Near me" and "where I live" ask for the person's home, in either language.
const nearHome = /\b(?:near (?:me|home|where i live)|close to (?:me|home)|in my (?:area|city|town|neighbou?rhood)|where i live|in meiner (?:nähe|stadt|gegend|umgebung)|bei mir in der nähe|wo ich wohne)\b/giu;

function addWord(out: string[], raw: string, translate = true) {
  const word = fold(raw.replace(/['’].*$/u, ''));
  if (themeOnly[word]) { out.push('~' + themeOnly[word]); return; }
  if (senseWords.has(word)) { out.push(word); if (word.startsWith('reserv')) out.push('~reserve'); return; }
  if (word.length < 2 || stopWords.has(raw) || stopWords.has(word) || /^\d+$/u.test(word) && word.length < 3) return;
  const root = stem(word);
  if (stopWords.has(root)) return;
  const english = translate ? translationIndex.get(word) ?? translationIndex.get(root) : undefined;
  if (english) {
    for (const part of english) addWord(out, part, false);
    return;
  }
  // A long German compound: each part the table knows ("Wochenendausflug" → weekend, trip).
  if (translate && word.length >= 10) {
    const parts = [...translationIndex].filter(([key]) => key.length >= 5 && word.includes(key));
    if (parts.length) {
      for (const [, part] of parts) for (const piece of part) addWord(out, piece, false);
      return;
    }
  }
  out.push(root);
  const concept = conceptOf(word, root);
  if (concept) out.push('~' + concept);
}

const translationIndex = new Map<string, string[]>();
for (const [german, english] of Object.entries(translations)) {
  const parts = english.split(' ');
  translationIndex.set(fold(german), parts);
  translationIndex.set(stem(fold(german)), parts);
}

// "Book a flight", "Buche mir …": the verb that starts a task is not its topic.
const leadingVerb = /^(?:book|order|buche|bestelle?)\s+/iu;

// Words whose sense their neighbours decide: "I always book a window seat" reserves, "a book for
// tonight" is read; "keep the books" is bookkeeping; "partner shops" are a business's, not someone's partner; a repair
// café is no café. Each phrase becomes one word before the words are counted.
const senses: [RegExp, string][] = [
  [/\b(?:keep|keeps|keeping|do|does|doing) the books\b/giu, 'bookkeeping'],
  [/(?<!\b(?:a|an|the|this|that|my|your|his|her|our|their|one|good|new|next|favourite|favorite)\s)\bbook(?:s|ed)?(?=\s+(?:a|an|the|my|our|me|us|them|tickets?|flights?|seats?|tables?|rooms?|hotels?|trains?|cars?|appointments?|in|online|ahead|early|everything)\b)/giu, 'reserve'],
  [/\bbook(?:ed|ings?)\b/giu, 'reserve'],
  [/\b(?:buche|buchst|bucht|buchen|gebucht|buchung\p{L}*)\b/giu, 'reservieren'],
  [/\bpartner(?:-|\s)(?:shops|stores|brands|companies|businesses|caf[eé]s|läden|geschäfte)(?![\p{L}])/giu, 'partnerbusiness'],
  [/\brepair(?:-|\s)caf[eé]s?(?![\p{L}])/giu, 'repaircafe'],
  [/\b(?:shopping|grocery) lists?\b|\bgroceries\b|\bweekly shop\b/giu, 'groceries'],
];
const senseOf = (text: string) => senses.reduce((out, [pattern, word]) => out.replace(pattern, word), text);
// A word a sense became stands for itself, never for a theme it happens to start like ("bookkeeping" is no book).
const senseWords = new Set(senses.map(([, word]) => word).filter(word => word !== 'groceries'));

// Where someone lives joins a draft that asks about home, never because the draft names the same city ("Wie komme ich
// von Berlin nach München?" already says where the trip starts).
export const asksAboutHome = (draft: string) => { nearHome.lastIndex = 0; return nearHome.test(draft) || /\b(?:home|local|wohnort|zuhause|zu hause)\b/iu.test(draft); };

export function terms(text: string, query = false): string[] {
  const out: string[] = [];
  const lower = plainQuotes(text).toLowerCase().replace(nearHome, ' live ');
  const plain = senseOf(query ? lower.replace(leadingVerb, '') : lower);
  const words = plain.normalize('NFKC').match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) ?? [];
  for (const raw of words) addWord(out, raw);
  return out;
}

// A concept match counts less than the same word: two lines that only share a theme are weaker than shared words.
const conceptWeight = 0.6;
const k1 = 1.2;
const b = 0.75;

function rankLexical(query: string, docs: readonly LexicalDoc[]): LexicalHit[] {
  const wanted = [...new Set(terms(query, true))];
  if (!wanted.length || !docs.length) return [];
  const indexed = docs.map(doc => ({ doc, tokens: terms(doc.text) }));
  const average = indexed.reduce((sum, item) => sum + item.tokens.length, 0) / indexed.length || 1;
  const frequency = new Map<string, number>();
  for (const { tokens } of indexed) for (const token of new Set(tokens)) frequency.set(token, (frequency.get(token) ?? 0) + 1);
  const idf = (token: string) => {
    const n = frequency.get(token) ?? 0;
    return Math.log(1 + (indexed.length - n + 0.5) / (n + 0.5));
  };
  const hits: LexicalHit[] = [];
  for (const { doc, tokens } of indexed) {
    if (!tokens.length) continue;
    let score = 0;
    const matched: string[] = [];
    for (const term of wanted) {
      const count = tokens.filter(token => token === term).length;
      if (!count) continue;
      const weight = term.startsWith('~') ? conceptWeight : 1;
      score += weight * idf(term) * (count * (k1 + 1)) / (count + k1 * (1 - b + b * tokens.length / average));
      matched.push(term);
    }
    // A theme alone never qualifies; at least one shared word, or two shared themes. It can still rank a memory a task
    // rule asked for.
    const words = matched.filter(term => !term.startsWith('~')).length;
    if (score > 0) hits.push({ id: doc.id, score, terms: matched, qualified: words > 0 || matched.length >= 2 });
  }
  return hits.sort((x, y) => y.score - x.score || x.id.localeCompare(y.id));
}

// Drafts the lexical tier stays out of (keeping today's zero false positives): a plain question about the world, code,
// and long pastes. A task about the person ("What should I get my partner…", "near me") still counts.
const personal = /(?<![\p{L}])(?:i|i['’]m|i['’]ve|i['’]d|my|mine|we|our|ours|ich|mein\p{L}*|wir|unser\p{L}*)(?![\p{L}])|\bnear me\b|in meiner nähe/iu;
const question = /^(?:what|what['’]s|who|whom|whose|when|where|why|how|which|is|are|does|do|did|can|could|was|were|define|explain|wer|was|wann|wo|warum|wieso|weshalb|wie|welche[rsmn]?|ist|sind|erkläre?|erklär)\b/iu;
const code = /[{}<>;=`]|\b(?:function|class|method|regex|regexp|script|python|javascript|typescript|java|rust|golang|sql|bash|shell|code|coding|bug|debug|compile|error|exception|stack trace|refactor|unit tests?|api|json|yaml|html|css|funktion|programmier\p{L}*|quellcode|fehlermeldung)\b/iu;

export function lexicalAbstains(draft: string) {
  const text = plainQuotes(draft).trim();
  if (!text || text.length > 200 || /[\r\n]/u.test(text) || code.test(text)) return true;
  return question.test(text) && !personal.test(text);
}

// The memories worth offering for a draft: clearly ahead of the vault's other lines, never a near miss. `lexicalFloor` is
// the lowest BM25 score that counts on its own and `lexicalRatio` keeps only hits close to the best one (tuned on the
// synthetic real-shaped corpus, wallet/test/relevance-eval.test.ts). `scores` keeps every hit, so a memory a task rule
// asked for can be ranked by how well its words fit too.
export const lexicalFloor = 2.2;
const lexicalRatio = 0.6;

const germanCueContext = /(?<![\p{L}])(?:ich|meine[nmsr]?|wir|unser[e]?|für|über|vor|nach|zum|zur|und|morgen)(?![\p{L}])/iu;

// A hint asks for its own words in order. A German compound can contain a substantive word at either edge.
function hintMatch(draft: readonly string[], cue: readonly string[], german: boolean) {
  return draft.some((_, index) => cue.every((word, offset) => {
    const token = draft[index + offset];
    if (!token) return false;
    if (token === word) return true;
    if (word.length < 5 || token.length < word.length + 3) return false;
    if (token.endsWith(word)) return german || translationIndex.has(token.slice(0, -word.length));
    return german && token.startsWith(word);
  }));
}

export function lexicalRelevance(draft: string, docs: readonly LexicalDoc[], language?: 'en' | 'de') {
  const abstains = lexicalAbstains(draft);
  const hits = abstains ? [] : rankLexical(draft, docs);
  const qualified = hits.filter(hit => hit.qualified);
  const best = qualified[0]?.score ?? 0;
  const relevant = qualified.filter(hit => hit.score >= lexicalFloor && hit.score >= best * lexicalRatio);
  const terms = !abstains && docs.some(doc => doc.hints?.length) ? hintWords(draft).map(word => stem(fold(word))) : [];
  const german = language === 'de' || germanCueContext.test(draft);
  const hintMatches = new Map<string, Set<string>>();
  if (terms.length) for (const { id, hints } of docs) for (const hint of hints ?? []) {
    const key = hintKey(hint);
    if (!key || !hintMatch(terms, key.split(' '), german)) continue;
    const matches = hintMatches.get(key) ?? new Set<string>();
    matches.add(id);
    hintMatches.set(key, matches);
  }
  const hinted = new Map<string, number>();
  const addHint = (id: string) => hinted.set(id, Math.min(1, (hinted.get(id) ?? 0) + 0.25));
  for (const ids of hintMatches.values()) {
    if (ids.size === 1) for (const id of ids) addHint(id);
  }
  // Shared cues cannot start an offer. When their other matches already have distinct cues, a single
  // remaining memory can use the shared cue as a manual hint. Two unresolved matches are still ambiguous.
  const independent = new Set(hinted.keys());
  for (const ids of hintMatches.values()) {
    if (ids.size < 2) continue;
    const unresolved = [...ids].filter(id => !independent.has(id));
    if (unresolved.length === 1) addHint(unresolved[0]!);
  }
  return { scores: new Map(hits.map(hit => [hit.id, hit.score])), relevant, hinted };
}
