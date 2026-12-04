import { expect, it } from 'vitest';
import { assessFact } from '../src/local-memory.js';
import { classifyMemory } from '../src/memory-kinds.js';

// Non-closed travel habits are Activities and require review.
it('keeps the German spring travel habit out of automatic capture', () => {
  expect(assessFact('Ich reise jeden Frühling nach Lissabon.')).toEqual({ kind: 'activities', automatic: false });
});

// Closed travel choices keep their preference classification.
it.each([
  'I prefer to travel by train.',
  'Am liebsten reise ich mit dem Zug.',
])('captures the closed transport choice “%s” as a preference', text => {
  expect(assessFact(text)).toEqual({ kind: 'preferences', automatic: true });
});

// Closed everyday facts keep their slot, including the German seat construction.
it('keeps the seat slot for the German “sitze lieber” construction', () => {
  expect(assessFact('Ich sitze lieber am Gang.')).toEqual({ kind: 'preferences', automatic: true, slot: 'seat' });
});

it.each([
  'I prefer mint tea',
  'Ich bevorzuge grünen Tee.',
])('keeps the tea slot for “%s”', text => {
  expect(assessFact(text)).toEqual({ kind: 'preferences', automatic: true, slot: 'tea' });
});

it('captures a German drink like without assigning a replacement slot', () => {
  expect(assessFact('Ich mag grünen Tee.')).toEqual({ kind: 'preferences', automatic: true });
});

it('assigns the German home city to the residence slot for review', () => {
  expect(assessFact('Ich wohne in Berlin')).toEqual({ kind: 'location', automatic: false, slot: 'residence' });
});

// Private kinds win over an everyday schedule match.
it.each([
  ['I visit my doctor in Munich every Monday.', 'health'],
  ['Ich besuche jeden Montag meinen Zahnarzt in München.', 'health'],
  ['I travel to Lisbon every Monday to visit my partner.', 'relationships'],
  ['Ich reise jeden Montag zu meinem Partner nach Lissabon.', 'relationships'],
] as const)('keeps the travel reason in “%s” private under %s', (text, kind) => {
  expect(assessFact(text)).toEqual({ kind: 'private', automatic: false });
  expect(classifyMemory(text).kind).toBe(kind);
});

// Precise locations are gated even in recurring travel.
it.each([
  'I travel to my flat on Example Street every week.',
  'Ich reise jeden Frühling zu meiner Wohnung am Testweg 15.',
  'Ich reise jeden Freitag nach 10115 Berlin.',
])('keeps the precise travel destination in “%s” private', text => {
  expect(assessFact(text)).toEqual({ kind: 'private', automatic: false });
});

it.each([
  'I live at the postal address 123 Example Street.',
  'Meine Postadresse lautet Musterstraße 123.',
])('keeps “%s” private as contact information', text => {
  expect(assessFact(text)).toEqual({ kind: 'private', automatic: false });
  expect(classifyMemory(text).kind).toBe('contact');
});

it('keeps travel for therapy private in English', () => {
  const text = 'I fly to Vienna for therapy.';
  expect(assessFact(text)).toEqual({ kind: 'private', automatic: false });
  expect(classifyMemory(text).kind).toBe('health');
});

it('recognizes the German therapy reason as Health on paste', () => {
  expect(classifyMemory('Ich fliege zur Therapie nach Wien.').kind).toBe('health');
});

it.each([
  'I live at 123 Example Street.',
  'Ich wohne in der Musterstraße 123.',
])('keeps the numbered street address in “%s” out of ordinary residence capture', text => {
  expect(assessFact(text)).toEqual({ kind: 'private', automatic: false });
});

it('leaves an English street address private on paste', () => {
  expect(classifyMemory('I live at 123 Example Street.').kind).toBe('private');
});
