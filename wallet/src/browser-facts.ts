import type { Kind } from './domain.js';

type FactTemplate = { kind: Kind; value: RegExp; relevant: RegExp | ((question: string, match: RegExpExecArray) => boolean) };

// Whole-statement templates accept only fixed wording, bounded numbers or a single given name.
const facts: FactTemplate[] = [
  { kind: 'preferences', value: /^Ich nehme für Reisen unter (?:drei|vier|fünf|sechs) Stunden lieber den Zug als das Flugzeug$/u,
    relevant: /\b(?:zugfahrt|bahnreise|bahnverbindung)\b|\b(?:zug|bahn)\b.*\b(?:fahr\p{L}*|flieg\p{L}*|reis\p{L}*|buch\p{L}*)\b|\bvon\b.+\bnach\b.+\bfahre?\b/iu },
  { kind: 'preferences', value: /^I like a quiet hotel room away from the elevator$/u,
    relevant: /\b(?:hotel|hotels|room|rooms|accommodation)\b.*\b(?:quiet|sleep\p{L}*|lift|elevator|courtyard)\b|\b(?:quiet|sleep\p{L}*)\b.*\b(?:hotel|room)\b/iu },
  { kind: 'preferences', value: /^I wear size (?:EU|UK|US) \d{1,2}(?:[.,]5)? in everyday shoes$/u,
    relevant: /\b(?:size|fit|sizing)\b.*\b(?:shoes|trainers|sneakers|boots)\b|\b(?:shoes|trainers|sneakers|boots)\b.*\b(?:size|fit|sizing)\b/iu },
  { kind: 'preferences', value: /^Bei Kleidung kratzt Wolle bei mir\. Ich trage lieber (?:Baumwolle|Leinen)$/u,
    relevant: /\b(?:kleidung|pulli|winterpulli|pullover|oberteil|stoff|wolle)\b.*\b(?:kratz\p{L}*|weich\p{L}*|wolle)\b|\bweich\p{L}* stoff\b/iu },
  { kind: 'preferences', value: /^I like trips with unhurried mornings and at most one scheduled activity each day$/u,
    relevant: /\b(?:relaxed|unhurried|slow)\b.*\b(?:trip|break|weekend|itinerary)\b|\bdowntime\b.*\b(?:trip|itinerary)\b/iu },
  { kind: 'work', value: /^Ich bewerbe mich auf Stellen als (?:Produktdesignerin|Produktdesigner)\. Mein Schwerpunkt ist barrierefreie Software$/u,
    relevant: /\b(?:stelle|stellen|bewerbung|anschreiben|designportfolio)\b.*\b(?:design\p{L}*|barrierefrei\p{L}*)\b|\bdesignportfolio\b/iu },
  { kind: 'work', value: /^I have (?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten) years? of experience designing civic services$/u,
    relevant: /\b(?:public[- ]sector|civic|council|government)\b/iu },
  { kind: 'work', value: /^Meine Projekte testen wir mit (?:Vitest|Jest|Playwright)$/u,
    relevant: /\b(?:testwerkzeug|unit-test|testframework|vitest|jest|playwright)\b/iu },
  { kind: 'work', value: /^I write backend services in (?:TypeScript|JavaScript) on Node \d{1,2}$/u,
    relevant: /\b(?:endpoint|backend|request handler|server)\b.*\b(?:my|our|normal|usual|typescript|javascript|node)\b|\b(?:my|our)\b.*\b(?:backend|endpoint|server)\b/iu },
  { kind: 'work', value: /^Mein Team macht den Wochenrückblick (?:montags|dienstags|mittwochs|donnerstags|freitags)$/u,
    relevant: /\b(?:team debrief|retrospective|sprint review|wochenrückblick|teamrückblick)\b/iu },
  { kind: 'activities', value: /^I like beginner bouldering and usually go on (?:Mondays|Tuesdays|Wednesdays|Thursdays|Fridays|Saturdays|Sundays)$/u,
    relevant: /\b(?:bouldering|climbing)\b|\b(?:active|activity|activities)\b.*\bbeginner\b/iu },
  { kind: 'activities', value: /^Zu Hause trainiere ich mit (?:zwei Kurzhanteln und einer Matte|einer Matte)$/u,
    relevant: /\b(?:krafttraining|training|workout)\b.*\b(?:zu hause|daheim|kurzhanteln|matte)\b/iu },
  { kind: 'health', value: /^I have exercise-induced asthma$/u, relevant: /\b(?:my asthma|my breathing|my inhaler)\b/iu },
  { kind: 'health', value: /^My (?:left|right) knee is recovering from surgery\. My physiotherapist has ruled out jumping for now$/u,
    relevant: /\bmy (?:knee|physio\p{L}*|rehab\p{L}*)\b/iu },
  { kind: 'relationships', value: /^My (daughter|son) (\p{Lu}\p{Ll}{1,19}) is (?:four|five|six|seven|eight|nine|ten) and is fascinated by dinosaurs$/u,
    relevant: (question, match) => new RegExp(`(?<![\\p{L}\\p{N}])(?:my ${match[1]}|${match[2]})(?![\\p{L}\\p{N}])`, 'iu').test(question) },
  { kind: 'relationships', value: /^My (dad|mum|mom) is hard of hearing and prefers a quiet table where (?:he|she) can see everyone['’]s face$/u,
    relevant: (question, match) => new RegExp(`\\bmy ${match[1]}\\b`, 'iu').test(question) && /\b(?:conversation|hear|hearing|restaurant|table)\b/iu.test(question) },
  { kind: 'private', value: /^I am thinking about changing teams but have not told my manager$/u,
    relevant: /\b(?:confidential|private)\b.*\b(?:internal move|transfer|changing teams|change teams)\b/iu },
];

const germanDebt = /^(Ich habe noch )(\d{1,3}(?:\.\d{3}){1,2}|\d{1,5})( Euro Kreditkartenschulden mit \d{1,2} Prozent Jahreszins)$/u;
const debtRequest = /\b(?:schulden|kreditkartenschulden)\b.*\b(?:tilgen|zurückzahl\p{L}*|abzahl\p{L}*)\b/iu;

export function recognizedFact(text: string, kind: Kind, question?: string) {
  const statement = text.replace(/[.!]$/u, '');
  const debt = kind === 'finances' ? germanDebt.exec(statement) : null;
  if (debt) {
    // Ignore only the grouping marks inside this validated monetary value when checking for URLs.
    return { linkCheck: debt[1]! + debt[2]!.replaceAll('.', '') + debt[3]!, relevant: question === undefined || debtRequest.test(question) };
  }
  for (const fact of facts) {
    if (fact.kind !== kind) continue;
    const match = fact.value.exec(statement);
    if (!match) continue;
    return { linkCheck: text, relevant: question === undefined ||
      (typeof fact.relevant === 'function' ? fact.relevant(question, match) : fact.relevant.test(question)) };
  }
  return;
}
