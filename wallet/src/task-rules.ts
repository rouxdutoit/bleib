import type { SlotScore } from './picker.js';
import { plainQuotes } from './plain-text.js';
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
      en: /\b(?:plan(?:ning)?|find|book|organise|organize|recommend)\b.{0,55}\b(?:trip|holiday|vacation|getaway|city break|flights?|fligths?|fly|flying|hotels?|itinerary|weekend(?: \p{L}+){0,3} (?:in|to)|weekend (?:away|trip))\b|^(?:flights?|hotels?) (?:to|from|in)\b/u,
      de: /(?:plan\p{L}*|buch\p{L}*|such\p{L}*|find\p{L}*|empf(?:iehl|ehl)\p{L}*|organisier\p{L}*).{0,55}(?:\p{L}*reise\p{L}*|\bfl[uü]g\p{L}*|\bhotel\p{L}*|\p{L}*urlaub\p{L}*|\bwochenende(?: \p{L}+){0,3} (?:in|nach)|\bwochenendtrip|\p{L}*trip\b|\bausflug\p{L}*)|^fl[uü]g\p{L}* (?:nach|ab|von)\b|\bflieg\p{L}*\b.{0,100}\b(?:was sollte|wo kann|wie buch)\p{L}*/u,
    },
    slots: [],
    when: [
      [{ en: /\b(?:flights?|fligths?|flying|plane|trip|vacation|holiday|getaway|city break|weekend(?: \p{L}+){0,3} (?:in|to)|weekend (?:away|trip))\b/u, de: /\b(?:fl[uü]g\p{L}*|flieg\p{L}*|flugzeug|\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|\p{L}*trip|wochenende(?: \p{L}+){0,3} (?:in|nach))\b/u }, 'travel.seat'],
      [{ en: /\b(?:trip|vacation|holiday|getaway|city break|weekend|meal|food|eat|restaurant)\b/u, de: /\b(?:\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|\p{L}*trip|wochenend\p{L}*|ausflug\p{L}*|essen|restaurant)\b/u }, 'food.diet'],
      [{ en: /\b(?:flights?|fligths?|flying|fly)\b/u, de: /\b(?:fl[uü]ge?|flieg\p{L}*)\b/u }, 'travel.departure'],
      // Include in-flight meals only for a booking the person says is for them.
      [{ en: /\b(?:(?:me|us|my|our)\b.{0,35}\bflights?|flights?\b.{0,40}\bfor (?:me|us))\b/u, de: /\b(?:mir|uns|mein\p{L}*|unser\p{L}*)\b.{0,35}\bfl[uü]ge?\b/u }, 'food.diet'],
      // How the person likes to travel decides how they get there.
      [{ en: /\b(?:trip|vacation|holiday|getaway|city break|weekend|itinerary)\b/u, de: /\b(?:\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|\p{L}*trip|wochenend\p{L}*|ausflug\p{L}*)\b/u }, 'travel.transport'],
      // What goes in the bag decides what to pack and which fares fit.
      [{ en: /\b(?:flights?|fligths?|flying|fly|trip|vacation|holiday|getaway|city break|weekend|pack(?:ing)?|luggage)\b/u, de: /\b(?:fl[uü]g\p{L}*|flieg\p{L}*|\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|\p{L}*trip|wochenend\p{L}*|pack\p{L}*|gepäck)\b/u }, 'travel.luggage'],
      [{ en: /\b(?:hotels?|accommodation|where to stay|overnight)\b/u, de: /\b(?:hotels?|unterkunft|übernacht\p{L}*)\b/u }, 'travel.hotel_budget'],
      [{ en: /\b(?:hotel rooms?|room features?)\b/u, de: /\b(?:hotelzimmer\p{L}*|zimmerausstattung)\b/u }, 'travel.room'],
      [{ en: /\b(?:itinerary|sightseeing|things to see)\b/u, de: /\b(?:reiseplan\p{L}*|reiseroute\p{L}*|sehenswürdigkeiten)\b/u }, 'travel.sights', 'travel.pace'],
      [{ en: /\b(?:loyalty|rewards?|miles|points|frequent flyer)\b/u, de: /\b(?:bonusprogramm\p{L}*|meilen|vielfliegerprogramm\p{L}*|punkte)\b/u }, 'travel.loyalty'],
      [{ en: /\b(?:from home|from where i live|near me|my (?:home )?airport|closest airport)\b/u, de: /\b(?:von zu hause|ab zuhause|in meiner nähe|mein\p{L}* (?:heim)?flughafen|nächsten flughafen)\b/u }, 'location.home'],
    ],
  }, {
    label: { en: 'Getting there', de: 'Anreise' },
    intent: {
      en: /\bhow (?:do|can|should|would) (?:i|we) (?:best )?get (?:from \p{L}.{0,40} )?to \p{L}|\b(?:best|fastest|cheapest|easiest|quickest) way (?:to get |to travel )?(?:from|to) \p{L}|\b(?:get(?:ting)?|travel(?:l?ing)?|go(?:ing)?) from \p{L}.{0,40} to \p{L}|\b(?:route|journey|connections?) (?:from|to) \p{L}|\b(?:trains?|bus(?:es)?|ferr(?:y|ies)) (?:from|to) \p{L}/u,
      // A day or time may sit before the destination, as in the site's demo: "Wie komme ich am Freitag nach Hamburg?"
      de: /\bwie (?:komme|kommt|gelange|gelangt|fahre|reise|kommen) (?:ich|man|wir) (?:(?:am|diesen|diese|nächsten|nächste|kommenden|kommende) \p{L}+ |(?:morgen|heute|übermorgen|bald) )?(?:am besten |am schnellsten |am günstigsten |am einfachsten )?(?:von \p{L}.{0,40} )?(?:nach|zu[mr]?) \p{L}|\b(?:verbindung\p{L}*|anreise|route|zugverbindung\p{L}*|fahrt|weg) (?:von|nach) \p{L}|\bvon \p{L}.{0,40} nach \p{L}.{0,40} (?:fahren|kommen|reisen|gelangen)\b|\b(?:zug|züge|bus|busse|fähre) (?:von|nach) \p{L}/u,
    },
    slots: ['travel.transport'],
  }, {
    label: { en: 'Meal planning', de: 'Essensplanung' },
    intent: {
      en: /\b(?:plan|find|suggest|recommend|give me|make|choose|looking for)\b.{0,55}\b(?:dinner|supper|meals?|recipes?|menu|lunch|breakfast|takeout|takeaway)\b|\bwhat (?:should|can) (?:i|we) cook\b|^(?:dinner|meal|recipe) (?:ideas?|for)\b|\b(?:shopping|grocery) list\b|\bgroceries\b|\bweekly shop\b/u,
      de: /\b(?:plan\p{L}*|such\p{L}*|find\p{L}*|empf(?:iehl|ehl)\p{L}*|mach\p{L}*|gib mir|schlag\p{L}*|vorschl\p{L}*)\b.{0,55}\b(?:abendessen|mittagessen|frühstück\p{L}*|rezept\p{L}*|menü|speiseplan)\b|\bwas (?:soll|kann) ich (?:zum|als) (?:frühstück|abendessen|mittagessen)\b|\b(?:abendessen|mittagessen|frühstück\p{L}*|rezept\p{L}*|menü)\b.{0,40}\b(?:empfehlen|vorschlagen|planen|zusammenstellen)\b|\bwas (?:soll|kann|können) (?:ich|wir)\b.{0,35}\bkoch\p{L}*|\bwas (?:soll|kann) ich heute abend aus .{1,70} machen\b|^(?:abendessen|essen|rezepte?) (?:für|ideen)\b|\beinkaufsliste\p{L}*|\bwocheneinkauf\p{L}*/u,
    },
    // A shopping list is meal planning too: the diet and the portions decide what goes on it.
    slots: ['food.diet', 'food.allergy', 'food.cuisine', 'food.servings'],
    when: [
      [{ en: /\b(?:cook|cooking|recipes?|bake|baking|make)\b/u, de: /\b(?:koch\p{L}*|rezept\p{L}*|back\p{L}*|zubereit\p{L}*|mach\p{L}*)\b/u }, 'food.equipment'],
      [{ en: /\b(?:quick|fast|minutes?|time to cook)\b/u, de: /\b(?:schnell\p{L}*|minuten|zeit zum kochen)\b/u }, 'food.cook_time'],
      [{ en: /\b(?:breakfast|brunch)\b/u, de: /\b(?:frühstück\p{L}*|brunch)\b/u }, 'food.drink'],
    ],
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
      // A message to the team or a manager is work too (task coverage, 29 Nov).
      en: /\b(?:write|draft|compose|reply|help|send)\b.{0,65}\b(?:work e-?mail|e-?mail|client|colleague|customer|boss|coworker|slack message|status update|(?:my|our|the) team|team update|manager|stakeholders?)\b/u,
      de: /\b(?:schreib\p{L}*|formulier\p{L}*|verfass\p{L}*|antwort\p{L}*|wie sag\p{L}* ich)\b.{0,65}\b(?:arbeitsmail|mail|e-mail|kund\p{L}*|kolleg\p{L}*|chef\p{L}*|statusbericht|(?:mein|unser|das)\p{L}* team|team\p{L}*|vorgesetzt\p{L}*|führungskraft)\b/u,
    },
    slots: ['work.writing_style'],
    when: [
      [{ en: /\b(?:reply length|answer length|short reply|concise reply)\b/u, de: /\b(?:antwortlänge|kurze antwort|knappe antwort)\b/u }, 'format.length'],
      [{ en: /\b(?:tone|style of reply)\b/u, de: /\b(?:ton|tonfall)\b/u }, 'format.tone'],
      [{ en: /\b(?:reply format|bullet points|numbered list|plain text)\b/u, de: /\b(?:antwortformat|stichpunkte|nummerierte liste|klartext)\b/u }, 'format.layout'],
      [{ en: /\b(?:work|client|colleague|customer|boss|coworker|slack|status update|team|manager|stakeholders?)\b/u, de: /\b(?:arbeitsmail|kund\p{L}*|kolleg\p{L}*|chef\p{L}*|statusbericht|team\p{L}*|vorgesetzt\p{L}*|führungskraft)\b/u }, 'work.role'],
    ],
  }, {
    label: { en: 'Code review', de: 'Code-Review' },
    intent: {
      en: /\b(?:review|prepare|split|plan)\b.{0,55}\b(?:pull requests?|code changes?|code review|patches)\b/u,
      de: /\b(?:prüf\p{L}*|teil\p{L}*|plan\p{L}*|bereit\p{L}*)\b.{0,55}\b(?:pull requests?|code[- ]reviews?|codeänderungen|patches)\b/u,
    },
    slots: ['work.review'],
  }, {
    label: { en: 'Software tests', de: 'Softwaretests' },
    intent: {
      en: /\b(?:write|add|run|design|plan|generate)\b.{0,45}\b(?:(?:unit|integration|browser|software) tests|tests for (?:this|my|our|the))\b/u,
      de: /\b(?:schreib\p{L}*|erstell\p{L}*|plan\p{L}*|generier\p{L}*)\b.{0,45}\b(?:unit[- ]?tests|integrationstests|browsertests|softwaretests|tests für)\b/u,
    },
    slots: ['work.testing'],
  }, {
    label: { en: 'Team meetings', de: 'Teamtermine' },
    intent: {
      en: /\b(?:plan|schedule|prepare|organize|organise)\b.{0,55}\b(?:standups?|retrospectives?|sprint planning)\b/u,
      de: /\b(?:plan\p{L}*|organisier\p{L}*|bereit\p{L}*)\b.{0,55}\b(?:standup\p{L}*|retrospektive\p{L}*|sprintplanung)\b/u,
    },
    slots: ['work.rituals'],
  }, {
    label: { en: 'Gift ideas', de: 'Geschenkideen' },
    intent: {
      en: /\b(?:suggest|recommend|find|buy|pick|choose|ideas? for)\b.{0,55}\b(?:gifts?|presents?)\b|\bgifts? (?:ideas?|for)\b|\bwhat (?:should|can|could) i bring\b.{0,65}\b(?:hosts?|thank|invited)\b|\bwhat (?:should|can|could) i (?:get|buy|give)\b.{0,65}\b(?:birthday|christmas|anniversary|present|gift)\b/u,
      de: /\b(?:such\p{L}*|find\p{L}*|kauf\p{L}*|empf(?:iehl|ehl)\p{L}*)\b.{0,55}\bgeschenk\p{L}*|\bgeschenkideen?|\bgeschenke? für\b|\bwas (?:soll|kann|könnte) ich\b.{0,65}\b(?:schenken|mitbringen)\b/u,
    },
    slots: ['money.budget'],
    when: [
      [{ en: /\bmy (?:child|daughter|son|kid)\b/u, de: /\bmein\p{L}* (?:kind|tochter|sohn)\b/u }, 'people.child'],
      [{ en: /\bmy (?:brother|sister|sibling)\b/u, de: /\bmein\p{L}* (?:bruder|schwester)\b/u }, 'people.sibling'],
      [{ en: /\bmy (?:parents?|mum|mom|dad|mother|father)\b/u, de: /\bmein\p{L}* (?:mama|papa|mutter|vater|eltern)\b/u }, 'people.parent'],
      [{ en: /\bmy (?:grandparents?|grandmother|grandfather)\b/u, de: /\bmein\p{L}* großeltern\b/u }, 'people.grandparent'],
      [{ en: /\bmy in-laws\b/u, de: /\bmein\p{L}* schwiegereltern\b/u }, 'people.in_law'],
      [{ en: /\bmy (?:partner|wife|husband|girlfriend|boyfriend)\b/u, de: /\bmein\p{L}* (?:partner\p{L}*|freund\p{L}*|ehefrau|ehemann)\b/u }, 'people.partner'],
      [{ en: /\b(?:host gift|hosts?|having me over|invited over)\b/u, de: /\b(?:mitbringsel|mitbringen|gastgeschenk|gastgeber\p{L}*)\b/u }, 'shopping.host_gift'],
    ],
  }, {
    label: { en: 'Training plan', de: 'Trainingsplanung' },
    intent: {
      en: /\b(?:plan|build|make|put together|give me|suggest|start)\b.{0,55}\b(?:work[ -]?outs?|running|a run|strength (?:training|session)|fitness|marathon|5k|10k|half[- ]marathon)\b|\b(?:workout|running|fitness|training) plan\b|^(?:any )?(?:breathing |running )?(?:tips|advice) for (?:my|our) (?:long |training )?run(?: (?:on \p{L}{3,12}|tomorrow|today))?\??$/u,
      de: /\b(?:trainingsplan|laufplan|krafttraining|fitnessplan)\b|\b(?:plan\p{L}*|erstell\p{L}*|beginn\p{L}*|anfangen)\b.{0,55}\b(?:training|marathon|joggen|laufen|workout)\b|\b(?:training|workouts?|lauftraining)\b.{0,55}\b(?:zu )?(?:planen|erstellen)\b|^(?:hast du )?(?:atemtipps|tipps(?: zum atmen)?) für (?:meinen|unseren) (?:langen )?lauf(?: (?:am \p{L}{3,12}|morgen|heute))?\??$/u,
    },
    slots: ['activities.sport', 'health.injury', 'health.condition'],
    when: [
      [{ en: /\b(?:at home|for home|home workout|(?:my|our) living room)\b/u, de: /\b(?:zu hause|daheim|heimtraining|wohnzimmer)\b/u }, 'activities.home_equipment'],
    ],
  }, {
    // A hike or a day in the mountains asks about the body as a training plan does: a health note stays private, so
    // bleib asks each time. Packing also asks about medicine to bring.
    label: { en: 'Hiking', de: 'Wandern' },
    intent: {
      en: /\b(?:pack|bring|plan|prepare|wear|take|need)\b.{0,55}\b(?:hikes?|hiking|trek(?:king)?|backpacking|camping trip|mountain (?:trip|tour|walk)|day in the mountains|hill ?walk(?:ing)?|via ferrata|trail run(?:ning)?)\b|\b(?:hiking|trekking|camping) (?:trip|plan|list|gear|route)\b|\bpacking list\b.{0,40}\b(?:hike|hiking|trek|mountains?)\b/u,
      de: /\b(?:pack\p{L}*|einpack\p{L}*|mitnehm\p{L}*|mitbring\p{L}*|plan\p{L}*|vorbereit\p{L}*|anzieh\p{L}*|brauch\p{L}*)\b.{0,55}(?:\p{L}*wanderung\p{L}*|\bwandern|\bwandertour\p{L}*|\bbergtour\p{L}*|\btrekking\p{L}*|\bklettersteig\p{L}*|\bhüttentour\p{L}*)|(?:\p{L}*wanderung\p{L}*|\bwandertour\p{L}*|\bbergtour\p{L}*|\btrekkingtour\p{L}*|\bhüttentour\p{L}*)\b.{0,80}\b(?:pack\p{L}*|einpack\p{L}*|mitnehm\p{L}*|mitbring\p{L}*|plan\p{L}*|anzieh\p{L}*|vorbereit\p{L}*)|\bpackliste\b.{0,40}\b(?:wander\p{L}*|berg\p{L}*|trekking)/u,
    },
    slots: ['health.condition', 'health.injury'],
    when: [
      [{ en: /\b(?:pack|packing|bring|take)\b/u, de: /\b(?:pack\p{L}*|einpack\p{L}*|mitnehm\p{L}*|mitbring\p{L}*|packliste)\b/u }, 'health.medication'],
      // Planning the route asks how fit the person is, and where they start from when it's close to home (task coverage, 29 Nov).
      [{ en: /\b(?:plan|route|prepare|trail|distance|how long|difficulty)\b/u, de: /\b(?:plan\p{L}*|route|vorbereit\p{L}*|strecke|wie lang\p{L}*|schwierigkeit)\b/u }, 'activities.sport'],
      [{ en: /\b(?:near me|nearby|close to home|from home|near where i live|day hike|day trip)\b/u, de: /\b(?:in meiner nähe|in der nähe|von zu hause|bei mir|tageswanderung|tagesausflug)\b/u }, 'location.home'],
    ],
  }, {
    // Packing for a trip asks how the person packs and travels (task coverage, 29 Nov).
    label: { en: 'Packing', de: 'Packen' },
    intent: {
      en: /\b(?:pack(?:ing)?|what (?:should|do|shall) i (?:pack|bring|take))\b.{0,55}\b(?:trip|holiday|vacation|weekend (?:in|away|at)|week (?:in|away|abroad)|flight|travel(?:l?ing)?|getaway|city break)\b|\bpacking list\b/u,
      de: /\b(?:pack\p{L}*|einpack\p{L}*|mitnehm\p{L}*|packliste)\b.{0,55}\b(?:\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|wochenende (?:in|am|an)|woche (?:in|nach|am)|flug|\p{L}*trip)\b|\b(?:\p{L}*reise\p{L}*|\p{L}*urlaub\p{L}*|wochenende|woche (?:in|am)|\p{L}*trip)\b.{0,55}\b(?:pack\p{L}*|einpack\p{L}*|mitnehm\p{L}*)\b|\bpackliste\b/u,
    },
    slots: ['travel.luggage'],
    when: [
      [{ en: /\b(?:flight|fly|flying|plane|train|travel(?:l?ing)?)\b/u, de: /\b(?:flug|flieg\p{L}*|flugzeug|zug|bahn)\b/u }, 'travel.transport'],
    ],
  }, {
    // A free weekend asks what the person likes doing and where they live (task coverage, 29 Nov).
    label: { en: 'Weekend plans', de: 'Wochenendplanung' },
    intent: {
      en: /\b(?:plan|ideas?|suggest|recommend|what (?:should|can|could) (?:i|we) do)\b.{0,40}\b(?:this|the|my|next|a free|on the) weekend\b|\bweekend (?:plans?|ideas?|activities)\b|\bthings to do (?:this|at the|on the) weekend\b/u,
      de: /\b(?:plan\p{L}*|ideen?|empf(?:iehl|ehl)\p{L}*|was (?:soll|kann|könnte|können) (?:ich|wir))\b.{0,40}\b(?:am|dieses|das|mein|nächstes|fürs) wochenende\b|\bwochenendpl\p{L}*|\bideen fürs wochenende\b/u,
    },
    slots: ['location.home', 'activities.sport'],
  }, {
    label: { en: 'Near work', de: 'Nahe der Arbeit' },
    intent: {
      en: /\b(?:find|plan|recommend|suggest|where)\b.{0,80}\b(?:near|around|close to) (?:my|our) (?:office|workplace)\b/u,
      de: /\b(?:such\p{L}*|plan\p{L}*|empf(?:iehl|ehl)\p{L}*|wo)\b.{0,80}\b(?:in der nähe (?:von|meines|unseres)|nahe) (?:mein\p{L}* |unser\p{L}* )?(?:büros?|arbeitsplatz\p{L}*)\b/u,
    },
    slots: ['location.office'],
  }, {
    label: { en: 'Availability', de: 'Verfügbarkeit' },
    intent: {
      en: /\b(?:when (?:am i|would i be) (?:free|available)|(?:find|suggest|schedule|plan) .{0,55}\b(?:around|based on) my availability)\b/u,
      de: /\b(?:wann (?:bin ich frei|habe ich zeit)|(?:find\p{L}*|plan\p{L}*|schlag\p{L}*) .{0,60}\bnach meiner verfügbarkeit)\b/u,
    },
    slots: ['schedule.availability'],
  }, {
    label: { en: 'Shopping', de: 'Einkauf' },
    intent: {
      en: /\b(?:buy|find|shop for|compare|recommend|pick|choose|looking for)\b.{0,50}\b(?:laptop[s]?|headphones|earbuds|shoes|trainers|sneakers|boots|clothes|clothing|products?)\b|^(?:laptops?|headphones|shoes) to buy\b|^which\b.{0,45}\b(?:laptops?|headphones|earbuds|shoes)\b/u,
      de: /\b(?:kauf\p{L}*|vergleich\p{L}*|such\p{L}*|aussuch\p{L}*|empf(?:iehl|ehl)\p{L}*|ich brauch\p{L}*|welche)\b.{0,50}\b(?:laptop\p{L}*|notebook\p{L}*|kopfhörer\p{L}*|\p{L}*schuhe\p{L}*|sneaker\p{L}*|stiefel\p{L}*|kleidung|produkte?)\b|\b(?:\p{L}*schuhe|sneaker)\b.{0,50}\b(?:aussuch\p{L}*|kauf\p{L}*|finden)\b/u,
    },
    slots: ['money.budget'],
    when: [
      [{ en: /\blaptops?\b/u, de: /\b(?:laptop|notebook)\p{L}*/u }, 'shopping.laptop'],
      [{ en: /\b(?:headphones|earbuds)\b/u, de: /\bkopfhörer\p{L}*/u }, 'shopping.headphones'],
      [{ en: /\b(?:shoes|trainers|sneakers|boots)\b/u, de: /(?:schuhe\p{L}*|\bsneaker\p{L}*|\bstiefel\p{L}*)/u }, 'shopping.shoe_size'],
      // Running shoes fit the running: "I am training for a 10k run." (task coverage, 29 Nov).
      [{ en: /\b(?:running|trail|race|racing|marathon|10k|5k) (?:shoes|trainers|sneakers)\b/u, de: /\b(?:lauf|trail|marathon|jogging)schuhe\p{L}*/u }, 'activities.sport'],
      [{ en: /\b(?:clothes|clothing|fabric)\b/u, de: /\b(?:kleidung|stoff\p{L}*)/u }, 'shopping.fabric'],
    ],
  }, {
    label: { en: 'Going out', de: 'Ausgehen' },
    intent: {
      en: /\b(?:find|book|recommend|suggest|pick|plan)\b.{0,50}\b(?:restaurants?|caf[eé]s?|events?|tables?|night out|going out)\b|^(?:restaurants?|events?) (?:near|in)\b|\bwhere (?:can|should|do|could) i (?:get|find|have|grab|go for)\b.{0,40}\b(?:coffee|breakfast|brunch|lunch|dinner)\b/u,
      // Where to get a coffee or breakfast in a city is going out too.
      de: /\b(?:find\p{L}*|such\p{L}*|buch\p{L}*|empf(?:iehl|ehl)\p{L}*|plan\p{L}*|schlag\p{L}*)\b.{0,50}\b(?:restaurant\p{L}*|caf[eé]s?|veranstaltung\p{L}*|aktivitäten|ausgehen)\b|\bwo (?:bekomme|finde|kriege|gibt es|bekommt|findet)\b.{0,40}\b(?:kaffee|cappuccino|espresso|frühstück|brunch|mittagessen|abendessen)\b|\bwo kann (?:ich|man)\b.{0,40}\b(?:frühstücken|brunchen|kaffee trinken|essen gehen)\b|\b(?:restaurant\p{L}*|caf[eé]s?|bars?|veranstaltung\p{L}*)\b.{0,50}\b(?:empfehlen|vorschlagen|finden|suchen|buchen|zeigen)\b/u,
    },
    slots: [],
    when: [
      // A restaurant asks what the person eats and which food they love: "I love Thai food." (site testing, 0.9.7).
      [{ en: /\b(?:restaurants?|caf[eé]s?|tables?|dinner|food)\b/u, de: /\b(?:restaurant\p{L}*|caf[eé]s?|tisch|abendessen|essen)\b/u }, 'food.diet'],
      [{ en: /\b(?:restaurants?|dinner|food|takeaway|takeout)\b/u, de: /\b(?:restaurant\p{L}*|abendessen|essen)\b/u }, 'food.cuisine'],
      [{ en: /\b(?:caf[eé]s?|coffee(?: shops?)?|tea ?rooms?|brunch|breakfast)\b/u, de: /\b(?:caf[eé]s?|teestuben?|brunch|kaffee|cappuccino|espresso|frühstück\p{L}*)\b/u }, 'food.drink'],
      [{ en: /\b(?:breakfast|brunch|lunch)\b/u, de: /\b(?:frühstück\p{L}*|brunch\p{L}*|mittagessen)\b/u }, 'food.diet'],
      [{ en: /\b(?:near me|nearby|local|my area)\b/u, de: /\b(?:in meiner nähe|in der nähe|in meinem viertel|bei mir)\b/u }, 'location.home'],
    ],
  }, {
    label: { en: 'Learning', de: 'Lernen' },
    intent: {
      en: /\b(?:teach me|help me (?:learn|study|revise)|study plan|prepare for (?:my|an) exam)\b/u,
      de: /\b(?:bring mir .{1,50} bei|hilf mir (?:beim |zu )?(?:lern\p{L}*|studier\p{L}*)|lernplan|für meine prüfung üben|möchte .{1,50} lernen)\b/u,
    },
    slots: ['education.course', 'format.language'],
  }, {
    // Practising what the person is learning gets what they learn, never the language answers should come back in:
    // "Help me practise my Spanish." / "Hilf mir, mein Spanisch zu üben." (site testing, 0.9.7).
    label: { en: 'Learning', de: 'Lernen' },
    intent: {
      en: /\b(?:practi[cs]e|improve|brush up(?: on)?|work on) (?:my|some) \p{L}+|\b(?:let['’]?s|can we|help me) (?:practi[cs]e|speak|talk in|chat in) \p{L}+/u,
      de: /\bhilf mir,? (?:mein\p{L}* )?\p{L}+ zu (?:üben|verbessern|trainieren)|\b(?:üb|trainier)\p{L}* (?:mit mir )?mein\p{L}* \p{L}+|\bmein\p{L}* \p{L}+ (?:zu )?(?:üben|auffrischen|verbessern)\b|\blass uns \p{L}+ (?:üben|sprechen)/u,
    },
    slots: ['education.course'],
    when: [
      [{ en: /\bordering (?:food|a meal|dinner|lunch)|\bat a restaurant|\bin a restaurant/u, de: /\b(?:essen bestellen|im restaurant)\b/u }, 'food.diet'],
    ],
  }, {
    label: { en: 'Measurements', de: 'Maßeinheiten' },
    intent: {
      en: /\b(?:how far (?:is|are|can|will|do|does|did|would|should)|distance|km|kilomet(?:er|re)s?|miles?|weighs?|temperature)\b/u,
      de: /\b(?:wie weit|entfernung|distanz|kilometer|meilen|wie (?:schwer|viel wiegt)|temperatur)\b/u,
    },
    slots: ['format.units'],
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

// JavaScript's \b only knows ASCII letters, so "café", "Menü" or "Übernachtung" never matched at a word edge. Every
// pattern here gets a boundary that knows all letters, so German and accented words match as English ones do.
const edge = '(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))';
const words = (pattern: RegExp) => new RegExp(pattern.source.replaceAll('\\b', edge), pattern.flags);
const wordsIn = (patterns: Patterns): Patterns => ({ en: words(patterns.en), de: words(patterns.de) });
const rules = (families as readonly Family[]).map(family => ({
  ...family, intent: wordsIn(family.intent), when: family.when?.map(([pattern, ...slots]) => [wordsIn(pattern), ...slots] as const),
}));
const excludeWords = wordsIn(exclude);
const editOnlyWords = wordsIn(editOnly);

function excluded(text: string) {
  return excludeWords.en.test(text) || excludeWords.de.test(text);
}

export function taskAbstains(draft: string) {
  return excluded(plainQuotes(draft).toLowerCase());
}

export function editOnlyRequest(draft: string) {
  const text = plainQuotes(draft).trim().toLowerCase();
  return editOnlyWords.en.test(text) || editOnlyWords.de.test(text);
}

export function taskNeeds(draft: string, language: Language, available?: ReadonlySet<Slot>): TaskPick[] {
  if (draft.length > 500) return [];
  const text = plainQuotes(draft).trim().toLowerCase();
  if (excluded(text) || editOnlyRequest(text)) return [];
  const picks = new Map<Slot, TaskPick>();
  for (const family of rules) {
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
