import { expect, it } from 'vitest';
import type { Entry } from '../src/domain.js';
import { answerStyle } from '../src/everyday-facts.js';
import { assessBrowserCapture } from '../src/browser-capture.js';
import { templateSlot } from '../src/picker.js';
import { classifyMemory } from '../src/memory-kinds.js';
import { learnedChoice, memoryCategory, memoryDefaults, memoryKind, observeChoice, privateMemory, sensitiveMemory, tidySuggestions } from '../src/memory-assistance.js';

it('prefills bilingual categories and protects sensitive or unknown details', () => {
  expect(memoryDefaults('I am vegetarian')).toEqual({ kind: 'preferences', sensitive: false });
  expect(memoryDefaults('Ich bevorzuge einen Gangplatz')).toEqual({ kind: 'preferences', sensitive: false });
  expect(memoryCategory({ kind: 'preferences', title: 'Ich bevorzuge einen Gangplatz' })).toBe('travel');
  expect(memoryCategory({ kind: 'preferences', title: 'I am vegetarian' })).toBe('food');
  // LOOPFIX 8: a planned trip files under Travel; reading stays an activity.
  expect(memoryCategory({ kind: 'activities', title: 'I’m planning a trip to Japan in October' })).toBe('travel');
  expect(memoryCategory({ kind: 'schedule', title: 'Ich plane eine Reise nach Lissabon im Mai.' })).toBe('travel');
  expect(memoryCategory({ kind: 'activities', title: 'I enjoy reading science fiction.' })).toBe('activities');
  expect(memoryDefaults('I have asthma')).toEqual({ kind: 'health', sensitive: true });
  expect(memoryDefaults('Mein Gehalt steigt')).toEqual({ kind: 'finances', sensitive: true });
  // A detail bleib can't place is everyday, not Private (LOOPFIX 6 P0-2: real imports were 90% Private).
  expect(memoryDefaults('Some unfamiliar detail').sensitive).toBe(false);
  expect(privateMemory({ kind: 'work', sensitive: false }, new Set(['work']))).toBe(true);
  expect(privateMemory({ kind: 'health', sensitive: false }, new Set())).toBe(true);
});

it('keeps everyday writing, devices and routines out of Private on import (loop 3 P2-1)', () => {
  for (const [note, kind] of [
    ['I write in British English.', 'preferences'], ['Ich schreibe auf Deutsch.', 'preferences'],
    ['I use a MacBook Pro.', 'preferences'], ['Ich benutze ein iPhone.', 'preferences'],
    ['I read before bed.', 'activities'], ['Ich lese abends.', 'activities'],
  ] as const) expect(memoryDefaults(note), note).toEqual({ kind, sensitive: false });
  expect(memoryCategory({ kind: 'preferences', title: 'I prefer carry-on only.' })).toBe('travel');
  expect(memoryDefaults('I take metformin every morning.')).toEqual({ kind: 'health', sensitive: true });
  expect(memoryDefaults('I use my password manager every day.').sensitive).toBe(true);
  for (const line of ['I prefer short answers.', 'I prefer metric units.', 'I write in British English.', 'I prefer bullet points.', 'Ich bevorzuge kurze Antworten.']) {
    expect(answerStyle(line), line).toBe(true);
  }
  for (const line of ['I am vegetarian.', 'I use a MacBook Pro.', 'I read before bed.']) expect(answerStyle(line), line).toBe(false);
});

it('files food likes and dislikes under Food in English and German', () => {
  const foods = ['I love anchovies.', 'I like olives.', 'I hate coriander.', "I don't like mushrooms.", 'I prefer sushi.',
    'Ich liebe Sardellen.', 'Ich mag Oliven.', 'Ich mag keinen Koriander.', 'Ich hasse Pilze.', 'Ich mag Käse.'];
  for (const title of foods) expect(memoryCategory({ kind: 'preferences', title }), title).toBe('food');
  for (const title of ['I prefer short answers.', 'I prefer an aisle seat.', 'Ich mag kurze Antworten.', 'I like ricepaper lamps.']) {
    expect(memoryCategory({ kind: 'preferences', title }), title).not.toBe('food');
  }
  // Tell bleib saves these as everyday preferences, which the category then files under Food; a health detail stays private.
  for (const note of ['I love anchovies', 'Ich liebe Sardellen', 'I hate coriander.', 'Ich mag keine Oliven.']) {
    expect(memoryDefaults(note), note).toEqual({ kind: 'preferences', sensitive: false });
  }
  expect(memoryDefaults('I have asthma.')).toEqual({ kind: 'health', sensitive: true });
  expect(memoryDefaults('I avoid fish because of my allergy').kind).toBe('health');
});

