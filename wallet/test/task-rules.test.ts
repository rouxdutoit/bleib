import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { suggestBrowser } from '../src/browser-suggestions.js';
import { browserFacts } from '../src/browser-memory.js';
import { aboutDetail } from '../src/about-line.js';
import { kinds, type Entry, type Kind } from '../src/domain.js';
import type { JournalStore } from '../src/journal.js';
import { templateSlot } from '../src/picker.js';
import type { Language, Slot } from '../src/slots.js';
import { taskNeeds } from '../src/task-rules.js';

const examples: [string, string, string, string, Slot[]][] = [
  ['Book a trip with a hotel near my closest airport', 'Buche eine Reise mit Hotel ab meinem Heimflughafen',
    'What does a hotel rating mean?', 'Was bedeutet der Begriff Fluggast?', ['travel.seat', 'food.diet', 'travel.hotel_budget', 'location.home']],
  ['Suggest a dinner for 4', 'Finde ein Rezept fürs Abendessen', 'Convert the recipe from cups to grams',
    'Rechne das Rezept in Gramm um', ['food.diet', 'food.allergy', 'food.servings', 'food.cuisine']],
  ['Help me write a cover letter for the job', 'Hilf mir beim Anschreiben für diese Stelle',
    'What is a CV?', 'Was bedeutet Bewerbung?', ['work.role', 'work.experience', 'work.stack', 'location.home']],
  ['Draft an email to my boss', 'Formuliere eine Mail an meine Chefin',
    'What is a valid email address?', 'Was bedeutet E-Mail?', ['work.writing_style', 'work.role']],
  ['Suggest a gift for my brother', 'Such ein Geschenk für meinen Bruder',
    'How do gift cards work?', 'Was bedeutet Geschenk?', ['money.budget', 'people.sibling']],
  ['Build a workout plan for home', 'Erstell einen Trainingsplan für zu Hause',
    'How many runners enter a marathon?', 'Wie lange ist ein Marathon?', ['activities.sport', 'health.injury', 'activities.home_equipment']],
  ['Compare trainers for me', 'Vergleiche Sneaker für mich',
    'How are trainers manufactured?', 'Wie werden Sneaker hergestellt?', ['money.budget', 'shopping.shoe_size']],
  ['Recommend a restaurant near me', 'Such ein Restaurant in meiner Nähe',
    'What is a Michelin restaurant?', 'Was bedeutet Restaurant?', ['food.diet', 'location.home']],
  ['Help me study for an exam', 'Erstell mir einen Lernplan',
    'What is a study plan?', 'Was bedeutet Lernplan?', ['education.course', 'format.language']],
  ['Can I take this with my medication?', 'Was muss ich bei meinem Medikament beachten?',
    'What is diabetes?', 'Was ist Diabetes?', ['health.condition', 'health.medication']],
];

it.each(examples)('recognizes %s in both languages and only proposes available slots', (en, de, nearEn, nearDe, expected) => {
  for (const [lang, yes, no] of [['en', en, nearEn], ['de', de, nearDe]] as const) {
    expect(taskNeeds(yes, lang).map(pick => pick.slot).sort()).toEqual([...expected].sort());
    expect(taskNeeds(no, lang)).toEqual([]);
    expect(taskNeeds(yes, lang, new Set())).toEqual([]);
    expect(taskNeeds(yes, lang, new Set([expected[0]!])).map(pick => pick.slot)).toEqual([expected[0]]);
  }
});

type Memory = [string, Kind, Slot?];
function memoryStore(memories: Memory[]) {
  const entries = new Map(memories.map(([title, kind, slot], i) => [String(i), { id: String(i), title, kind, slot: slot ?? templateSlot(title), version: 1 } as Entry]));
  return { entries, privateKinds: new Set(), readEntry: async ({ title }: Entry) => title } as unknown as JournalStore;
}

