import { expect, it } from 'vitest';
import { classifyMemory } from '../src/paste.js';

// The import review ticks everyday kinds and leaves private ones unticked, so an everyday fact read as Private is a
// visible defect, and a sensitive fact read as everyday is a privacy defect. English and German are written natively.
const everyday: [string, string][] = [
  ['I work as a product designer at a fintech startup.', 'work'],
  ['Ich arbeite als Produktdesignerin bei einem Fintech-Startup.', 'work'],
  ['I am learning Spanish.', 'education'],
  ['Ich lerne Spanisch.', 'education'],
  ['Ich studiere Informatik an der Universität.', 'education'],
  ['I prefer concise answers in British English.', 'preferences'],
  ['Ich mag kurze Antworten.', 'preferences'],
  ['I am vegetarian and love Thai food.', 'preferences'],
  ['Ich esse vegetarisch und liebe thailändisches Essen.', 'preferences'],
  ['I prefer window seats on long flights.', 'preferences'],
  ['Ich sitze auf Langstreckenflügen am liebsten am Fenster.', 'preferences'],
  ['Mein Lieblingsgetränk ist Grüntee.', 'preferences'],
  ['I am training for the Berlin half marathon in April.', 'activities'],
  ['Ich trainiere für den Berliner Halbmarathon im April.', 'activities'],
  ['Ich gehe gern wandern.', 'activities'],
  ['I have a team meeting every Monday at 9.', 'work'],
  ['Ich habe jeden Montag um 9 Uhr ein Teammeeting.', 'work'],
  ['Ich habe jeden Morgen um 8 einen Termin.', 'schedule'],
];

const sensitive: [string, string][] = [
  ['My password is hunter2.', 'credentials'],
  ['Mein Passwort ist geheim.', 'credentials'],
  ['I take medication for my allergies.', 'health'],
  ['Ich nehme Medikamente gegen meine Allergie.', 'health'],
  ['Ich war letzte Woche beim Zahnarzt.', 'health'],
  ['My salary is paid on the 25th.', 'finances'],
  ['Mein Gehalt kommt am 25.', 'finances'],
  ['Ich zahle meine Hypothek bei der Bank ab.', 'finances'],
  ['My partner is called Lena.', 'relationships'],
  ['Meine Partnerin heißt Lena.', 'relationships'],
  // A home city is everyday in the extension (journey B P0-4), so parents and a city is one sensitive kind.
  ['Meine Eltern wohnen in Köln.', 'relationships'],
  ['Meine Telefonnummer endet auf 42.', 'contact'],
  ['Ich heiße Alex.', 'identity'],
  ['Mein Geburtstag ist im Mai.', 'identity'],
  ['Ich wohne in Hamburg.', 'location'],
  ['I live in Hamburg.', 'location'],
];

it.each(everyday)('reads %s as the everyday kind %s', (content, kind) => {
  expect(classifyMemory(content).kind).toBe(kind);
});

it.each(sensitive)('keeps %s in the sensitive kind %s', (content, kind) => {
  expect(classifyMemory(content).kind).toBe(kind);
});

// A sensitive word always wins over an everyday one: work at a doctor's surgery is still health, never work.
it('never lets an everyday match hide a sensitive one', () => {
  expect(classifyMemory('I work at my doctor’s practice every Monday.').kind).toBe('health');
  expect(classifyMemory('Ich arbeite montags in der Praxis meiner Ärztin.').kind).toBe('health');
  expect(classifyMemory('My team pays my salary late.').kind).toBe('finances');
  expect(classifyMemory('I live in Berlin with my partner.').kind).toBe('relationships');
});

it('keeps a fact with no known word private', () => {
  expect(classifyMemory('Something entirely unclear.').kind).toBe('private');
  expect(classifyMemory('Etwas völlig Unklares.').kind).toBe('private');
});