it('uses the same categories for imported and saved memories', () => {
  const preferences = [
    ['I am vegetarian.', 'food'], ['Ich esse vegetarisch.', 'food'],
    ['I like dark chocolate.', 'food'], ['Ich mag dunkle Schokolade.', 'food'],
    ['I prefer an aisle seat.', 'travel'], ['Ich bevorzuge einen Gangplatz.', 'travel'],
    ['I prefer metric units.', 'preferences'],
  ] as const;
  for (const [title, category] of preferences) expect(memoryCategory({ kind: 'preferences', title })).toBe(category);
  for (const kind of ['health', 'identity', 'contact', 'credentials', 'work', 'education', 'location',
    'schedule', 'activities', 'finances', 'relationships'] as const) {
    expect(memoryCategory({ kind, title: 'I am vegetarian.' })).toBe(kind);
  }
  // Private is only the flag (review P1-2): a memory stored with the old Private kind shows its real category.
  expect(memoryCategory({ kind: 'private', title: 'I am vegetarian.' })).toBe('food');
  expect(memoryCategory({ kind: 'private', title: 'Ich koche mit einer gusseisernen Pfanne.' })).toBe('food');
  expect(memoryCategory({ kind: 'private', title: 'Some unfamiliar detail' })).toBe('preferences');
});

it('never files a memory under Private, and keeps a detail it cannot place everyday', () => {
  expect(memoryDefaults('Some unfamiliar detail')).toEqual({ kind: 'preferences', sensitive: false });
  expect(sensitiveMemory('Some unfamiliar detail')).toBe(false);
  expect(sensitiveMemory('My partner is called Sam.')).toBe(true);
  for (const text of ['Antworte immer auf Deutsch.', 'xyzzy', 'Mein Auto ist blau.']) expect(memoryKind(text), text).not.toBe('private');
});

it('treats copies that differ only in case or closing punctuation as identical (review P2-15)', () => {
  const [group, ...rest] = tidySuggestions([row('1', 'I like dark chocolate'), row('2', 'I like dark chocolate.'),
    row('3', 'i like dark chocolate!! '), row('4', 'I like dark chocolate…')], new Set(), now);
  expect(rest).toEqual([]);
  expect(group).toMatchObject({ type: 'duplicate', safe: true });
  expect(group!.entries).toHaveLength(4);
});

const now = Date.UTC(2026, 10, 25);
const row = (id: string, body: string, activityAt = now, patch: Partial<Entry> = {}) =>
  ({ entry: { id, title: body, kind: 'preferences', sensitive: false, ...patch } as Entry, body, activityAt });

it('finds exact duplicates, bounded contradictions and stale memories without suggesting a private batch', () => {
  const result = tidySuggestions([
    row('1', 'I prefer green tea.'), row('2', 'I prefer green tea'), row('3', 'I am vegetarian'),
    row('4', 'I eat fish now', now, { kind: 'private', sensitive: true }),
    row('5', 'I like quiet hotels', Date.UTC(2024, 1, 1)),
    row('6', 'I have asthma', now, { kind: 'health' }), row('7', 'I have asthma.', now, { kind: 'health' }),
  ], new Set(), now);
  expect(result.map(({ type, safe }) => [type, safe])).toEqual([
    ['duplicate', true], ['duplicate', false], ['conflict', false], ['stale', false],
  ]);
  expect(tidySuggestions([row('1', 'I do not eat fish'), row('2', 'I am vegetarian')], new Set(), now)).toEqual([]);
});

it('learns after three distinct choices for the same direction and resets on change', () => {
  const first = observeChoice(undefined, 'ask', 'one');
  expect(learnedChoice(observeChoice(first, 'ask', 'one'))).toBeUndefined();
  const second = observeChoice(first, 'ask', 'two');
  const third = observeChoice(second, 'ask', 'three');
  expect(learnedChoice(third)).toBe('ask');
  expect(learnedChoice(observeChoice(third, 'always', 'four'))).toBeUndefined();
});

