import { sensitiveKind, type Kind } from './domain.js';

// A pasted or typed memory's kind from its words, with no parser dependencies so the owner window can use it too.
// English and German words for each kind. A German stem starts at a letter boundary but may run on, since German joins
// words ("Zahnarzt", "Teammeeting", "Lieblingsessen"). Order matters only among everyday kinds: the first match wins.
const L = '(?<!\\p{L})';
const kindWords = (english: string, german: string) => new RegExp(`\\b(?:${english})\\b|${german}`, 'iu');
const weekdays = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday';
const wochentage = 'montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag';
const categories: [Kind, RegExp][] = [
  ['credentials', kindWords('password|passphrase|api key|access token|recovery code',
    // German joins or hyphenates the key: "API-Schlüssel", "Zugriffstoken" (integration loop 4: the DE reveal).
    `${L}(?:passwort|kennwort|zugangsdaten|wiederherstellungscode|api[- ]?schlüssel|zugriffstoken|zugangstoken)`)],
  ['health', kindWords('health|doctor|medication|diagnos\\w*|dentist|allerg\\w*|therapy|illness',
    `${L}(?:gesundheit|medikament|diagnose|allergi|therapie|krank)|ärzt|arzt`)],
  ['finances', kindWords('financ\\w*|mortgage|salary|bank|income|tax|debt',
    `${L}(?:finanz|hypothek|gehalt|bank|einkommen|steuer|schulden|kredit)`)],
  ['relationships', kindWords('partner|spouse|husband|wife|family|siblings?|children|parents?',
    `${L}(?:partner|ehefrau|ehemann|familie|geschwister|kinder|eltern|sohn|tochter|(?:mutter|vater)(?!sprache)|freundin(?!\\p{L})|freund(?!\\p{L}))`)],
  ['contact', kindWords('email|phone number|postal address',
    `${L}(?:e-?mail|telefonnummer|handynummer|anschrift|postadresse)`)],
  ['identity', kindWords('my name|birthday|pronouns', `${L}(?:ich heiße|mein name|geburtstag|pronomen)`)],
  ['work', kindWords('work|project|office|team|employer|job|colleagues?', `${L}(?:arbeit|beruf|projekt|büro|team|job|kolleg)`)],
  ['education', kindWords('study|studying|degree|university|school|learn\\w*|course',
    `${L}(?:studier|studium|universität|hochschule|schule|lern|kurs|ausbildung)`)],
  ['location', kindWords('lives? in|based in|hometown|moved to',
    `${L}(?:wohn(?:e|en|t)(?!\\p{L})|leb(?:e|en|t) in(?!\\p{L})|wohnhaft|heimatstadt|umgezogen|gezogen nach)`)],
  ['schedule', kindWords(`appointment|meeting|schedule|every (?:morning|week|day|${weekdays})`,
    `${L}(?:termin|jede[nrs]? (?:morgen|woche|tag|${wochentage}))|meeting|besprechung`)],
  ['activities', kindWords('hobb\\w*|cycling|hiking|gardening|playing|running|training|swimming|yoga|marathon',
    `${L}(?:hobby|radfahren|rad fahren|wander|garten|spiele|laufe|jogge|trainier|training|schwimm|yoga|sport)|marathon`)],
  ['preferences', kindWords('prefer\\w*|favou?rite|loves?|likes?|dislikes?|enjoys?|vegetarian|vegan|food',
    `${L}(?:bevorzug|lieblings|am liebsten|mag(?!\\p{L})|mögen|gerne?(?!\\p{L})|liebe(?!\\p{L})|vegetarisch|vegan|esse(?!\\p{L})|essen)`)],
];

// Every kind whose words appear, most specific first in the list above.
export const kindMatches = (content: string) => categories.filter(([, pattern]) => pattern.test(content)).map(([kind]) => kind);

// A sensitive word always wins: one sensitive kind is that kind, two or more are Private. With only everyday matches,
// the first in the list wins (a team meeting is work). No match at all stays Private.
export function classifyMemory(content: string) {
  const matching = categories.filter(([, pattern]) => pattern.test(content)).map(([kind]) => kind);
  const sensitive = matching.filter(sensitiveKind);
  const kind: Kind = sensitive.length ? (sensitive.length === 1 ? sensitive[0]! : 'private') : matching[0] ?? 'private';
  return { content, kind };
}
