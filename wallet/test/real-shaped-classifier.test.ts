import { expect, it } from 'vitest';
import { memoryCategory, memoryDefaults, pastQuestion } from '../src/memory-assistance.js';
import { templateSlot } from '../src/picker.js';
import { corpus } from './fixtures/real-shaped-corpus.js';

// LOOPFIX 6 P0-2 (real-site findings 8 and 14): on a real-shaped export, Private is at most 10% and only for genuinely
// sensitive lines, founder and work lines are Work, and "I have asked about …" lines are past questions.
export function classifierReport() {
  const rows = corpus.map(item => ({ item, ...memoryDefaults(item.text), asked: pastQuestion(item.text) }));
  const privateRows = rows.filter(row => row.sensitive);
  const work = rows.filter(row => row.item.kind === 'work' && !row.item.asked);
  return {
    lines: rows.length,
    privateShare: privateRows.length / rows.length,
    wronglyPrivate: rows.filter(row => row.sensitive && !row.item.private).map(row => row.item.text),
    missedPrivate: rows.filter(row => !row.sensitive && row.item.private).map(row => row.item.text),
    workRecall: work.filter(row => row.kind === 'work').length / work.length,
    workMissed: work.filter(row => row.kind !== 'work').map(row => `${row.item.text} → ${row.kind}`),
    askedRecall: rows.filter(row => row.item.asked && row.asked).length / rows.filter(row => row.item.asked).length,
    askedWrong: rows.filter(row => Boolean(row.item.asked) !== row.asked).map(row => row.item.text),
    kindWrong: rows.filter(row => !row.item.asked && row.kind !== row.item.kind).map(row => `${row.item.text} → ${row.kind} (want ${row.item.kind})`),
    // Where the lines a reveal keeps by default land, as the founder counted his real export (LOOPFIX 7: Preferences was
    // the catch-all, 129 of 222).
    keptKinds: rows.filter(row => !row.asked).reduce<Record<string, number>>((counts, row) => ({ ...counts, [row.kind]: (counts[row.kind] ?? 0) + 1 }), {}),
    // Lines filed under Preferences that are something else: Preferences is for how answers and everyday life should be.
    preferencesWrong: rows.filter(row => !row.item.asked && row.kind === 'preferences' && row.item.kind !== 'preferences').map(row => `${row.item.text} (want ${row.item.kind})`),
  };
}

it('keeps a real-shaped export mostly everyday: Private ≤ 10% and only for sensitive lines (P0-2)', () => {
  const report = classifierReport();
  process.stdout.write(`classifier ${JSON.stringify({ ...report, kindWrong: report.kindWrong.length })}\n`);
  expect(report.lines).toBeGreaterThanOrEqual(250);
  expect(report.privateShare).toBeLessThanOrEqual(0.1);
  expect(report.wronglyPrivate).toEqual([]);
  expect(report.missedPrivate).toEqual([]);
  expect(report.workRecall).toBeGreaterThanOrEqual(0.9);
  expect(report.askedWrong).toEqual([]);
  // Three lines with no business or activity word left (a lamp's materials, a glaze, "Ich lese abends gern Krimis.");
  // before LOOPFIX 7 it was 12, the product wants among them.
  expect(report.preferencesWrong.length).toBeLessThanOrEqual(3);
});

// LOOPFIX 7 item 3 (re-test of 0.9.11): product wants, worries, findings and expectations are Work, never Preferences.
it.each([
  'I want Tidyfile users to submit their own documents.',
  'I want the demo to show availability at partner shops.',
  'I am concerned about inaccurate stock data in Tidyfile.',
  'I have identified small clinics as Tidyfile’s paying customers.',
  'I expect AI agents to become widespread.',
  'Ich möchte, dass Tidyfile-Nutzer ihre eigenen Dokumente hochladen.',
  'Ich mache mir Sorgen über ungenaue Lagerdaten in Tidyfile.',
])('files “%s” as Work (LOOPFIX 7)', text => {
  expect(memoryDefaults(text)).toEqual({ kind: 'work', sensitive: false });
});

it.each([
  ['I prefer short answers with bullet points.', 'preferences'],
  ['Please answer in German.', 'preferences'],
  ['I want AI answers to use metric units.', 'preferences'],
  ['I like a calm, direct tone.', 'preferences'],
] as const)('keeps how answers should be, “%s”, under Preferences (LOOPFIX 7)', (text, kind) => {
  expect(memoryDefaults(text).kind).toBe(kind);
});

