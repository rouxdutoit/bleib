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
  'flat white': ['Flat white', 'Flat White'], 'flat whites': ['Flat white', 'Flat White'], latte: ['Latte', 'Latte'], lattes: ['Latte', 'Latte'],
  // Coffee made with oat milk: "I drink oat flat whites." (classifier gaps, 0.9.8).
  'oat flat white': ['Oat flat white', 'Flat White mit Hafermilch'], 'oat flat whites': ['Oat flat white', 'Flat White mit Hafermilch'],
  'oat latte': ['Oat latte', 'Latte mit Hafermilch'], 'oat lattes': ['Oat latte', 'Latte mit Hafermilch'],
  'oat milk latte': ['Oat latte', 'Latte mit Hafermilch'], 'oat milk lattes': ['Oat latte', 'Latte mit Hafermilch'],
  'oat cappuccino': ['Oat cappuccino', 'Cappuccino mit Hafermilch'], 'oat cappuccinos': ['Oat cappuccino', 'Cappuccino mit Hafermilch'], 'café au lait': ['Café au lait', 'Milchkaffee'],
  'cafe au lait': ['Café au lait', 'Milchkaffee'], milchkaffee: ['Café au lait', 'Milchkaffee'], 'oat milk': ['Oat milk', 'Hafermilch'], hafermilch: ['Oat milk', 'Hafermilch'],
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
}).concat(([
  // A variety of English is still an answer language: "Always answer in British English" (loop-2 P1-5).
  ['british', 'britisch', 'British English', 'britischem Englisch', 'uk'], ['american', 'amerikanisch', 'American English', 'amerikanischem Englisch', 'us'],
] as const).flatMap(([en, de, name, sprache, short]) => {
  const label: Label = [`${name} replies`, `Antworten auf ${sprache}`];
  return [`${en} english`, `${short} english`, `${en} spelling`, `${de}em englisch`, `${de}es englisch`, `${de}e rechtschreibung`].map(key => [key, label]);
})));

// How the person packs for a trip: "Carry-on only", "I travel with hand luggage only", "Nur Handgepäck" (promise audit 2 N02).
const luggage: Values = {
  'carry-on': ['Carry-on only', 'Nur Handgepäck'], 'carry on': ['Carry-on only', 'Nur Handgepäck'],
  'hand luggage': ['Carry-on only', 'Nur Handgepäck'], 'hand baggage': ['Carry-on only', 'Nur Handgepäck'],
  'cabin bag': ['Carry-on only', 'Nur Handgepäck'], handgepäck: ['Carry-on only', 'Nur Handgepäck'],
};

