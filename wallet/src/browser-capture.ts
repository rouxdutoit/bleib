import type { Kind } from './domain.js';
import { replyStyleFact } from './everyday-facts.js';
import { assessFact, foods } from './local-memory.js';
import { plainQuotes } from './plain-text.js';

// How many someone cooks for, with when they do it: "I cook for two most weeknights." (classifier gaps, 0.9.8).
const cookWhen = '(?: (?:most (?:nights|weeknights|evenings|days)|on weeknights|during the week|every (?:night|evening|day)|at home))?';
const kochWann = '(?: (?:unter der woche|an wochentagen|abends|jeden abend|meistens|zu hause))?';
export const servingsPattern = `(?:(?:i|we) (?:usually |mostly |normally )?cook for (?:one|two|three|four|[1-8])${cookWhen}` +
  `|(?:ich koche|wir kochen) (?:meistens |normalerweise |meist )?für (?:eine person|zwei|drei|vier|[1-8])${kochWann})`;
export const servings = new RegExp(`^${servingsPattern}[.!]?$`, 'iu');
const regularSeatChoice = /^(?:I always (?:book|choose) (?:(?:an?|the) )?(?:aisle|window) seat|Ich (?:buche|wähle) immer einen? (?:Gang|Fenster)platz)[.!]?$/iu;
const workStyle = /^(?:I prefer (?:brief meeting agendas|short status updates)|Ich bevorzuge (?:kurze Tagesordnungen|kurze Statusberichte))[.!]?$/iu;
const formatPreference = /^(?:I prefer (?:(?:metric|imperial) units|(?:English|German) (?:replies|answers))|Ich bevorzuge (?:(?:metrische|imperiale) Einheiten|(?:englische|deutsche) Antworten))[.!]?$/iu;
const ordinaryBrowserPreference = /^(?:I prefer (?:budget hotels|short answers|long answers)|Ich bevorzuge (?:günstige Hotels|kurze Antworten|lange Antworten)|I (?:like|love|prefer) spicy (?:food|meals)|Ich (?:mag|liebe) (?:scharfes Essen|es scharf))[.!]?$/iu;
const guidedReplyStyles = /^(?:I prefer (?:detailed answers|answers of moderate length|a (?:casual|neutral|formal) tone in answers)|I write to AIs in (?:English|German|French|Spanish|Italian)|Ich bevorzuge (?:Antworten mittlerer Länge|ausführliche Antworten|einen (?:lockeren|neutralen|förmlichen) Ton in Antworten)|Ich schreibe auf (?:Englisch|Deutsch|Französisch|Spanisch|Italienisch) mit KI)[.!]?$/iu;
// A short like or dislike of a food is a preference the person confirms before it is saved: "I love anchovies".
const taste = /^(?:I (?:really )?(?:like|love|enjoy|prefer|hate|dislike|avoid|can['’]t stand|don['’]t (?:like|eat))|Ich (?:mag|liebe|esse (?:sehr |besonders )?(?:gern|gerne|am liebsten)|koche (?:gern|gerne)|hasse|meide|esse kein\p{L}*))\s[\p{L} ,’'-]{2,60}[.!]?$/iu;
// A medicine taken regularly is a health detail worth keeping, so it gets Save to bleib? (Private) rather than nothing:
// "I take metformin every morning", "Ich nehme jeden Morgen Metformin" (promise audit P22). It needs a medicine word, a
// drug-like name or a dose, and a regular time, so "I take the train every morning" stays out.
const medicine = '(?:medication|medicine|meds|pills?|tablets?|insulin|vitamins?(?: [a-z]\\d{0,2})?|antidepressants?|antihistamines?|blood thinners?|birth control|the pill|iron|magnesium|melatonin|[\\p{L}-]{3,}(?:formin|statin|pril|sartan|olol|prazole|xetine|azepam|cillin|mycin|oxacin|thyroxine|tidine|zole|mab|pine|done|fen|ine|ide|in|ol))';
const device = '(?:an? |my )?(?:inhaler|insulin|eye drops|nasal spray|asthma spray|cpap(?: machine)?)';
const medizin = '(?:medikament\\p{L}*|tabletten|pille|insulin|vitamin(?: [a-z]\\d{0,2})?|blutverdünner|antidepressiva|asthmaspray|inhalator|eisen|magnesium|melatonin|[\\p{L}-]{3,}(?:formin|statin|pril|sartan|olol|prazol|xetin|azepam|cillin|mycin|oxacin|thyroxin|tidin|zol|mab|pin|don|fen|in|id|ol))';
const dose = '(?: \\d+(?:[.,]\\d+)? ?(?:mg|mcg|µg|ml|iu|ie|puffs?|hübe|tablets?|tabletten))?';
const daily = '(?: (?:(?:every|each) (?:morning|evening|night|day)|daily|once a day|twice a day|(?:once|twice|three times) (?:a|per) (?:day|week)|at (?:night|bedtime)|before bed|with (?:breakfast|dinner|meals|food)|in the (?:morning|evening)|before (?:running|exercise|workouts?|sport)|for my [\\p{L} ]{3,30}))';
const täglich = '(?:jeden (?:morgen|abend|tag)|täglich|morgens|abends|einmal täglich|zweimal täglich|regelmäßig|zum frühstück|vor dem schlafen|gegen mein\\p{L}* [\\p{L} ]{3,30}|wegen mein\\p{L}* [\\p{L} ]{3,30})';
const medicationStatement = new RegExp(`^(?:i (?:take|have to take|need to take)|i(?: am|'m) (?:taking|on)) (?:my )?${medicine}${dose}${daily}+$` +
  `|^i (?:use|need) ${device}${daily}+$` +
  `|^ich (?:nehme|brauche) (?:${täglich} (?:mein\\p{L}* )?${medizin}${dose}(?: ${täglich})*|(?:mein\\p{L}* )?${medizin}${dose}(?: ${täglich})+)$`, 'iu');
export const medicationFact = (text: string) => medicationStatement.test(plainQuotes(text).trim().replace(/\s+/gu, ' ').replace(/[\s.!]+$/u, ''));

const privateKinds: [Kind, RegExp][] = [
  ['credentials', /\b(?:password|passphrase|api key|access token|recovery code|passwort|kennwort|zugangsdaten|api[- ]?schlüssel|zugriffstoken|zugangstoken)(?!\p{L})/iu],
  ['health', /\b(?:asthma|diabetes|health|doctor|allerg\p{L}*|therapy|medication|gesundheit|arzt|therapie|medikament\p{L}*)\b/iu],
  ['finances', /\b(?:salary|income|bank|debt|budget|mortgage|gehalt|einkommen|schulden|konto|\p{L}*budget)\b/iu],
  ['relationships', /\b(?:partner\p{L}*|spouse|family|children|parents?|familie|kinder|eltern)\b/iu],
  ['contact', /\b(?:email|e-mail|phone|address|telefon\p{L}*|adresse)\b/iu],
  ['identity', /\b(?:my name|birthday|pronouns|mein name|geburtstag|pronomen)\b/iu],
];

export function assessBrowserCapture(text: string): ReturnType<typeof assessFact> {
  const content = plainQuotes(text);
  if (medicationFact(content)) return { kind: 'health' as const, automatic: false };
  if (/^(?:i prefer hotels under [€$£]\d{1,5})[.!]?$/iu.test(content)) return { kind: 'finances' as const, automatic: false };
  const fact = assessFact(content);
  // A place or a travel habit or plan keeps its everyday kind ("I am planning a trip to Japan in April.").
  if (fact.automatic || fact.kind === 'location' || fact.kind === 'activities') return fact;
  if (workStyle.test(content)) return { kind: 'work' as const, automatic: true };
  if (servings.test(content)) return { kind: 'preferences' as const, automatic: true };
  if (regularSeatChoice.test(content)) return { kind: 'preferences' as const, automatic: true, slot: 'seat' };
  if (replyStyleFact(content)) return { kind: 'preferences' as const, automatic: true };
  if (formatPreference.test(content) || ordinaryBrowserPreference.test(content) || guidedReplyStyles.test(content)) return { kind: 'preferences' as const, automatic: true };
  const matches = privateKinds.filter(([, pattern]) => pattern.test(content));
  if (!matches.length && taste.test(content) && foods.test(content)) return { kind: 'preferences' as const, automatic: false };
  return { kind: matches.length === 1 ? matches[0]![0] : 'private' as const, automatic: false };
}
