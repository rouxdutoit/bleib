import type { SlotScore } from './picker.js';
import type { Language, Slot } from './slots.js';

type Patterns = Readonly<Record<Language, RegExp>>;
type Family = {
  label: Readonly<Record<Language, string>>;
  intent: Patterns;
  slots: readonly Slot[];
  when?: readonly (readonly [Patterns, ...Slot[]])[];
};

const exclude: Patterns = {
  en: /\b(?:rewrite|translate|copy[ -]?edit|proofread)\b.{0,160}\b(?:exactly|verbatim|without (?:adding|changing)|as[- ]is)\b|\b(?:everything you need is below|no (?:personal |extra )?details (?:added|needed)|(?:use|using|with|only) placeholders|do not add (?:any |personal )?(?:details|information)|don['’]t add (?:any |personal )?(?:details|information))\b/u,
  de: /(?:umschreib\p{L}*|übersetz\p{L}*|korrigier\p{L}*|lektorier\p{L}*).{0,160}(?:wortgetreu|wörtlich|genau so|unverändert|ohne (?:zusätze|änderungen))|\b(?:alles (?:nötige|was du brauchst) steht (?:hier|unten)|keine (?:persönlichen |weiteren )?(?:angaben|details) (?:ergänzen|hinzufügen)|(?:mit|nur) platzhaltern?|benutz\p{L}* platzhalter)\b/u,
};

const editOnly: Patterns = {
  en: /^(?:(?:please|can you) )?(?:rewrite|translate|copy[ -]?edit|proofread|summari[sz]e|define|explain the term|what (?:is|are))\b/u,
  de: /^(?:bitte )?(?:übersetz\p{L}*|korrigier\p{L}*|lektorier\p{L}*|schreib .{1,80} um|fass .{1,80} zusammen|was bedeutet|was (?:ist|sind))\b/u,
};

const families = [
  {
    label: { en: 'Trip planning', de: 'Reiseplanung' },
    intent: {
      en: /\b(?:plan(?:ning)?|find|book|organise|organize|recommend)\b.{0,55}\b(?:trip|holiday|vacation|flights?|fligths?|fly|flying|hotels?|itinerary|weekend (?:in|to|away|trip))\b|^(?:flights?|hotels?) (?:to|from|in)\b/u,
      de: /(?:plan\p{L}*|buch\p{L}*|such\p{L}*|find\p{L}*|empfiehl\p{L}*).{0,55}(?:\breise\p{L}*|\bfl[uü]g\p{L}*|\bhotel\p{L}*|wochenende (?:in|nach)|kurztrip)|^fl[uü]g\p{L}* (?:nach|ab|von)\b|\bflieg\p{L}*\b.{0,100}\b(?:was sollte|wo kann|wie buch)\p{L}*/u,
    },
    slots: [],
    when: [
      [{ en: /\b(?:flights?|fligths?|flying|plane|trip|vacation|holiday|weekend (?:in|to|away|trip))\b/u, de: /\b(?:fl[uü]g\p{L}*|flieg\p{L}*|flugzeug|reise\p{L}*|kurztrip|wochenende (?:in|nach))\b/u }, 'travel.seat'],
      [{ en: /\b(?:trip|vacation|holiday|weekend|meal|food|eat|restaurant)\b/u, de: /\b(?:reise\p{L}*|kurztrip|wochenende|essen|restaurant)\b/u }, 'food.diet'],
      [{ en: /\b(?:hotels?|accommodation|where to stay|overnight)\b/u, de: /\b(?:hotels?|unterkunft|übernacht\p{L}*)\b/u }, 'travel.hotel_budget'],
      [{ en: /\b(?:from home|near me|my (?:home )?airport|closest airport)\b/u, de: /\b(?:von zu hause|ab zuhause|in meiner nähe|mein\p{L}* (?:heim)?flughafen|nächsten flughafen)\b/u }, 'location.home'],
    ],
  }, {
    label: { en: 'Meal planning', de: 'Essensplanung' },
    intent: {
      en: /\b(?:plan|find|suggest|recommend|give me|make|choose|looking for)\b.{0,55}\b(?:dinner|supper|meals?|recipes?|menu|lunch|takeout|takeaway)\b|\bwhat (?:should|can) (?:i|we) cook\b|^(?:dinner|meal|recipe) (?:ideas?|for)\b/u,
      de: /\b(?:plan\p{L}*|such\p{L}*|find\p{L}*|empfiehl\p{L}*|mach\p{L}*|gib mir)\b.{0,55}\b(?:abendessen|mittagessen|rezept\p{L}*|menü|speiseplan)\b|\bwas (?:soll|kann|können) (?:ich|wir)\b.{0,35}\bkoch\p{L}*|\bwas (?:soll|kann) ich heute abend aus .{1,70} machen\b|^(?:abendessen|essen|rezepte?) (?:für|ideen)\b/u,
    },
    slots: ['food.diet', 'food.allergy', 'food.cuisine', 'food.servings'],
  }, {
    label: { en: 'Job application', de: 'Bewerbung' },
    intent: {
      en: /\b(?:write|draft|help|prepare|practice|practise|tailor|update|improve)\b.{0,55}\b(?:cover letter|cv|resum[eé]|job (?:application|interview)|interview for)\b|^(?:cover letter|cv|resum[eé]) (?:help|for)\b/u,
      de: /\b(?:schreib\p{L}*|erstell\p{L}*|hilf|üb\p{L}*|verbesser\p{L}*|bereit\p{L}*)\b.{0,80}\b(?:anschreiben|lebenslauf|bewerbung|vorstellungsgespräch|bewerbungsgespräch)\b|^(?:anschreiben|bewerbung|lebenslauf) für\b/u,
    },
    slots: ['work.role', 'work.experience', 'work.stack'],
    when: [
      [{ en: /\b(?:cover letter|cv|resum[eé]|job application|jobs? near me)\b/u, de: /\b(?:anschreiben|lebenslauf|bewerbung|stellen? in meiner nähe)\b/u }, 'location.home'],
    ],
  }, {
    label: { en: 'Work messages', de: 'Nachrichten für die Arbeit' },
    intent: {
      en: /\b(?:write|draft|compose|reply|help|send)\b.{0,65}\b(?:work e-?mail|e-?mail|client|colleague|customer|boss|coworker|slack message|status update)\b/u,
      de: /\b(?:schreib\p{L}*|formulier\p{L}*|verfass\p{L}*|antwort\p{L}*|wie sag\p{L}* ich)\b.{0,65}\b(?:arbeitsmail|mail|e-mail|kund\p{L}*|kolleg\p{L}*|chef\p{L}*|statusbericht)\b/u,
    },
    slots: ['work.writing_style'],
    when: [
      [{ en: /\b(?:work|client|colleague|customer|boss|coworker|slack|status update)\b/u, de: /\b(?:arbeitsmail|kund\p{L}*|kolleg\p{L}*|chef\p{L}*|statusbericht)\b/u }, 'work.role'],
    ],
  }, {
    label: { en: 'Gift ideas', de: 'Geschenkideen' },
    intent: {
      en: /\b(?:suggest|recommend|find|buy|pick|choose|ideas? for)\b.{0,55}\b(?:gifts?|presents?)\b|\bgifts? (?:ideas?|for)\b|\bwhat (?:should|can|could) i bring\b.{0,65}\b(?:hosts?|thank|invited)\b/u,
      de: /\b(?:such\p{L}*|find\p{L}*|kauf\p{L}*|empfiehl\p{L}*)\b.{0,55}\bgeschenk\p{L}*|\bgeschenkideen?|\bgeschenke? für\b|\bwas (?:soll|kann|könnte) ich\b.{0,65}\b(?:schenken|mitbringen)\b/u,
    },
    slots: ['money.budget'],
    when: [
      [{ en: /\bmy (?:child|daughter|son|kid)\b/u, de: /\bmein\p{L}* (?:kind|tochter|sohn)\b/u }, 'people.child'],
      [{ en: /\bmy (?:brother|sister|sibling)\b/u, de: /\bmein\p{L}* (?:bruder|schwester)\b/u }, 'people.sibling'],
      [{ en: /\bmy (?:parents?|mum|mom|dad|mother|father)\b/u, de: /\bmein\p{L}* (?:mama|papa|mutter|vater|eltern)\b/u }, 'people.parent'],
      [{ en: /\bmy (?:partner|wife|husband|girlfriend|boyfriend)\b/u, de: /\bmein\p{L}* (?:partner\p{L}*|freund\p{L}*|ehefrau|ehemann)\b/u }, 'people.partner'],
      [{ en: /\b(?:host gift|hosts?|having me over|invited over)\b/u, de: /\b(?:mitbringsel|mitbringen|gastgeschenk|gastgeber\p{L}*)\b/u }, 'shopping.host_gift'],
    ],
  }, {
    label: { en: 'Training plan', de: 'Trainingsplanung' },
    intent: {
      en: /\b(?:plan|build|make|put together|give me|suggest|start)\b.{0,55}\b(?:work[ -]?outs?|running|a run|strength (?:training|session)|fitness|marathon|5k)\b|\b(?:workout|running|fitness|training) plan\b/u,
      de: /\b(?:trainingsplan|laufplan|krafttraining|fitnessplan)\b|\b(?:plan\p{L}*|erstell\p{L}*|beginn\p{L}*|anfangen)\b.{0,55}\b(?:training|marathon|joggen|laufen|workout)\b/u,
    },
    slots: ['activities.sport', 'health.injury'],
    when: [
      [{ en: /\b(?:at home|for home|home workout|(?:my|our) living room)\b/u, de: /\b(?:zu hause|daheim|heimtraining|wohnzimmer)\b/u }, 'activities.home_equipment'],
    ],
  }, {
    label: { en: 'Shopping', de: 'Einkauf' },
    intent: {
      en: /\b(?:buy|find|shop for|compare|recommend|pick|choose|looking for)\b.{0,50}\b(?:laptop[s]?|headphones|earbuds|shoes|trainers|sneakers|boots|clothes|clothing|products?)\b|^(?:laptops?|headphones|shoes) to buy\b|^which\b.{0,45}\b(?:laptops?|headphones|earbuds|shoes)\b/u,
      de: /\b(?:kauf\p{L}*|vergleich\p{L}*|such\p{L}*|empfiehl\p{L}*|ich brauch\p{L}*|welche)\b.{0,50}\b(?:laptop\p{L}*|notebook\p{L}*|kopfhörer\p{L}*|schuhe\p{L}*|sneaker\p{L}*|stiefel\p{L}*|kleidung|produkte?)\b/u,
    },
    slots: ['money.budget'],
    when: [
      [{ en: /\blaptops?\b/u, de: /\b(?:laptop|notebook)\p{L}*/u }, 'shopping.laptop'],
      [{ en: /\b(?:headphones|earbuds)\b/u, de: /\bkopfhörer\p{L}*/u }, 'shopping.headphones'],
      [{ en: /\b(?:shoes|trainers|sneakers|boots)\b/u, de: /\b(?:schuhe\p{L}*|sneaker\p{L}*|stiefel\p{L}*)/u }, 'shopping.shoe_size'],
      [{ en: /\b(?:clothes|clothing|fabric)\b/u, de: /\b(?:kleidung|stoff\p{L}*)/u }, 'shopping.fabric'],
    ],
  }, {
    label: { en: 'Going out', de: 'Ausgehen' },
    intent: {
      en: /\b(?:find|book|recommend|suggest|pick|plan)\b.{0,50}\b(?:restaurants?|caf[eé]s?|events?|tables?|night out|going out)\b|^(?:restaurants?|events?) (?:near|in)\b/u,
      de: /\b(?:find\p{L}*|such\p{L}*|buch\p{L}*|empfiehl\p{L}*|plan\p{L}*)\b.{0,50}\b(?:restaurant\p{L}*|caf[eé]s?|veranstaltung\p{L}*|aktivitäten|ausgehen)\b/u,
    },
    slots: [],
    when: [
      [{ en: /\b(?:restaurants?|caf[eé]s?|tables?|dinner|food)\b/u, de: /\b(?:restaurant\p{L}*|caf[eé]s?|tisch|abendessen|essen)\b/u }, 'food.diet'],
      [{ en: /\b(?:near me|nearby|local|my area)\b/u, de: /\b(?:in meiner nähe|in der nähe|in meinem viertel|bei mir)\b/u }, 'location.home'],
    ],
  }, {
    label: { en: 'Learning', de: 'Lernen' },
    intent: {
      en: /\b(?:teach me|help me (?:learn|study|revise)|study plan|prepare for (?:my|an) exam|practice my|practise my)\b/u,
      de: /\b(?:bring mir .{1,50} bei|hilf mir (?:beim |zu )?(?:lern\p{L}*|studier\p{L}*)|lernplan|für meine prüfung üben|möchte .{1,50} lernen)\b/u,
    },
    slots: ['education.course', 'format.language'],
  }, {
    label: { en: 'Health question', de: 'Gesundheitsfrage' },
    intent: {
      en: /\b(?:my (?:symptoms|medication|condition|asthma|diabetes|injury|doctor)|for someone with my (?:condition|symptoms))\b/u,
      de: /\bmein\p{L}* (?:symptom\p{L}*|medikament\p{L}*|erkrankung\p{L}*|asthma|diabetes|verletzung|ärzt\p{L}*|arzt)\b/u,
    },
    slots: ['health.condition'],
    when: [
      [{ en: /\b(?:medication|drug interaction|medicine|prescription)\b/u, de: /\b(?:medikament\p{L}*|wechselwirkung\p{L}*|arznei\p{L}*|verschreibung)\b/u }, 'health.medication'],
      [{ en: /\b(?:injury|rehab|physio|surgery)\b/u, de: /\b(?:verletzung\p{L}*|reha|physio\p{L}*|operation)\b/u }, 'health.injury'],
    ],
  },
] as const satisfies readonly Family[];

export type TaskPick = SlotScore & { label: string };

function excluded(text: string) {
  return exclude.en.test(text) || exclude.de.test(text);
}

export function taskAbstains(draft: string) {
  return excluded(draft.normalize('NFKC').toLowerCase());
}

export function taskNeeds(draft: string, language: Language, available?: ReadonlySet<Slot>): TaskPick[] {
  if (draft.length > 500) return [];
  const text = draft.normalize('NFKC').trim().toLowerCase();
  if (excluded(text) || editOnly.en.test(text) || editOnly.de.test(text)) return [];
  const picks = new Map<Slot, TaskPick>();
  for (const family of families as readonly Family[]) {
    if (!family.intent.en.test(text) && !family.intent.de.test(text)) continue;
    const add = (slot: Slot, score: number) => {
      if (available && !available.has(slot) || (picks.get(slot)?.score ?? 0) >= score) return;
      picks.set(slot, { slot, score, label: family.label[language] });
    };
    for (const slot of family.slots) add(slot, 0.94);
    for (const [pattern, ...slots] of family.when ?? []) {
      if (pattern.en.test(text) || pattern.de.test(text)) for (const slot of slots) add(slot, 0.96);
    }
  }
  return [...picks.values()].sort((a, b) => b.score - a.score);
}