// Foods the person likes, so "Ich mag dunkle Schokolade" is as everyday as "I like dark chocolate" (loop-2 P1-5).
const sweets: Values = {
  'dark chocolate': ['Dark chocolate', 'Dunkle Schokolade'], 'dunkle schokolade': ['Dark chocolate', 'Dunkle Schokolade'],
  zartbitterschokolade: ['Dark chocolate', 'Dunkle Schokolade'], 'milk chocolate': ['Milk chocolate', 'Vollmilchschokolade'],
  vollmilchschokolade: ['Milk chocolate', 'Vollmilchschokolade'], 'white chocolate': ['White chocolate', 'Weiße Schokolade'],
  'weiße schokolade': ['White chocolate', 'Weiße Schokolade'], chocolate: ['Chocolate', 'Schokolade'], schokolade: ['Chocolate', 'Schokolade'],
  'ice cream': ['Ice cream', 'Eis'], eis: ['Ice cream', 'Eis'], cake: ['Cake', 'Kuchen'], kuchen: ['Cake', 'Kuchen'],
  cheesecake: ['Cheesecake', 'Käsekuchen'], käsekuchen: ['Cheesecake', 'Käsekuchen'], desserts: ['Desserts', 'Desserts'],
  nachtisch: ['Desserts', 'Desserts'], sweets: ['Sweets', 'Süßigkeiten'], süßigkeiten: ['Sweets', 'Süßigkeiten'],
  liquorice: ['Liquorice', 'Lakritz'], licorice: ['Liquorice', 'Lakritz'], lakritz: ['Liquorice', 'Lakritz'], marzipan: ['Marzipan', 'Marzipan'],
  pastries: ['Pastries', 'Gebäck'], gebäck: ['Pastries', 'Gebäck'],
};
const dishes: Values = {
  pasta: ['Pasta', 'Pasta'], pizza: ['Pizza', 'Pizza'], sushi: ['Sushi', 'Sushi'], curry: ['Curry', 'Curry'], ramen: ['Ramen', 'Ramen'],
  noodles: ['Noodles', 'Nudeln'], nudeln: ['Noodles', 'Nudeln'], 'spicy food': ['Spicy food', 'Scharfes Essen'],
  'scharfes essen': ['Spicy food', 'Scharfes Essen'], cheese: ['Cheese', 'Käse'], käse: ['Cheese', 'Käse'], salad: ['Salad', 'Salat'],
  salads: ['Salad', 'Salat'], salat: ['Salad', 'Salat'], soup: ['Soup', 'Suppe'], soups: ['Soup', 'Suppe'], suppe: ['Soup', 'Suppe'],
  suppen: ['Soup', 'Suppe'], fish: ['Fish', 'Fisch'], fisch: ['Fish', 'Fisch'], seafood: ['Seafood', 'Meeresfrüchte'],
  meeresfrüchte: ['Seafood', 'Meeresfrüchte'], tofu: ['Tofu', 'Tofu'], fruit: ['Fruit', 'Obst'], obst: ['Fruit', 'Obst'],
  // How hot someone likes food: "Ich esse gern scharf.", "Ich mag es scharf.", "I like it spicy." (site testing, 0.9.8).
  spicy: ['Spicy food', 'Scharfes Essen'], 'it spicy': ['Spicy food', 'Scharfes Essen'], 'spicy dishes': ['Spicy food', 'Scharfes Essen'],
  'spicy meals': ['Spicy food', 'Scharfes Essen'], scharf: ['Spicy food', 'Scharfes Essen'], 'es scharf': ['Spicy food', 'Scharfes Essen'],
  'scharfe gerichte': ['Spicy food', 'Scharfes Essen'], 'scharfes': ['Spicy food', 'Scharfes Essen'],
  vegetables: ['Vegetables', 'Gemüse'], gemüse: ['Vegetables', 'Gemüse'], mushrooms: ['Mushrooms', 'Pilze'], pilze: ['Mushrooms', 'Pilze'],
  olives: ['Olives', 'Oliven'], oliven: ['Olives', 'Oliven'], avocado: ['Avocado', 'Avocado'], avocados: ['Avocado', 'Avocado'],
};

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
    `|i ${often}(?:drink|have|take|like|prefer) (?:my )?(?:coffee|tea|lattes?|cappuccinos?|flat whites?) with ${value}` +
    `|ich (?:nehme|trinke|mag|möchte|tue) ${oft}${value} (?:in den|in meinen|im|in meinem|zum) (?:kaffee|tee|müsli)` +
    // "Ich trinke Kaffee mit Hafermilch." as well as "… meinen Kaffee …" (classifier gaps, 0.9.8).
    `|ich (?:trinke|mag|nehme) ${oft}(?:meinen |den )?(?:kaffee|tee|latte|cappuccino|flat white) ${oft}mit ${value})$`, 'u') },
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
    `|i prefer ${value} (?:answers|replies)|(?:always |please )?use ${value}|antworte (?:mir )?(?:immer |bitte |grundsätzlich )*(?:auf|in) ${value}` +
    `|(?:bitte )?(?:verwende|benutze|nutze|schreib|schreibe) (?:immer |bitte )*(?:in )?${value}` +
    `|ich (?:mag|bevorzuge|möchte) (?:antworten (?:auf|in) ${value}|${value} antworten)` +
    // The language the person writes in is the one answers should come back in: "I write in British English." (loop 3 P2-1).
    `|i ${often}(?:write|speak)(?: to (?:you|ais?|chatbots?))? in ${value}|ich (?:schreibe|spreche) ${oft}(?:mit (?:dir|ki|kis) )?(?:auf|in) ${value})$`, 'u') },
  { slot: 'travel.luggage', values: luggage, pattern: value => new RegExp(
    `^(?:${value}(?: (?:luggage|bags?|baggage))? only|only ${value}(?: (?:luggage|bags?|baggage))?` +
    `|i ${often}(?:only )?(?:travel|fly|go|pack) (?:with )?(?:only )?(?:a )?${value}(?: (?:luggage|bags?|baggage))?(?: only)?` +
    `|i ${often}(?:only )?(?:take|bring|use) (?:a )?${value}(?: (?:luggage|bags?|baggage))?(?: only)?|i (?:never|don['’]t|do not) check (?:a )?bags?` +
    `|i ${often}prefer (?:to travel with )?(?:a )?${value}(?: (?:luggage|bags?|baggage))?(?: only)?` +
    `|nur ${value}|ich (?:reise|fliege|verreise) ${oft}nur mit ${value}|ich nehme ${oft}nur ${value} mit|ich gebe ${oft}kein gepäck auf` +
    `|ich bevorzuge ${oft}(?:nur )?${value})$`, 'u') },
  { slot: 'food.dessert', values: sweets, pattern: value => new RegExp(
    `^(?:i ${often}(?:like|love|enjoy|prefer) ${value}|my (?:favorite|favourite) (?:dessert|sweet|treat|snack) is ${value}` +
    `|ich (?:mag|liebe|esse|nasche) ${oft}${value}|mein (?:lieblingsdessert|lieblingsnachtisch) ist ${value})$`, 'u') },
  { slot: 'food.cuisine', values: dishes, pattern: value => new RegExp(
    `^(?:i ${often}(?:like|love|enjoy|prefer) ${value}|my (?:favorite|favourite) (?:food|dish|meal) is ${value}` +
    `|ich (?:mag|liebe|esse) ${oft}${value}|(?:mein lieblingsessen|meine lieblingsspeise) (?:ist|sind) ${value})$`, 'u') },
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

