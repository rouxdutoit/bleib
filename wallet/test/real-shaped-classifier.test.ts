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
] as const)('files “%s” as %s, Private %s (finding 14)', (text, kind, sensitive) => {
  expect(memoryDefaults(text)).toEqual({ kind, sensitive });
});

it('gives an injury its health slot, so a training plan can ask about it (finding 14)', () => {
  expect(templateSlot('I had knee surgery last year and avoid running downhill.')).toBe('health.injury');
  expect(templateSlot('Ich hatte letztes Jahr eine Knieoperation.')).toBe('health.injury');
  expect(templateSlot('I read science fiction before bed.')).toBeUndefined();
  expect(memoryCategory({ kind: 'preferences', title: 'I take my coffee as an oat flat white.' })).toBe('food');
});

it('knows a past question from a fact, in English and German (finding 8)', () => {
  for (const text of ['I have asked about hiking routes in the Black Forest.', 'I have investigated CE marking for lamps.',
    'The user asked about TypeScript generics.', 'Has asked about a weekend in Porto.', 'Ich habe nach Wanderwegen gefragt.',
    'Ich habe mich nach Herstellern erkundigt.', 'Ich habe recherchiert, wie man eine UG gründet.']) expect(pastQuestion(text), text).toBe(true);
  for (const text of ['I have a cat called Miso.', 'I have asthma.', 'I asked my landlord to fix the heating.', 'Ich habe einen Hund.'])
    expect(pastQuestion(text), text).toBe(false);
});