it('files everyday memories under a real category and keeps only sensitive kinds Private (journey B P0-4, C P1-1)', () => {
  const expected: [string, string, boolean][] = [
    ['I like hiking in the Alps.', 'activities', false], ['I have a dog named Max.', 'preferences', false],
    ['8 years in UX.', 'work', false], ['I work as a product designer.', 'work', false], ['I live in Berlin.', 'location', false],
    ['I prefer rail travel.', 'preferences', false], ['I like a calm, direct tone.', 'preferences', false],
    ['Ich arbeite als Produktdesigner.', 'work', false], ['My name is Sam.', 'identity', false], ['I have asthma.', 'health', true], ['My partner is called Alex.', 'relationships', true],
  ];
  for (const [text, kind, sensitive] of expected) expect(memoryDefaults(text), text).toEqual({ kind, sensitive });
});

it('keeps the store answer lines everyday in English and German (classifier gaps, 0.9.8)', () => {
  for (const [note, kind, category] of [
    ['I drink oat flat whites.', 'preferences', 'food'], ['I cook for two most weeknights.', 'preferences', 'food'],
    ['Ich trinke Kaffee mit Hafermilch.', 'preferences', 'food'], ['Ich koche meistens für zwei.', 'preferences', 'food'],
    // A planned trip is filed under Travel (0.9.11 final clickthrough P2); its kind stays Activities.
    ['I am planning a trip to Japan in April.', 'activities', 'travel'], ['Ich plane eine Reise nach Japan im April.', 'activities', 'travel'], ['Ich plane im April eine Reise nach Japan.', 'activities', 'travel'],
    ['I live with my partner in Lisbon.', 'location', 'location'], ['Ich wohne mit meinem Partner in Lissabon.', 'location', 'location'],
    ['Ich esse gern scharf.', 'preferences', 'food'], ['Ich mag es scharf.', 'preferences', 'food'],
  ] as const) {
    expect(memoryDefaults(note), note).toEqual({ kind, sensitive: false });
    expect(memoryCategory({ kind, title: note }), note).toBe(category);
  }
  expect(templateSlot('Ich esse gern scharf.')).toBe('food.cuisine');
  expect(templateSlot('I drink oat flat whites.')).toBe('food.drink');
  expect(templateSlot('I cook for two most weeknights.')).toBe('food.servings');
  expect(templateSlot('Ich wohne mit meinem Partner in Lissabon.')).toBe('location.home');
  expect(assessBrowserCapture('Ich esse gern scharf.')).toMatchObject({ kind: 'preferences', automatic: true });
  expect(assessBrowserCapture('I drink oat flat whites.')).toMatchObject({ kind: 'preferences', automatic: true });
  // Who someone lives with on its own still asks first.
  expect(memoryDefaults('I live with my partner.').sensitive).toBe(true);
});

it('files hay fever under Health, a sister under People, the news under Activities and a dog under Preferences (journey loop 4 P2-18)', () => {
  for (const [note, kind, sensitive] of [
    ['I have hay fever.', 'health', true], ['Ich habe Heuschnupfen.', 'health', true],
    ['My sister is called Mia.', 'relationships', true], ['Meine Schwester heißt Mia.', 'relationships', true],
    ['I read the news every morning.', 'activities', false], ['Ich lese jeden Morgen die Nachrichten.', 'activities', false],
    ['I have a dog called Juno.', 'preferences', false], ['Ich habe einen Hund namens Miso.', 'preferences', false],
    ['I have a dog allergy.', 'health', true],
  ] as const) {
    expect(memoryDefaults(note), note).toEqual({ kind, sensitive });
    expect(memoryCategory({ kind, title: note }), note).toBe(kind);
  }
  // A memory saved Private before keeps its real category.
  expect(memoryCategory({ kind: 'private', title: 'I have hay fever.' })).toBe('health');
  expect(memoryCategory({ kind: 'private', title: 'My sister is called Mia.' })).toBe('relationships');
});

it('files an API key as Sign-in details in German as in English (integration loop 4, the DE reveal)', () => {
  for (const line of ['My API key is sk-proj-4f9Qx7Lm2iO8vBc3Tq9W.', 'Mein API-Schlüssel ist sk-proj-4f9Qx7Lm2iO8vBc3Tq9W.',
    'Mein API Schlüssel lautet sk-proj-4f9Qx7Lm2iO8vBc3Tq9W.', 'Mein Zugriffstoken ist ghp_abc.']) {
    expect(memoryKind(line), line).toBe('credentials');
    expect(classifyMemory(line).kind, line).toBe('credentials');
    expect(assessBrowserCapture(line).kind, line).toBe('credentials');
  }
});
