import type { Kind } from './domain.js';
import { assessFact, foods } from './local-memory.js';

export const servings = /^(?:(?:I|We) (?:usually )?cook for (?:one|two|three|four|[1-8])|(?:Ich koche|Wir kochen) (?:meistens |normalerweise )?für (?:eine Person|zwei|drei|vier|[1-8]))[.!]?$/iu;
const regularSeatChoice = /^(?:I always (?:book|choose) (?:(?:an?|the) )?(?:aisle|window) seat|Ich (?:buche|wähle) immer einen? (?:Gang|Fenster)platz)[.!]?$/iu;
const workStyle = /^(?:I prefer (?:brief meeting agendas|short status updates)|Ich bevorzuge (?:kurze Tagesordnungen|kurze Statusberichte))[.!]?$/iu;
const formatPreference = /^(?:I prefer (?:(?:metric|imperial) units|(?:English|German) (?:replies|answers))|Ich bevorzuge (?:(?:metrische|imperiale) Einheiten|(?:englische|deutsche) Antworten))[.!]?$/iu;
const ordinaryBrowserPreference = /^(?:I prefer (?:budget hotels|short answers|long answers)|Ich bevorzuge (?:günstige Hotels|kurze Antworten|lange Antworten)|I (?:like|love|prefer) spicy (?:food|meals)|Ich (?:mag|liebe) (?:scharfes Essen|es scharf))[.!]?$/iu;
const guidedReplyStyles = /^(?:I prefer (?:detailed answers|answers of moderate length|a (?:casual|neutral|formal) tone in answers)|I write to AIs in (?:English|German|French|Spanish|Italian)|Ich bevorzuge (?:Antworten mittlerer Länge|ausführliche Antworten|einen (?:lockeren|neutralen|förmlichen) Ton in Antworten)|Ich schreibe auf (?:Englisch|Deutsch|Französisch|Spanisch|Italienisch) mit KI)[.!]?$/iu;
// A short like or dislike of a food is a preference the person confirms before it is saved: "I love anchovies".
const taste = /^(?:I (?:really )?(?:like|love|enjoy|prefer|hate|dislike|avoid|can['’]t stand|don['’]t (?:like|eat))|Ich (?:mag|liebe|esse gern|hasse|meide|esse kein\p{L}*))\s[\p{L} ,’'-]{2,60}[.!]?$/iu;
const privateKinds: [Kind, RegExp][] = [
  ['credentials', /\b(?:password|passphrase|api key|access token|recovery code|passwort|kennwort|zugangsdaten)\b/iu],
  ['health', /\b(?:asthma|diabetes|health|doctor|allerg\p{L}*|therapy|medication|gesundheit|arzt|therapie|medikament\p{L}*)\b/iu],
  ['finances', /\b(?:salary|income|bank|debt|budget|mortgage|gehalt|einkommen|schulden|konto|\p{L}*budget)\b/iu],
  ['relationships', /\b(?:partner\p{L}*|spouse|family|children|parents?|familie|kinder|eltern)\b/iu],
  ['contact', /\b(?:email|e-mail|phone|address|telefon\p{L}*|adresse)\b/iu],
  ['identity', /\b(?:my name|birthday|pronouns|mein name|geburtstag|pronomen)\b/iu],
];

export function assessBrowserCapture(content: string): ReturnType<typeof assessFact> {
  if (/^(?:i prefer hotels under [€$£]\d{1,5})[.!]?$/iu.test(content)) return { kind: 'finances' as const, automatic: false };
  const fact = assessFact(content);
  if (fact.automatic || fact.kind === 'location') return fact;
  if (workStyle.test(content)) return { kind: 'work' as const, automatic: true };
  if (servings.test(content)) return { kind: 'preferences' as const, automatic: true };
  if (regularSeatChoice.test(content)) return { kind: 'preferences' as const, automatic: true, slot: 'seat' };
  if (formatPreference.test(content) || ordinaryBrowserPreference.test(content) || guidedReplyStyles.test(content)) return { kind: 'preferences' as const, automatic: true };
  const matches = privateKinds.filter(([, pattern]) => pattern.test(content));
  if (!matches.length && taste.test(content) && foods.test(content)) return { kind: 'preferences' as const, automatic: false };
  return { kind: matches.length === 1 ? matches[0]![0] : 'private' as const, automatic: false };
}