// How the person likes answers laid out, as a standing instruction or statement: bullet points, no emojis, step by step,
// examples, sources, plain language, "du" (loop-2 P1-5). Only these closed forms match.
const replyStyle = new RegExp('^(?:' + [
  `(?:please )?(?:always )?(?:use|answer in|reply in|respond in|write in|give me answers in|format answers as) (?:short )?(?:bullet points|bullets|lists|tables)`,
  `i ${often}(?:prefer|like|want) (?:answers in |replies in )?(?:bullet points|bullets|tables|step-by-step (?:answers|explanations|instructions)|examples|plain language)`,
  `(?:please )?(?:don['’]t|do not|never) use (?:any )?emojis?|(?:please )?(?:no|avoid) emojis?(?: please)?|(?:answer|reply|write) without emojis?|i prefer no emojis?`,
  `(?:please )?(?:always )?(?:explain|answer|walk me through (?:it|things)|go) step by step`,
  `(?:please )?(?:always )?(?:include|give|add|show) (?:me )?(?:code )?examples|(?:please )?(?:always )?(?:cite|include|give|add|link) (?:your )?sources`,
  `(?:please )?(?:always )?(?:use|write in|answer in|explain things in) (?:plain|simple) (?:english|language|words)|(?:please )?(?:always )?explain things simply`,
  `(?:please )?(?:always )?(?:start|lead) with the answer|(?:please )?(?:always )?get (?:straight )?to the point|(?:please )?no small talk`,
  `(?:bitte )?(?:antworte|schreib|schreibe) (?:mir )?(?:immer |bitte )*in (?:stichpunkten|aufzählungen|tabellen)|ich (?:mag|bevorzuge|möchte) ${oft}(?:antworten in )?(?:stichpunkte|stichpunkten|aufzählungen|tabellen|beispiele)`,
  `(?:bitte )?(?:verwende|benutze|nutze) (?:immer |bitte )*(?:stichpunkte|aufzählungen|tabellen|einfache sprache|einfache wörter)`,
  `(?:bitte )?keine emojis?(?: bitte)?|(?:bitte )?(?:verwende|benutze|nutze) (?:bitte )?keine emojis?|(?:antworte|schreib|schreibe) (?:mir )?(?:bitte )?ohne emojis?`,
  `(?:bitte )?(?:erkläre|erklär|antworte) (?:mir )?(?:es |alles |dinge )?(?:immer |bitte )*(?:schritt für schritt|einfach)`,
  `(?:bitte )?(?:gib|zeig|nenne) (?:mir )?(?:immer |bitte )*(?:code-?)?beispiele|(?:bitte )?(?:nenne|gib) (?:immer |bitte )*(?:deine )?quellen(?: an)?`,
  `(?:bitte )?(?:komm|komme) (?:immer |bitte )*(?:direkt |gleich )?zur sache|(?:bitte )?kein smalltalk`,
  `(?:bitte )?(?:duz|duze) mich|(?:bitte )?sprich mich mit du an|du kannst mich duzen|(?:bitte )?(?:siez|sieze) mich|(?:bitte )?sprich mich mit sie an`,
].join('|') + ')$', 'u');