const siteDemos: [Language, string, Memory[], string[], Slot[]][] = [
  ['en', 'Plan a weekend in Lisbon for me.', [['I prefer an aisle seat', 'preferences'], ['I am vegetarian', 'preferences']],
    ['I prefer an aisle seat', 'I am vegetarian'], ['travel.seat', 'food.diet']],
  ['de', 'Plane ein Wochenende in Lissabon für mich.', [['Ich bevorzuge einen Gangplatz', 'preferences'], ['Ich esse vegetarisch', 'preferences']],
    ['Ich bevorzuge einen Gangplatz', 'Ich esse vegetarisch'], ['travel.seat', 'food.diet']],
  ['en', 'Write a cover letter for this job.', [['I am a product designer', 'work'], ['I live in Berlin', 'location']],
    ['I am a product designer', 'I live in Berlin'], ['work.role', 'location.home']],
  ['de', 'Schreib ein Anschreiben für diese Stelle.', [['Ich arbeite als Produktdesigner', 'work'], ['Ich wohne in Berlin', 'location']],
    ['Ich arbeite als Produktdesigner', 'Ich wohne in Berlin'], ['work.role', 'location.home']],
  // Journey B P1-1: cooking drafts get the diet.
  ['en', 'Suggest something I can cook for dinner tonight', [['I am vegetarian', 'preferences'], ['I cook for two', 'preferences']],
    ['I am vegetarian', 'I cook for two'], ['food.diet', 'food.servings']],
  ['en', 'Give me an easy recipe for a weeknight dinner', [['I am vegetarian', 'preferences'], ['I cook for two', 'preferences']],
    ['I am vegetarian', 'I cook for two'], ['food.diet', 'food.servings']],
  ['en', 'What should I cook tonight?', [['I love spicy food', 'preferences'], ['I cook for two', 'preferences']],
    ['I love spicy food', 'I cook for two'], ['food.cuisine', 'food.servings']],
  ['de', 'Was soll ich heute Abend kochen?', [['Ich mag es scharf', 'preferences'], ['Ich koche für zwei', 'preferences']],
    ['Ich mag es scharf', 'Ich koche für zwei'], ['food.cuisine', 'food.servings']],
];

it.each(siteDemos)('matches the %s site demo %s through the sharing projection', async (language, question, memories, expected, expectedSlots) => {
  const store = memoryStore([...memories, ['I prefer green tea', 'preferences']]);
  const result = await suggestBrowser(store, { language, question, purpose: '', kinds: [...kinds] }, Date.now(),
    expectedSlots.map(slot => ({ slot, score: 0.8 })));
  expect(browserFacts(result.projection).map(aboutDetail).sort()).toEqual(expected.sort());
  expect([...result.tasks.values()].map(rule => rule.slot).sort()).toEqual(expectedSlots.sort());
  // A job and a home city are everyday facts, so a cover letter gets them without a private-detail ask (journey B P0-4).
  if (expectedSlots.includes('location.home')) expect(result.privateEntries.size).toBe(0);
});

it('blocks explicit opt-outs across rule and model scores', async () => {
  const store = memoryStore([['I prefer an aisle seat', 'preferences']]);
  for (const question of ['Plan a trip, using placeholders.', 'Plan a trip. Everything you need is below.',
    'Rewrite the trip itinerary exactly as given.', 'Translate these flight options verbatim.',
    'Plane die Reise mit Platzhaltern.', 'Schreib das Anschreiben wortgetreu um.',
    'Plane einen Flug. Keine Details hinzufügen.']) {
    const { projection } = await suggestBrowser(store, { question, purpose: '', kinds: [...kinds] }, Date.now(), [{ slot: 'travel.seat', score: 1 }]);
    expect(projection.content, question).toBe('');
  }
});

it('keeps rule picks distinct from model scores and includes a relevant model-only pick', async () => {
  const store = memoryStore([['I prefer aisle seats', 'preferences'], ['I have asthma', 'health', 'health.condition']]);
  const result = await suggestBrowser(store, { question: 'Book a flight', purpose: '', kinds: [...kinds] }, Date.now(),
    [{ slot: 'health.condition', score: 0.9 }]);
  expect(result.projection.entries.map(item => item.id)).toEqual(['0', '1']);
  expect(result.scored).toEqual([{ slot: 'health.condition', score: 0.9 }]);
  expect([...result.privateEntries]).toEqual(['1']);
});

it('keeps the matcher within 2 ms per draft', () => {
  const drafts = [...examples.flatMap(example => example.slice(0, 4) as string[]),
    'z'.repeat(500), ...siteDemos.map(row => row[1])];
  const start = performance.now();
  for (let repetition = 0; repetition < 100; repetition++) for (const draft of drafts) taskNeeds(draft, 'en');
  const average = (performance.now() - start) / (100 * drafts.length);
  console.log('Task rules', average.toFixed(4), 'ms per draft');
  expect(average).toBeLessThan(2);
});
