import { plainQuotes } from './plain-text.js';
import type { Slot } from './slots.js';

// Everyday facts people tell an AI about themselves, in closed English and German forms (review P1-2): how they like
// answers, what they drink and eat, what they cook with and how they travel. Each form names its slot and a short,
// nominative label ("Train" / "Zug", "Cast-iron pan" / "Gusseiserne Pfanne"), so a match is an ordinary preference
// that saves quietly, reaches the drafts it fits and shows as a short pill. Open wording stays out on purpose: only
// the listed values match, so nothing private or instruction-like can pass as everyday.

export type Label = readonly [en: string, de: string];
export type EverydayFact = { slot: Slot; label: Label };
type Values = Readonly<Record<string, Label>>;
type Form = { slot: Slot; values: Values; pattern: (value: string) => RegExp; label?: (value: Label) => Label };

const alternatives = (values: Values) => Object.keys(values).sort((a, b) => b.length - a.length)
  .map(key => key.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')).join('|');

const transport: Values = {
  train: ['Train', 'Zug'], trains: ['Train', 'Zug'], rail: ['Train', 'Zug'], zug: ['Train', 'Zug'], bahn: ['Train', 'Zug'],
  bus: ['Bus', 'Bus'], coach: ['Coach', 'Fernbus'], fernbus: ['Coach', 'Fernbus'], car: ['Car', 'Auto'], auto: ['Car', 'Auto'],
  bike: ['Bike', 'Fahrrad'], bicycle: ['Bike', 'Fahrrad'], fahrrad: ['Bike', 'Fahrrad'], rad: ['Bike', 'Fahrrad'],
  ferry: ['Ferry', 'Fähre'], fähre: ['Ferry', 'Fähre'],
};
const noFlying: Values = { fly: ['No flying', 'Nicht fliegen'] };

const kitchen: Values = {
  'cast-iron pan': ['Cast-iron pan', 'Gusseiserne Pfanne'], 'cast iron pan': ['Cast-iron pan', 'Gusseiserne Pfanne'],
  'cast-iron skillet': ['Cast-iron pan', 'Gusseiserne Pfanne'], 'cast iron skillet': ['Cast-iron pan', 'Gusseiserne Pfanne'],
  'gusseisernen pfanne': ['Cast-iron pan', 'Gusseiserne Pfanne'], 'gusseiserne pfanne': ['Cast-iron pan', 'Gusseiserne Pfanne'],
  gusseisenpfanne: ['Cast-iron pan', 'Gusseiserne Pfanne'], wok: ['Wok', 'Wok'],
  'air fryer': ['Air fryer', 'Heißluftfritteuse'], airfryer: ['Air fryer', 'Heißluftfritteuse'], heißluftfritteuse: ['Air fryer', 'Heißluftfritteuse'],
  'slow cooker': ['Slow cooker', 'Schongarer'], schongarer: ['Slow cooker', 'Schongarer'],
  'pressure cooker': ['Pressure cooker', 'Schnellkochtopf'], 'instant pot': ['Pressure cooker', 'Schnellkochtopf'], schnellkochtopf: ['Pressure cooker', 'Schnellkochtopf'],
  'dutch oven': ['Dutch oven', 'Bräter'], bräter: ['Dutch oven', 'Bräter'], 'rice cooker': ['Rice cooker', 'Reiskocher'], reiskocher: ['Rice cooker', 'Reiskocher'],
  'stand mixer': ['Stand mixer', 'Küchenmaschine'], küchenmaschine: ['Stand mixer', 'Küchenmaschine'], thermomix: ['Thermomix', 'Thermomix'],
  steamer: ['Steamer', 'Dampfgarer'], dampfgarer: ['Steamer', 'Dampfgarer'], microwave: ['Microwave', 'Mikrowelle'], mikrowelle: ['Microwave', 'Mikrowelle'],
  'induction hob': ['Induction hob', 'Induktionsherd'], induktionsherd: ['Induction hob', 'Induktionsherd'],
  'gas hob': ['Gas hob', 'Gasherd'], 'gas stove': ['Gas hob', 'Gasherd'], gasherd: ['Gas hob', 'Gasherd'],
  grill: ['Grill', 'Grill'], 'sous vide': ['Sous vide', 'Sous-vide'], 'food processor': ['Food processor', 'Küchenmaschine'],
};

const drinks: Values = {
  'green tea': ['Green tea', 'Grüner Tee'], 'grünen tee': ['Green tea', 'Grüner Tee'], 'grüner tee': ['Green tea', 'Grüner Tee'],
  'black tea': ['Black tea', 'Schwarzer Tee'], 'schwarzen tee': ['Black tea', 'Schwarzer Tee'], 'schwarzer tee': ['Black tea', 'Schwarzer Tee'],
  'mint tea': ['Mint tea', 'Pfefferminztee'], 'peppermint tea': ['Mint tea', 'Pfefferminztee'], pfefferminztee: ['Mint tea', 'Pfefferminztee'],
  'herbal tea': ['Herbal tea', 'Kräutertee'], kräutertee: ['Herbal tea', 'Kräutertee'], 'chamomile tea': ['Chamomile tea', 'Kamillentee'],
  kamillentee: ['Chamomile tea', 'Kamillentee'], 'iced tea': ['Iced tea', 'Eistee'], eistee: ['Iced tea', 'Eistee'], matcha: ['Matcha', 'Matcha'],
  tea: ['Tea', 'Tee'], tee: ['Tea', 'Tee'], coffee: ['Coffee', 'Kaffee'], kaffee: ['Coffee', 'Kaffee'],
  'black coffee': ['Black coffee', 'Schwarzer Kaffee'], 'schwarzen kaffee': ['Black coffee', 'Schwarzer Kaffee'],
  decaf: ['Decaf', 'Entkoffeinierter Kaffee'], 'decaf coffee': ['Decaf', 'Entkoffeinierter Kaffee'],
  'entkoffeinierten kaffee': ['Decaf', 'Entkoffeinierter Kaffee'], espresso: ['Espresso', 'Espresso'], cappuccino: ['Cappuccino', 'Cappuccino'],
  'flat white': ['Flat white', 'Flat White'], latte: ['Latte', 'Latte'], 'oat milk': ['Oat milk', 'Hafermilch'], hafermilch: ['Oat milk', 'Hafermilch'],
  'soy milk': ['Soy milk', 'Sojamilch'], sojamilch: ['Soy milk', 'Sojamilch'], 'sparkling water': ['Sparkling water', 'Sprudelwasser'],
  sprudelwasser: ['Sparkling water', 'Sprudelwasser'], 'still water': ['Still water', 'Stilles Wasser'], 'stilles wasser': ['Still water', 'Stilles Wasser'],
};

// What goes in the coffee: "I take oat milk in my coffee", "Ich nehme Hafermilch im Kaffee" (promise audit P22).
const milks: Values = {
  'oat milk': ['Oat milk', 'Hafermilch'], hafermilch: ['Oat milk', 'Hafermilch'], 'soy milk': ['Soy milk', 'Sojamilch'], sojamilch: ['Soy milk', 'Sojamilch'],
  'almond milk': ['Almond milk', 'Mandelmilch'], mandelmilch: ['Almond milk', 'Mandelmilch'],
  'lactose-free milk': ['Lactose-free milk', 'Laktosefreie Milch'], 'laktosefreie milch': ['Lactose-free milk', 'Laktosefreie Milch'],
};

// Units the person measures in: metric or imperial, Celsius or Fahrenheit (promise audit P22).
const units: Values = {
  metric: ['Metric units', 'Metrische Einheiten'], metrische: ['Metric units', 'Metrische Einheiten'], metrischen: ['Metric units', 'Metrische Einheiten'],
  imperial: ['Imperial units', 'Imperiale Einheiten'], imperiale: ['Imperial units', 'Imperiale Einheiten'], imperialen: ['Imperial units', 'Imperiale Einheiten'],
  celsius: ['Celsius', 'Celsius'], fahrenheit: ['Fahrenheit', 'Fahrenheit'],
};

const cuisines: Values = Object.fromEntries(([
  ['thai', 'thailändisch', 'Thai'], ['italian', 'italienisch', 'Italian'], ['indian', 'indisch', 'Indian'], ['japanese', 'japanisch', 'Japanese'],
  ['mexican', 'mexikanisch', 'Mexican'], ['chinese', 'chinesisch', 'Chinese'], ['greek', 'griechisch', 'Greek'], ['french', 'französisch', 'French'],
  ['spanish', 'spanisch', 'Spanish'], ['korean', 'koreanisch', 'Korean'], ['vietnamese', 'vietnamesisch', 'Vietnamese'],
  ['turkish', 'türkisch', 'Turkish'], ['lebanese', 'libanesisch', 'Lebanese'],
] as const).flatMap(([en, de, name]) => {
  const label: Label = [`${name} food`, `${de.charAt(0).toUpperCase()}${de.slice(1)}es Essen`];
  return [[en, label], [de, label], [de + 'e', label], [de + 'es', label]];
}));

const lengths: Values = {
  short: ['Short answers', 'Kurze Antworten'], shorter: ['Short answers', 'Kurze Antworten'], brief: ['Short answers', 'Kurze Antworten'],
  concise: ['Short answers', 'Kurze Antworten'], kurze: ['Short answers', 'Kurze Antworten'], kürzere: ['Short answers', 'Kurze Antworten'],
  knappe: ['Short answers', 'Kurze Antworten'], kurz: ['Short answers', 'Kurze Antworten'], knapp: ['Short answers', 'Kurze Antworten'],
  detailed: ['Detailed answers', 'Ausführliche Antworten'], long: ['Detailed answers', 'Ausführliche Antworten'],
  longer: ['Detailed answers', 'Ausführliche Antworten'], 'in-depth': ['Detailed answers', 'Ausführliche Antworten'],
  ausführliche: ['Detailed answers', 'Ausführliche Antworten'], lange: ['Detailed answers', 'Ausführliche Antworten'],
  längere: ['Detailed answers', 'Ausführliche Antworten'], detaillierte: ['Detailed answers', 'Ausführliche Antworten'],
  ausführlich: ['Detailed answers', 'Ausführliche Antworten'],
};

const replyLanguages: Values = Object.fromEntries(([
  ['english', 'englisch', 'English', 'Englisch'], ['german', 'deutsch', 'German', 'Deutsch'], ['french', 'französisch', 'French', 'Französisch'],
  ['spanish', 'spanisch', 'Spanish', 'Spanisch'], ['italian', 'italienisch', 'Italian', 'Italienisch'],
] as const).flatMap(([en, de, name, sprache]) => {
  const label: Label = [`${name} replies`, `Antworten auf ${sprache}`];
  return [[en, label], [de, label], [de + 'e', label]];
}));

const v = (values: Values) => `(${alternatives(values)})`;
const often = '(?:(?:really|usually|mostly|normally|always|often|generally) )?';
const oft = '(?:(?:am liebsten|lieber|gern|gerne|meistens|immer|oft|normalerweise|meist) )*';
const when = '(?: (?:whenever|when|where|if) (?:i can|possible))?';
const wann = '(?: (?:wenn|wo|wann) (?:es )?(?:geht|möglich ist|möglich))?';
const daytime = '(?: (?:in the (?:morning|afternoon|evening)s?|every (?:morning|day|evening)|each morning|first thing|with (?:breakfast|lunch|dinner)|after (?:lunch|dinner)|at work))?';
const tageszeit = '(?:(?:morgens|abends|nachmittags|jeden morgen|zum frühstück|am morgen|am abend|nach dem essen) )?';
const drinkVerbs = '(?:like|love|enjoy|prefer|drink|have)';

const forms: Form[] = [
  { slot: 'travel.transport', values: transport, pattern: value => new RegExp(
    `^(?:i ${often}(?:(?:prefer|like|love|enjoy|choose) (?:to travel|travel(?:l?ing)?|going|getting around)|travel|get around) by ${value}${when}` +
    `|i prefer (?:the )?${value}(?: (?:to|over) (?:flying|planes?|driving))?${when}|i ${often}take the ${value}${when}` +
    `|ich (?:reise|fahre|verreise) ${oft}mit (?:dem |der |meinem |meiner )?${value}${wann}|ich (?:fahre|nehme) ${oft}(?:den |die )?${value}${wann}` +
    `|am liebsten (?:reise|fahre) ich mit (?:dem |der )?${value}|ich bevorzuge (?:den |die )?${value})$`, 'u') },
  { slot: 'travel.transport', values: noFlying, pattern: value => new RegExp(
    `^(?:i (?:don['’]t|do not|never|try not to|prefer not to|avoid) (?:to )?(?:${value}|flying)|ich (?:fliege (?:nicht|ungern|nie)|vermeide (?:das )?fliegen|vermeide flüge))$`, 'u') },
  { slot: 'food.equipment', values: kitchen, pattern: value => new RegExp(
    `^(?:i ${often}(?:cook|bake|fry|make (?:most of )?my meals) (?:with|on|in) (?:a|an|my|the) ${value}` +
    `|i (?:have|own|use) (?:a|an) ${value}(?: at home| in my kitchen| for cooking)?|my kitchen has (?:a|an) ${value}` +
    `|ich (?:koche|backe|brate) ${oft}(?:mit|in|auf) (?:einer|einem|einen|meiner|meinem|der|dem) ${value}` +
    `|ich (?:habe|benutze|nutze) (?:einen|eine|ein) ${value}(?: zu hause| in der küche| in meiner küche| zum kochen)?)$`, 'u') },
  { slot: 'food.drink', values: drinks, pattern: value => new RegExp(
    `^(?:i ${often}${drinkVerbs} (?:a )?(?:(?:cup|mug|glass) of )?${value}${daytime}` +
    `|ich trinke ${tageszeit}${oft}${tageszeit}${value}(?: (?:zum frühstück|am morgen|am abend|morgens|abends))?` +
    `|(?:morgens|abends|zum frühstück) trinke ich ${oft}${value}|ich (?:mag|liebe) ${tageszeit}${value}(?: (?:zum frühstück|am morgen|morgens))?)$`, 'u') },
  { slot: 'food.drink', values: milks, pattern: value => new RegExp(
    `^(?:i ${often}(?:like|prefer|take|have|use|want|drink|put) ${value} (?:in|with) my (?:coffee|tea|latte|cereal|muesli)` +
    `|ich (?:nehme|trinke|mag|möchte|tue) ${oft}${value} (?:in den|in meinen|im|in meinem|zum) (?:kaffee|tee|müsli)` +
    `|ich trinke meinen (?:kaffee|tee) ${oft}mit ${value})$`, 'u') },
  { slot: 'format.units', values: units, pattern: value => new RegExp(
    `^(?:i ${often}(?:prefer|use|like|want|work in|think in|measure in|go by)(?: (?:temperatures?|units|measurements|distances|weights) in)? (?:the )?(?:degrees )?${value}` +
    `(?: (?:units|system|measurements|degrees|for temperatures?))?(?: please)?` +
    `|ich (?:bevorzuge|nutze|verwende|benutze|mag|rechne ${oft}in|messe ${oft}in|denke in) (?:das |die |dem )?(?:grad )?${value}(?: (?:einheiten|system|maße|maßeinheiten))?)$`, 'u') },
  { slot: 'food.cuisine', values: cuisines, pattern: value => new RegExp(
    `^(?:i ${often}(?:like|love|enjoy|prefer) ${value} (?:food|cuisine|cooking|dishes)` +
    `|ich (?:mag|liebe|bevorzuge|(?:esse|koche)(?: (?:am liebsten|gern|gerne|oft|meistens))*) (?:die )?${value} (?:essen|gerichte|küche))$`, 'u') },
  { slot: 'format.length', values: lengths, pattern: value => new RegExp(
    `^(?:i (?:prefer|like|want) ${value} (?:answers|replies|responses)|(?:please )?(?:keep|make) (?:your |the )?(?:answers|replies|responses) ${value}` +
    `|ich (?:mag|bevorzuge|möchte|will|hätte gern|hätte gerne) ${value} antworten|antworte (?:mir )?(?:immer |bitte |grundsätzlich )*${value})$`, 'u') },
  { slot: 'format.language', values: replyLanguages, pattern: value => new RegExp(
    `^(?:(?:always |please )?(?:answer|reply|respond|write)(?: to me)? in ${value}|i (?:prefer|like|want) (?:answers|replies|responses) in ${value}` +
    `|i prefer ${value} (?:answers|replies)|antworte (?:mir )?(?:immer |bitte |grundsätzlich )*(?:auf|in) ${value}` +
    `|ich (?:mag|bevorzuge|möchte) (?:antworten (?:auf|in) ${value}|${value} antworten))$`, 'u') },
];

// A reply tone the person prefers, as a statement or a standing instruction: "I prefer a casual tone", "Use a warm,
// direct tone", "Ich bevorzuge einen lockeren Ton". Only the listed tones match (promise audit P22).
const tone = '(?:casual|friendly|warm|direct|formal|informal|neutral|professional|relaxed|polite|plain|conversational|encouraging|gentle|calm|playful|serious|matter-of-fact)';
const tones = `(?:an? )?${tone}(?:(?:,| and|, and) ${tone}){0,2} tone`;
const ton = '(?:lockeren|freundlichen|warmen|herzlichen|direkten|förmlichen|formellen|informellen|sachlichen|neutralen|professionellen|entspannten|höflichen|ruhigen|lässigen|verspielten|ernsten)';
const töne = `${ton}(?:(?:,| und) ${ton}){0,2} ton`;
const replyTone = new RegExp(`^(?:i ${often}(?:prefer|like|want|love) ${tones}(?: in (?:answers|replies|responses))?` +
  `|(?:please )?(?:always )?(?:use|keep|write in|answer in|reply in|respond in|talk to me in) ${tones}(?: with me| in (?:your )?(?:answers|replies|responses))?(?:,? please)?` +
  `|ich (?:bevorzuge|mag|möchte|will|hätte gern|hätte gerne) ${oft}einen ${töne}(?: in antworten)?` +
  `|(?:bitte )?(?:verwende|nutze|benutze|schreib|schreibe|antworte|sprich)(?: mir| mit mir)? (?:bitte |immer )*(?:einen|in einem) ${töne}(?: bitte)?)$`, 'u');

export const replyToneFact = (text: string) => replyTone.test(plainQuotes(text).trim().replace(/\s+/gu, ' ').replace(/[\s.!]+$/u, '').toLowerCase());

const compiled = forms.map(form => ({ ...form, regex: form.pattern(v(form.values)) }));

// The everyday fact a whole sentence states, if it is one of the closed forms above.
export function everydayFact(text: string): EverydayFact | undefined {
  const statement = plainQuotes(text).trim().replace(/\s+/gu, ' ').replace(/[\s.!]+$/u, '').toLowerCase();
  if (statement.length > 120) return;
  for (const form of compiled) {
    const match = form.regex.exec(statement);
    if (!match) continue;
    const value = match.slice(1).find(Boolean);
    const label = value ? form.values[value] : Object.values(form.values)[0];
    if (label) return { slot: form.slot, label };
  }
}
