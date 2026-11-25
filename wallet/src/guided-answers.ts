import { cleanFact } from './local-memory.js';

const slots: readonly [string, RegExp][] = [
  ['work-tone', /(?:write|schreib\w*) .*?(?:at work|bei der arbeit)|(?:bei der arbeit|at work).*?(?:tone|ton|schreib)/u],
  ['length', /(?:short|long|brief|balanced|concise|detailed) (?:\w+ )?answer|keep answers short|answers of moderate length|antworten? (?:mittlerer länge|kurz|ausführlich)|(?:kurze|lange|ausführliche|knappe) antworten/u],
  ['tone', /(?:formal|neutral|casual|conversational|professional|friendly) tone|(?:förmlichen|lockeren|neutralen|professionellen|freundlichen) ton/u],
  ['units', /(?:metric|imperial) units|(?:metrische|imperiale) einheiten/u],
  ['diet', /(?:^| )(?:vegetarian|vegan|pescatarian|vegetarisch|halal|kosher|koscher)(?: |$)|eat everything|esse alles|fish but no meat|fisch aber kein fleisch/u],
  ['avoid', /^(?:i avoid|ich meide) /u],
  ['seat', /(?:aisle|window|plane) seat|gangplatz|fensterplatz|sitzplatz im flugzeug/u],
  ['hotel', /(?:budget|mid range|premium) hotels|günstige hotels|mittelklassehotels|gehobene hotels|hotelbudget/u],
  ['role', /^(?:i (?:work (?:in|as)|am a student)|my role is|ich (?:arbeite|studiere)|mein beruf ist)/u],
  ['language', /(?:write to ais in|schreibe auf .* mit ki|answers? in (?:english|german|french|spanish|italian)|antworten? auf (?:deutsch|englisch|französisch|spanisch|italienisch))/u],
];
const nonExclusive = new Set(['avoid', 'language']);

export function answerSlot(content: string) {
  const normalized = cleanFact(content);
  return slots.find(([, pattern]) => pattern.test(normalized))?.[0];
}

export function exclusiveAnswer(content: string) {
  const slot = answerSlot(content);
  return slot && !nonExclusive.has(slot) ? slot : undefined;
}

const aliases = [
  /^(?:i (?:prefer|like) short answers|keep answers short|ich (?:bevorzuge|mag) kurze antworten)$/u,
  /^(?:i (?:prefer|like) (?:detailed|long) answers|ich (?:bevorzuge|mag) (?:ausführliche|lange) antworten)$/u,
  /^(?:i(?: am|'m|’m) (?:a )?vegetarian|ich (?:bin vegetarier(?:in)?|esse vegetarisch))$/u,
  /^(?:i(?: am|'m|’m) (?:a )?vegan|ich (?:bin|esse) vegan)$/u,
  /^(?:i (?:prefer|always (?:choose|book)) (?:(?:an?|the) )?aisle seats?|ich (?:bevorzuge|wähle immer|buche immer) einen gangplatz)$/u,
  /^(?:i (?:prefer|always (?:choose|book)) (?:(?:an?|the) )?window seats?|ich (?:bevorzuge|wähle immer|buche immer) einen fensterplatz)$/u,
  /^(?:i prefer metric units|ich bevorzuge metrische einheiten)$/u,
  /^(?:i prefer imperial units|ich bevorzuge imperiale einheiten)$/u,
];

export function equivalentAnswer(a: string, b: string) {
  const first = cleanFact(a);
  const second = cleanFact(b);
  if (first === second) return true;
  const slot = answerSlot(a);
  return !!slot && slot === answerSlot(b) && aliases.some(alias => alias.test(first) && alias.test(second));
}