// Devices and daily routines people mention about themselves: "I use a MacBook Pro.", "I read before bed." / "Ich
// benutze ein iPhone.", "Ich lese abends." They name an everyday category, never Private (loop 3 P2-1). Closed lists only.
const deviceName = '(?:macbook(?: pro| air)?|imac|mac(?: mini| studio| pro)?|iphone(?: \\d{1,2})?(?: pro(?: max)?| plus| mini)?|ipad(?: pro| air| mini)?|apple watch' +
  '|android(?: phone| tablet)?|pixel(?: \\d{1,2})?(?: pro)?|samsung galaxy(?: [\\p{L}\\d]{1,6})?|galaxy phone|windows (?:laptop|pc|computer)|thinkpad|chromebook|surface(?: pro| laptop)?' +
  '|linux(?: laptop| pc)?|kindle|e-reader|android-handy|android-smartphone|windows-laptop|windows-pc)';
const deviceUse = new RegExp(`^(?:i ${often}(?:use|have|own|work on|work with|type on|write on) (?:an? |my )?${deviceName}(?: (?:at work|at home|for work|every day|daily))?` +
  `|my (?:laptop|phone|computer|tablet) is (?:an? )?${deviceName}` +
  `|ich (?:nutze|benutze|verwende|habe|arbeite (?:mit|an|auf)) ${oft}(?:ein(?:en|em)? |mein(?:en|em)? )?${deviceName}(?: (?:bei der arbeit|zu hause|jeden tag|täglich))?` +
  `|mein (?:laptop|handy|computer|tablet|rechner) ist (?:ein )?${deviceName})$`, 'u');
const routineWhen = '(?: (?:before bed|before (?:going to )?sleep|in the (?:morning|evening)s?|every (?:morning|evening|day|night|weekend)|at night|on weekends|after work|before work|daily|most days))';
const routineAct = '(?:read(?: the news| the paper| a newspaper| the newspaper)?|meditate|journal|stretch|go for (?:a )?(?:walk|run|swim)s?|take (?:a )?walks?|walk|run|jog|swim|do yoga|go to the gym|work out|cook|listen to (?:podcasts|music|audiobooks)|play (?:the )?(?:piano|guitar))';
const zeit = '(?: (?:vor dem schlafen(?:gehen)?|morgens|abends|jeden (?:morgen|abend|tag)|am wochenende|nach der arbeit|vor der arbeit|täglich))';
const routine = new RegExp(`^(?:i ${often}${routineAct}${routineWhen}+` +
  `|ich ${oft}(?:lese(?: (?:die )?(?:nachrichten|zeitung))?|meditiere|gehe (?:spazieren|joggen|schwimmen|laufen|ins fitnessstudio)|jogge|laufe|schwimme|mache yoga|dehne mich|koche|höre (?:podcasts|musik|hörbücher)|spiele (?:klavier|gitarre))${zeit}+` +
  `|ich ${oft}lese${zeit}+ (?:die )?(?:nachrichten|zeitung)` +
  `|(?:morgens|abends|vor dem schlafen(?:gehen)?|jeden (?:morgen|abend|tag)) (?:lese|meditiere|jogge|laufe|schwimme|koche) ich(?: (?:die )?(?:nachrichten|zeitung))?)$`, 'u');
export const everydayDevice = (text: string) => deviceUse.test(statement(text));
export const everydayRoutine = (text: string) => routine.test(statement(text));

const statement = (text: string) => plainQuotes(text).trim().replace(/\s+/gu, ' ').replace(/[\s.!]+$/u, '').toLowerCase();
export const replyStyleFact = (text: string) => replyTone.test(statement(text)) || replyStyle.test(statement(text));
// How AIs should answer: length, units, language, tone and layout. An import groups these as preferences, whichever list
// the AI put them in, so the reveal's count agrees with its headings (loop 3 P2-1).
export const answerStyle = (text: string) => replyStyleFact(text) || Boolean(everydayFact(text)?.slot.startsWith('format.'));

const compiled = forms.map(form => ({ ...form, regex: form.pattern(v(form.values)) }));

// The everyday fact a whole sentence states, if it is one of the closed forms above.
export function everydayFact(text: string): EverydayFact | undefined {
  const sentence = statement(text);
  if (sentence.length > 120) return;
  for (const form of compiled) {
    const match = form.regex.exec(sentence);
    if (!match) continue;
    const value = match.slice(1).find(Boolean);
    const label = value ? form.values[value] : Object.values(form.values)[0];
    if (label) return { slot: form.slot, label };
  }
}