// Real-site finding 14: Tell bleib's persona lines (Mika is invented).
it.each([
  ['I had knee surgery last year and avoid running downhill.', 'health', true],
  ['Ich hatte letztes Jahr eine Knieoperation und laufe nicht mehr bergab.', 'health', true],
  ['I read before bed.', 'activities', false],
  ['I read science fiction before bed.', 'activities', false],
  ['I don’t take calls on Fridays.', 'schedule', false],
  ['I take my coffee as an oat flat white.', 'preferences', false],
  ['My name is Mika.', 'identity', false],
  ['Ich heiße Mika.', 'identity', false],
  ['My birthday is on 14 March.', 'identity', true],
  ['I work as a product designer at a small studio.', 'work', false],
  ['I am building a company that makes modular shelves.', 'work', false],
  ['I want a manufacturer for a small run of 20 chairs.', 'work', false],
  ['I live in Germany.', 'location', false],
  ['My partner is Sam.', 'relationships', true],
  // German joins the condition onto its cause (gate, 0.9.11): still health, still Private.
  ['Ich habe eine Erdnussallergie.', 'health', true],
  ['Ich habe eine Laktoseintoleranz.', 'health', true],
  ['Ich habe eine Glutenunverträglichkeit.', 'health', true],
  ['Ich habe eine Autoimmunerkrankung.', 'health', true],
  // Citizenship and residency are Identity and Private by default (founder, 30 Nov), applying for them too.
  ['I have dual citizenship, Swiss and German.', 'identity', true],
  ['I am a Swiss citizen.', 'identity', true],
  ['I am applying for naturalization in Germany.', 'identity', true],
  ['My residence permit expires in May.', 'identity', true],
  ['I have permanent residency in Canada.', 'identity', true],
  ['I need a visa for my trip to India.', 'identity', true],
  ['My immigration status is pending.', 'identity', true],
  ['I came to Germany as an asylum seeker.', 'identity', true],
  ['Ich habe die deutsche Staatsbürgerschaft.', 'identity', true],
  ['Ich habe eine doppelte Staatsangehörigkeit.', 'identity', true],
  ['Ich beantrage die Einbürgerung.', 'identity', true],
  ['Mein Aufenthaltstitel läuft 2027 ab.', 'identity', true],
  ['Ich brauche eine Aufenthaltserlaubnis für die Schweiz.', 'identity', true],
  ['Ich brauche ein Visum für Indien.', 'identity', true],
  ['Mein Asylantrag läuft noch.', 'identity', true],
] as const)('files “%s” as %s, Private %s (finding 14)', (text, kind, sensitive) => {
  expect(memoryDefaults(text)).toEqual({ kind, sensitive });
});

// A card brand or a senior's discount is not a residency status.
it.each(['I pay with my Visa card.', 'Ich zahle mit meiner Visa-Karte.', 'I am a senior citizen.'])('keeps “%s” out of Identity (founder, 30 Nov)', text => {
  expect(memoryDefaults(text).kind).not.toBe('identity');
});

it('gives an injury its health slot, so a training plan can ask about it (finding 14)', () => {
  expect(templateSlot('I had knee surgery last year and avoid running downhill.')).toBe('health.injury');
  expect(templateSlot('Ich hatte letztes Jahr eine Knieoperation.')).toBe('health.injury');
  expect(templateSlot('I read science fiction before bed.')).toBeUndefined();
  expect(memoryCategory({ kind: 'preferences', title: 'I take my coffee as an oat flat white.' })).toBe('food');
});

it('knows a past question from a fact, in English and German (finding 8)', () => {
  for (const text of ['I have requested short outreach pitches.', 'I have discussed an example involving a flower shop.',
    'I stated in October 2026 that I prefer remote work.', 'I have used Munich as an example city.', 'I have compared two CRM tools.',
    'I have looked into grants for hardware startups.', 'The user has discussed pricing for a yoga studio.',
    'Ich habe kurze Pitches angefordert.', 'Ich habe ein Beispiel mit einem Blumenladen besprochen.', 'Ich habe im Oktober 2026 gesagt, dass ich remote arbeiten möchte.',
    'Ich habe München als Beispielstadt verwendet.', 'Ich habe zwei CRM-Tools verglichen.', 'Ich habe mir Förderprogramme angesehen.',
    'I have asked about hiking routes in the Black Forest.', 'I have investigated CE marking for lamps.',
    'The user asked about TypeScript generics.', 'Has asked about a weekend in Porto.', 'Ich habe nach Wanderwegen gefragt.',
    'Ich habe mich nach Herstellern erkundigt.', 'Ich habe recherchiert, wie man eine UG gründet.']) expect(pastQuestion(text), text).toBe(true);
  for (const text of ['I have a cat called Miso.', 'I have asthma.', 'I asked my landlord to fix the heating.', 'Ich habe einen Hund.',
    'I have used a Kindle for years.', 'I have discussed moving with my landlord.', 'Ich habe einen Kindle.'])
    expect(pastQuestion(text), text).toBe(false);
});
