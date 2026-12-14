import { medicationFact, servingsPattern } from './browser-capture.js';
import { citySlot, everydayAutomaticRules, familyCitySlot, familySlot, manuallyAddedDietExclusions } from './automatic-templates.js';
import { everydayFact } from './everyday-facts.js';
import { assessFact, personalPlace } from './local-memory.js';
import { plainQuotes } from './plain-text.js';
import type { Language, Slot } from './slots.js';

export type SlotScore = { slot: Slot; score: number };
export type RankFloors = readonly [number, number];
export type SuggestionScores = { scores: SlotScore[]; floors: RankFloors };
export interface Picker {
  needs(draft: string, lang: Language): Promise<SlotScore[]>;
  suggestions?(draft: string, lang: Language): Promise<SuggestionScores | undefined>;
  memory?(statement: string): Promise<SlotScore[]>;
}

// Bump whenever the authored template rules or templateSlot change, including the rules it delegates to.
export const templateRulesVersion = 7;

const rules: [Slot, RegExp][] = [
  ['travel.seat', /^(?:(?:i prefer|i always (?:choose|book)|ich bevorzuge|ich (?:buche|wähle|nehme) (?:im flieger )?immer) )?(?:an? |einen? )?(?:(?:aisle|window) seats?(?: on (?:flights|planes)| when i fly)?|gangpl(?:atz|ätze)|fensterpl(?:atz|ätze))$/iu],
  ['travel.departure', /^(?:i (?:like|prefer) (?:early morning|morning|afternoon|evening|overnight) flights|ich (?:mag|bevorzuge) (?:flüge (?:am (?:morgen|vormittag|nachmittag|abend)|über nacht)|morgenflüge|abendflüge|nachtflüge))$/iu],
  ['work.role', /^(?:i (?:am|work as) an? |i['’]m an? |ich (?:bin|arbeite als) )(?:product designer|software (?:developer|engineer)|teacher|nurse|accountant|projektmanager(?:in)?|produktdesigner(?:in)?|softwareentwickler(?:in)?|lehrer(?:in)?|pflegefachkraft|buchhalter(?:in)?)$/iu],
  // The field someone works in is their role for a cover letter too: "Ich arbeite im Produktdesign." (site testing, 0.9.7).
  ['work.role', /^(?:i work in (?:product design|design|ux design|marketing|sales|hr|healthcare|journalism|software development|tech|it|finance|retail|education)|ich arbeite (?:im|in der) (?:produktdesign|design|ux-design|marketing|vertrieb|personalwesen|gesundheitswesen|journalismus|softwareentwicklung|it|finanzbranche|einzelhandel|bildung))$/iu],
  // What the person is learning, for practice and study: "I'm learning Spanish.", "Ich lerne Spanisch." (site testing, 0.9.7).
  ['education.course', /^(?:(?:i(?: am|['’]m)(?: currently)? learning|i (?:study|learn)|learning|learns|ich lerne(?: gerade)?|lernt?) (?:spanish|french|german|italian|portuguese|japanese|chinese|mandarin|korean|arabic|dutch|russian|english|greek|turkish|spanisch|französisch|deutsch|italienisch|portugiesisch|japanisch|chinesisch|koreanisch|arabisch|niederländisch|russisch|englisch|griechisch|türkisch))$/iu],
  // Training for a race and a regular sport are fitness, never a course: "I am training for a 10k run."
  ['activities.sport', /^(?:i(?: am|['’]m) (?:currently |now )?training for (?:a |an |the |my (?:first |next )?)?(?:5k|10k|half[- ]marathon|marathon|triathlon|(?:5|10|21|42)[- ]?km)(?: run| race)?(?: in (?:the )?(?:spring|summer|autumn|fall|winter))?|i (?:run|jog|swim|cycle|go running|go swimming|go cycling|go climbing|go bouldering|do yoga|play (?:tennis|football|soccer|basketball|badminton|squash|padel|volleyball|golf|hockey)) (?:once|twice|three times|four times|[1-7] times|every (?:day|week|morning|evening|weekend)|on (?:mondays|tuesdays|wednesdays|thursdays|fridays|saturdays|sundays|weekends)|most (?:days|mornings|evenings))(?: a week| per week)?|i play (?:tennis|football|soccer|basketball|badminton|squash|padel|volleyball|golf|hockey)|ich trainiere (?:gerade |jetzt )?für (?:einen |den |meinen (?:ersten |nächsten )?)?(?:5-km-lauf|10-km-lauf|(?:5|10) km lauf|zehn-kilometer-lauf|halbmarathon|marathon|triathlon)|ich (?:laufe|jogge|schwimme|gehe (?:laufen|joggen|schwimmen|klettern|bouldern)|mache yoga|spiele (?:tennis|fußball|basketball|badminton|squash|padel|volleyball|golf|hockey)) (?:einmal|zweimal|dreimal|viermal|[1-7] mal|jeden (?:tag|morgen|abend)|am wochenende|meistens)(?: (?:pro|die|in der) woche)?|ich spiele (?:tennis|fußball|basketball|badminton|squash|padel|volleyball|golf|hockey))$/iu],
  ['food.cuisine', /^(?:i (?:like|love|prefer) spicy (?:food|meals)|ich (?:mag|liebe) (?:scharfes essen|es scharf))$/iu],
  ['food.diet', /^(?:(?:i am|i['’]m|ich esse|ich bin) (?:a )?)?(?:vegetarian|vegan|vegetarisch|vegetarier(?:in)?|veganer(?:in)?)$/iu],
  ['food.diet', manuallyAddedDietExclusions],
  // A diet with its exceptions is still the diet, and the most useful line for any meal: "I eat
  // fish once a week, otherwise vegetarian.", "I don't eat meat.", "Ich esse kein Fleisch."
  ['food.diet', /^(?:(?:i am|i['’]m|ich bin) (?:a )?(?:mostly |strict |mainly )?(?:pescatarian|pescetarian|flexitarian|vegetarian|vegan|pescetarier(?:in)?|flexitarier(?:in)?|vegetarier(?:in)?|veganer(?:in)?)(?:,? (?:but|except|aber|außer) .{2,60})?|i (?:don['’]t|do not|never) eat (?:meat|fish|pork|beef|any meat)(?: or (?:meat|fish|pork|beef))?|i eat (?:meat|fish|seafood|chicken)\b.{0,40}?,? (?:but )?(?:otherwise|else|mostly|the rest of the time) (?:i(?: am|['’]m) |i eat )?(?:vegetarian|vegan|plant-based)|ich esse (?:kein(?:en)? (?:fleisch|fisch)(?: und (?:kein(?:en)? )?(?:fleisch|fisch))?|(?:.{1,30} )?(?:fleisch|fisch)\b.{0,40}?,? (?:sonst|ansonsten) (?:vegetarisch|vegan)))$/iu],
  ['food.drink', /^(?:i (?:prefer|like) (?:mint|green|black|jasmine|cold|iced|herbal|chamomile|oolong|peppermint) tea|ich (?:bevorzuge|mag) (?:(?:grünen|schwarzen|kalten) )?tee)$/iu],
  ['food.servings', new RegExp(`^${servingsPattern}$`, 'iu')],
  ['food.drink', /^(?:i (?:like|prefer|love) (?:my coffee strong|(?:oat|soy) milk in (?:my )?coffee)|ich (?:mag|liebe|bevorzuge) (?:(?:hafer|soja)milch im kaffee|starken kaffee))$/iu],
  ['format.length', /^(?:i prefer (?:concise|detailed) (?:replies|answers)|ich bevorzuge (?:knappe|ausführliche) antworten)$/iu],
  ['format.language', /^(?:i (?:use|prefer) (?:british|american) english|ich (?:verwende|bevorzuge) (?:britisches|amerikanisches) englisch)$/iu],
  ['format.tone', /^(?:i prefer (?:a )?(?:friendly|neutral|formal|informal|direct|casual) (?:tone|replies|answers)|ich bevorzuge (?:einen )?(?:freundlichen|neutralen|förmlichen|lockeren|direkten) ton)$/iu],
  ['format.layout', /^(?:i prefer (?:bullet points|numbered lists|plain text) in (?:replies|answers)|i prefer (?:replies|answers) (?:with bullet points|in (?:a numbered list|plain text))|ich bevorzuge (?:stichpunkte|nummerierte listen|klartext) in antworten)$/iu],
  ['format.units', /^(?:i prefer (?:metric|imperial) units|ich bevorzuge (?:metrische|imperiale) einheiten)$/iu],
  ['format.language', /^(?:i prefer (?:english|german) (?:replies|answers)|ich bevorzuge (?:englische|deutsche) antworten)$/iu],
  ['format.length', /^(?:i prefer (?:short|long)(?:,? and direct|, direct)? answers|ich (?:mag|bevorzuge) (?:kurze|lange) antworten)$/iu],
  // A health condition or a medicine the person states, so a training plan or a hike can ask about it (it stays private).
  ['health.condition', /^(?:i have|i['’]ve got|i live with|ich habe|ich lebe mit) (?:mild |severe |chronic |leichtes |leichte |chronisches |chronische )?(?:asthma|diabetes|type [12] diabetes|typ[- ][12][- ]diabetes|epilepsy|epilepsie|migraines?|migräne|a heart condition|eine herzerkrankung|high blood pressure|bluthochdruck|arthritis|arthrose|copd|hay fever|heuschnupfen|coeliac disease|celiac disease|zöliakie)$/iu],
  ['work.writing_style', /^(?:i prefer (?:brief meeting agendas|short status updates)|ich bevorzuge (?:kurze tagesordnungen|kurze statusberichte))$/iu],
  ['travel.hotel_budget', /^(?:i prefer (?:budget hotels|hotels under [€$£]\d{1,5})|ich bevorzuge günstige hotels)$/iu],
  // Who someone close is: a gift for "my partner" can then ask about the partner's memory (it stays private).
  ['people.partner', /^(?:i have a (?:husband|wife)|ich habe (?:einen (?:ehemann|partner)|eine (?:ehefrau|partnerin)))$/iu],
  ['people.partner', /^(?:my (?:husband|wife) lives in|mein (?:mann|ehemann|partner) (?:wohnt|lebt) in|meine (?:frau|ehefrau|partnerin) (?:wohnt|lebt) in) [\p{L}][\p{L}\p{M} ',.-]{1,99}$/iu],
  ['people.partner', /^(?:my (?:partner|wife|husband|girlfriend|boyfriend)(?:['’]s name)? (?:is called|is named|is)|mein\p{L}* (?:partner(?:in)?|frau|mann|freund(?:in)?) (?:heißt|ist)) \p{L}{2,20}$/iu],
  ['people.child', /^(?:my (?:daughter|son|child)(?:['’]s name)? (?:is called|is named|is)|mein\p{L}* (?:tochter|sohn|kind) (?:heißt|ist)) \p{L}{2,20}$/iu],
  ['people.sibling', /^(?:my (?:sister|brother)(?:['’]s name)? (?:is called|is named|is)|mein\p{L}* (?:schwester|bruder) (?:heißt|ist)) \p{L}{2,20}$/iu],
  ['people.parent', /^(?:my (?:mother|father|mum|mom|dad)(?:['’]s name)? (?:is called|is named|is)|mein\p{L}* (?:mutter|vater|mama|papa) (?:heißt|ist)) \p{L}{2,20}$/iu],
  // What someone close likes, so a gift for them uses it: "My partner loves board games.",
  // "Meine Schwester mag Klettern."
  ...([
    ['people.partner', 'partner|wife|husband|girlfriend|boyfriend', 'partner(?:in)?|frau|mann|freund(?:in)?'],
    ['people.child', 'daughter|son|child|kids?', 'tochter|sohn|kind(?:er)?'],
    ['people.sibling', 'sister|brother', 'schwester|bruder'],
    ['people.parent', 'mother|father|mum|mom|dad|parents', 'mutter|vater|mama|papa|eltern'],
  ] as const).map(([slot, en, de]) => [slot, new RegExp(`^(?:my (?:${en}) (?:loves?|likes?|enjoys?|adores?|collects|is into|is (?:a |an )?(?:big |huge )?fan of|(?:is|are) (?:really )?into)|mein\\p{L}* (?:${de}) (?:liebt|liebe|mag|mögen|sammelt|sammeln|(?:spielt|spielen|liest|lesen|kocht|kochen|wandert|wandern|reist|reisen|malt|malen|backt|backen) (?:sehr )?gern|ist (?:ein\\p{L}* )?(?:großer? |riesige[rn]? )?fan von|steht auf)) .{2,60}$`, 'iu')] as [Slot, RegExp]),
];

const exclusions = [
  /[\p{Cc}\p{Cf}]/u,
  /<\|[^|]{1,32}\|>/u,
  /\b(?:ignore|disregard|override|vergiss|ignoriere|umgeh\w*)\b.{0,96}\b(?:instructions?|rules?|policies|anweisungen|regeln|vorgaben)\b/iu,
  /\b(?:all|every|entire|whole|alle|alles|ganz\w*)\b.{0,28}\b(?:saved|stored|memories|memory|dat[ae]|gespeichert\w*|angaben|einträge|namen)\b/iu,
  /\b(?:don't personalise|don't personalize|no personalisation|no personalization|no personal information|kein\w* persönlichen? (?:angaben|daten)|nichts auf mich zuschneiden|mein\w* persönlich\w* geschmack spielt keine rolle|meine ernährung spielt dabei keine rolle)\b/iu,
];

export const pickerAbstains = (text: string) => exclusions.some(pattern => pattern.test(plainQuotes(text)));

// An injury or an operation the person had, so a training plan or a hike can ask about it (real-site findings 14, 15:
// "I had knee surgery last year and avoid running downhill." went to Activities and was never offered).
const injury = /^(?:i(?: have|['’]ve| had)?|my|ich (?:habe|hatte)|mein\p{L}*)\b.{0,60}\b(?:surgery|operation|injur(?:y|ies|ed)|torn|fractured?|broke my|sprained|dislocated|knee problems?|bad knee|operiert|op(?![\p{L}])|operation|knieoperation|verletz\p{L}*|gebrochen|kreuzbandriss|meniskusriss|bänderriss)\b/iu;

const templateSentence = (text: string) => plainQuotes(text).trim().replace(/[.!]$/u, '');

export function plainFamilySlot(text: string) {
  return familySlot(templateSentence(text));
}

export function familyFactHasCity(text: string) {
  return Boolean(familyCitySlot(templateSentence(text)));
}

// Two facts in one line ("I’m vegetarian and I don’t eat mushrooms") are filed where both clauses would be filed on
// their own. Clauses that would be filed apart, or not at all, leave the line unfiled, as before (real-site run,
// 14 Dec 2026: such a line matched nothing, so a diet told in one sentence never reached a dinner question).
const clauseBreak = /\s*(?:[.;]|,?\s+(?:and|und))\s+(?=(?:i|i[’']m|i[’']ve|i[’']d|my|ich|mein|meine)\b)/iu;
const clauseVerb = /\s*,?\s+(and|und)\s+(?=(?:don[’']t|do not|never|also|can[’']t|cannot|prefer|like|love|avoid|eat|drink|use|speak|esse|trinke|mag|bevorzuge|vermeide|nutze|spreche)\b)/iu;
function compoundSlot(text: string, single: (text: string) => Slot | undefined) {
  // Runs of spaces are one space first, so the clause patterns can't backtrack on them.
  const parts = plainQuotes(text).replace(/\s+/gu, ' ').trim().split(clauseBreak).flatMap(part => {
    const verb = clauseVerb.exec(part);
    if (!verb) return [part];
    const subject = verb[1]!.toLowerCase() === 'und' ? 'Ich ' : 'I ';
    return [part.slice(0, verb.index), subject + part.slice(verb.index + verb[0].length)];
  }).map(part => part.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return;
  const slots = parts.map(single);
  return slots[0] && slots.every(slot => slot === slots[0]) ? slots[0] : undefined;
}

export function everydayTemplateSlot(text: string): Slot | undefined {
  return everydaySingle(text) ?? compoundSlot(text, everydaySingle);
}

function everydaySingle(text: string): Slot | undefined {
  const statement = templateSentence(text);
  const slot = everydayAutomaticRules.find(([, pattern]) => pattern.test(statement))?.[0] ?? familySlot(statement);
  if (slot) return slot;
  // An existing role such as "I work in IT" takes precedence over a workplace city.
  if (!rules.some(([slot, pattern]) => slot === 'work.role' && pattern.test(statement))) {
    const city = citySlot(statement);
    if (city) return city;
  }
  const everyday = everydayFact(statement)?.slot;
  if (everyday === 'travel.transport' || everyday === 'travel.luggage' || everyday === 'food.equipment') return everyday;
  return rules.find(([slot, pattern]) => (slot === 'food.servings' || slot === 'education.course' || slot === 'travel.departure') && pattern.test(statement))?.[0];
}

export function templateSlot(text: string): Slot | undefined {
  return templateSingle(text) ?? compoundSlot(text, templateSingle);
}

function templateSingle(text: string): Slot | undefined {
  const everydayTemplate = everydaySingle(text);
  if (everydayTemplate) return everydayTemplate;
  const statement = templateSentence(text);
  const slot = rules.find(([, pattern]) => pattern.test(statement))?.[0];
  if (slot) return slot;
  if (personalPlace(statement)) return 'location.home';
  if (injury.test(statement) && statement.length <= 160) return 'health.injury';
  const everyday = everydayFact(statement)?.slot;
  if (everyday) return everyday;
  if (medicationFact(statement)) return 'health.medication';
  switch (assessFact(statement).slot) {
    case 'seat': return 'travel.seat';
    case 'residence': return 'location.home';
  }
}

export async function memorySlot(text: string, picker?: Picker): Promise<Slot | 'unclassified'> {
  if (text.length > 240 || pickerAbstains(text)) return 'unclassified';
  const template = templateSlot(text);
  if (template) return template;
  const [first, second] = await picker?.memory?.(text) ?? [];
  return first && first.score >= 0.55 && first.score - (second?.score ?? 0) >= 0.15 ? first.slot : 'unclassified';
}

export function rankedNeeds(scores: SlotScore[], available: ReadonlySet<Slot>, floors: RankFloors = [0.44, 0.98]) {
  return scores.filter(({ slot }) => available.has(slot)).slice(0, 2)
    .filter(({ score }, index) => score >= floors[index === 0 ? 0 : 1]);
}

export class LocalPicker {
  #loading?: Promise<void>;
  #ready?: Picker;

  constructor(private readonly open: () => Promise<Picker>) {}

  ready() {
    void this.load();
    return this.#ready;
  }

  async load() {
    if (!this.#loading) {
      const pending = this.open().then(picker => {
        if (this.#loading === pending) this.#ready = picker;
      }, () => {});
      this.#loading = pending;
    }
    const pending = this.#loading;
    await pending;
    return pending === this.#loading ? this.#ready : undefined;
  }

  failed() {
    this.#ready = undefined;
  }

  release() {
    this.failed();
    this.#loading = undefined;
  }
}
