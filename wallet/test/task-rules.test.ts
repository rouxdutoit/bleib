import { performance } from 'node:perf_hooks';
import { expect, it } from 'vitest';
import { suggestBrowser } from '../src/browser-suggestions.js';
import { browserFacts, browserReceiptPurpose } from '../src/browser-memory.js';
import { aboutDetail } from '../src/about-line.js';
import { kinds, type Entry, type Kind } from '../src/domain.js';
import type { JournalStore } from '../src/journal.js';
import { templateSlot } from '../src/picker.js';
import { assessBrowserCapture } from '../src/browser-capture.js';
import { memoryCategory, memoryDefaults } from '../src/memory-assistance.js';
import { cleanFact } from '../src/local-memory.js';
import type { Language, Slot } from '../src/slots.js';
import { taskNeeds } from '../src/task-rules.js';

const examples: [string, string, string, string, Slot[]][] = [
  ['Book a trip with a hotel near my closest airport', 'Buche eine Reise mit Hotel ab meinem Heimflughafen',
    'What does a hotel rating mean?', 'Was bedeutet der Begriff Fluggast?', ['travel.seat', 'food.diet', 'travel.hotel_budget', 'location.home', 'travel.transport', 'travel.luggage']],
  // A recipe also asks what the kitchen has (review P1-3).
  ['Suggest a dinner recipe for 4', 'Finde ein Rezept fürs Abendessen', 'Convert the recipe from cups to grams',
    'Rechne das Rezept in Gramm um', ['food.diet', 'food.allergy', 'food.servings', 'food.cuisine', 'food.equipment']],
  ['Help me write a cover letter for the job', 'Hilf mir beim Anschreiben für diese Stelle',
    'What is a CV?', 'Was bedeutet Bewerbung?', ['work.role', 'work.experience', 'work.stack', 'location.home']],
  ['Draft an email to my boss', 'Formuliere eine Mail an meine Chefin',
    'What is a valid email address?', 'Was bedeutet E-Mail?', ['work.writing_style', 'work.role']],
  ['Suggest a gift for my brother', 'Such ein Geschenk für meinen Bruder',
    'How do gift cards work?', 'Was bedeutet Geschenk?', ['money.budget', 'people.sibling']],
  ['Build a workout plan for home', 'Erstell einen Trainingsplan für zu Hause',
    'How many runners enter a marathon?', 'Wie lange ist ein Marathon?', ['activities.sport', 'health.injury', 'activities.home_equipment', 'health.condition']],
  ['Compare trainers for me', 'Vergleiche Sneaker für mich',
    'How are trainers manufactured?', 'Wie werden Sneaker hergestellt?', ['money.budget', 'shopping.shoe_size']],
  ['Recommend a restaurant near me', 'Such ein Restaurant in meiner Nähe',
    'What is a Michelin restaurant?', 'Was bedeutet Restaurant?', ['food.diet', 'food.cuisine', 'location.home']],
  ['Help me study for an exam', 'Erstell mir einen Lernplan',
    'What is a study plan?', 'Was bedeutet Lernplan?', ['education.course', 'format.language']],
  // Promise audit P61b: a hike asks about health as a training plan does; packing also asks about medicine.
  ['What should I pack for a hike in the Alps?', 'Was soll ich für eine Wanderung in den Alpen einpacken?',
    'What is a hike in interest rates?', 'Was bedeutet Wanderung?', ['health.condition', 'health.injury', 'health.medication']],
  ['Can I take this with my medication?', 'Was muss ich bei meinem Medikament beachten?',
    'What is diabetes?', 'Was ist Diabetes?', ['health.condition', 'health.medication']],
  // Task coverage gaps (site testing, 29 Nov): the team, running shoes, a hike plan, packing, the weekend and gifts.
  ['Write a message to my team about the launch', 'Schreib eine Nachricht an mein Team zum Launch',
    'What is a team?', 'Was bedeutet Team?', ['work.writing_style', 'work.role']],
  ['Help me choose running shoes', 'Welche Laufschuhe soll ich kaufen?',
    'How are running shoes made?', 'Wie werden Laufschuhe hergestellt?', ['money.budget', 'shopping.shoe_size', 'activities.sport']],
  ['Help me plan a day hike near me', 'Hilf mir, eine Tageswanderung in meiner Nähe zu planen.',
    'What is a hike in interest rates?', 'Was bedeutet Tageswanderung?', ['health.condition', 'health.injury', 'activities.sport', 'location.home']],
  ['What should I pack for a week in Lisbon?', 'Was soll ich für eine Woche in Lissabon einpacken?',
    'What is a packing list?', 'Was bedeutet Handgepäck?', ['travel.luggage']],
  ['What should I do this weekend?', 'Was kann ich am Wochenende machen?',
    'What is a long weekend?', 'Was bedeutet Wochenende?', ['location.home', 'activities.sport']],
  ['What should I get my sister for her birthday?', 'Was soll ich meiner Schwester zum Geburtstag schenken?',
    'When is my sister’s birthday?', 'Wann hat meine Schwester Geburtstag?', ['money.budget', 'people.sibling']],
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
  // Site testing on 0.9.7: the hero demos and wallet card in both languages.
  ['de', 'Schreib ein Anschreiben für diese Stelle.', [['Ich arbeite im Produktdesign.', 'work']],
    ['Ich arbeite im Produktdesign'], ['work.role']],
  ['en', 'Find a restaurant for tonight.', [['I love Thai food.', 'preferences'], ['I am vegetarian.', 'preferences']],
    ['I love Thai food', 'I am vegetarian'], ['food.cuisine', 'food.diet']],
  ['de', 'Such mir ein Restaurant für heute Abend.', [['Ich mag thailändisches Essen.', 'preferences'], ['Ich esse vegetarisch.', 'preferences']],
    ['Ich mag thailändisches Essen', 'Ich esse vegetarisch'], ['food.cuisine', 'food.diet']],
  ['en', 'Help me practise my Spanish.', [['I am learning Spanish.', 'education'], ['Always answer in British English.', 'preferences']],
    ['I am learning Spanish'], ['education.course']],
  ['de', 'Hilf mir, mein Spanisch zu üben.', [['Ich lerne Spanisch.', 'education']], ['Ich lerne Spanisch'], ['education.course']],
  ['de', 'Wie komme ich am Freitag nach Hamburg?', [['Ich reise am liebsten mit dem Zug.', 'preferences']], ['Ich reise am liebsten mit dem Zug'], ['travel.transport']],
];

it('names the task in a receipt in German as in English, for getting there and practice (site testing, 0.9.7)', () => {
  expect(browserReceiptPurpose('gemini', 'How do I get to Hamburg on Friday?', 'en')).toBe('Getting there');
  expect(browserReceiptPurpose('gemini', 'Wie komme ich am Freitag nach Hamburg?', 'de')).toBe('Anreise');
  expect(browserReceiptPurpose('claude', 'Help me practise my Spanish.', 'en')).toBe('Learning');
  expect(browserReceiptPurpose('claude', 'Hilf mir, mein Spanisch zu üben.', 'de')).toBe('Lernen');
});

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

// Promise audit P61b, the site's demo: with a private asthma note, a running plan, workouts, a 5k schedule and a hike
// offer it, and it stays private, so bleib asks each time.
it.each([
  ['en', 'Make me a running plan for next month'], ['en', 'Help me plan workouts for this week'], ['en', 'Plan a 5k training schedule'],
  ['en', 'What should I pack for a hike?'], ['de', 'Erstelle mir einen Laufplan für nächsten Monat'], ['de', 'Was soll ich für eine Wanderung einpacken?'],
] as const)('offers the private health note for the %s draft %s', async (language, question) => {
  const store = memoryStore([['I have asthma.', 'health'], ['I am vegetarian.', 'preferences']]);
  const result = await suggestBrowser(store, { language, question, purpose: '', kinds: [...kinds] }, Date.now());
  expect(result.projection.entries.map(item => item.id)).toEqual(['0']);
  expect([...result.privateEntries]).toEqual(['0']);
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

// Review P1-2: the review's sentences, both sessions' memories and the chat sentences, with the kind and privacy
// each memory gets, the slot it is matched by and the category it is filed under. Private is only ever the flag.
const reviewSentences: [string, Kind, boolean, Slot | undefined, string][] = [
  ['I prefer aisle seats.', 'preferences', false, 'travel.seat', 'travel'],
  ['I prefer travelling by train.', 'preferences', false, 'travel.transport', 'travel'],
  ['I live in Berlin.', 'location', false, 'location.home', 'location'],
  ['I work as a product designer.', 'work', false, 'work.role', 'work'],
  ['I cook with a cast-iron pan.', 'preferences', false, 'food.equipment', 'food'],
  ['I am vegetarian.', 'preferences', false, 'food.diet', 'food'],
  ['I prefer short answers.', 'preferences', false, 'format.length', 'preferences'],
  ['I have asthma.', 'health', true, 'health.condition', 'health'],
  ['Ich bevorzuge einen Gangplatz.', 'preferences', false, 'travel.seat', 'travel'],
  ['Ich reise am liebsten mit dem Zug.', 'preferences', false, 'travel.transport', 'travel'],
  ['Ich wohne in Berlin.', 'location', false, 'location.home', 'location'],
  ['Ich arbeite als Produktdesignerin.', 'work', false, 'work.role', 'work'],
  ['Ich koche mit einer gusseisernen Pfanne.', 'preferences', false, 'food.equipment', 'food'],
  ['Ich esse vegetarisch.', 'preferences', false, 'food.diet', 'food'],
  ['Ich mag kurze Antworten.', 'preferences', false, 'format.length', 'preferences'],
  ['Ich habe Asthma.', 'health', true, 'health.condition', 'health'],
  ['I like green tea in the morning.', 'preferences', false, 'food.drink', 'food'],
  ['Ich trinke morgens gern grünen Tee.', 'preferences', false, 'food.drink', 'food'],
  ['My partner is called Sam.', 'relationships', true, 'people.partner', 'relationships'],
  ['Mein Partner heißt Sam.', 'relationships', true, 'people.partner', 'relationships'],
  ['Antworte immer auf Deutsch.', 'preferences', false, 'format.language', 'preferences'],
  // Promise audit P22: tone, units and what goes in the coffee are everyday; a medicine is health, and stays private.
  ['I prefer a casual tone.', 'preferences', false, 'format.tone', 'preferences'],
  ['Ich bevorzuge einen lockeren Ton.', 'preferences', false, 'format.tone', 'preferences'],
  ['I use metric units.', 'preferences', false, 'format.units', 'preferences'],
  ['I prefer Celsius.', 'preferences', false, 'format.units', 'preferences'],
  ['Ich nutze metrische Einheiten.', 'preferences', false, 'format.units', 'preferences'],
  ['I prefer concise answers.', 'preferences', false, 'format.length', 'preferences'],
  ['I prefer oat milk in my coffee.', 'preferences', false, 'food.drink', 'food'],
  ['Ich trinke Hafermilch im Kaffee.', 'preferences', false, 'food.drink', 'food'],
  ['I’m vegetarian.', 'preferences', false, 'food.diet', 'food'],
  ['I take metformin every morning.', 'health', true, 'health.medication', 'health'],
  ['Ich nehme jeden Morgen Metformin.', 'health', true, 'health.medication', 'health'],
  // Loop-2 P1-5: answer-language and answer-style rules and food likes are everyday in English and German, whatever
  // the closing punctuation.
  ['Always answer in British English.', 'preferences', false, 'format.language', 'preferences'],
  ['Always answer in British English', 'preferences', false, 'format.language', 'preferences'],
  ['Use British spelling.', 'preferences', false, 'format.language', 'preferences'],
  ['Antworte immer auf britischem Englisch.', 'preferences', false, 'format.language', 'preferences'],
  ['Schreib immer in amerikanischem Englisch.', 'preferences', false, 'format.language', 'preferences'],
  ['Use bullet points.', 'preferences', false, undefined, 'preferences'],
  ["Don't use emojis.", 'preferences', false, undefined, 'preferences'],
  ['Explain step by step.', 'preferences', false, undefined, 'preferences'],
  ['Antworte in Stichpunkten.', 'preferences', false, undefined, 'preferences'],
  ['Bitte keine Emojis.', 'preferences', false, undefined, 'preferences'],
  ['Erkläre alles Schritt für Schritt.', 'preferences', false, undefined, 'preferences'],
  ['Duz mich.', 'preferences', false, undefined, 'preferences'],
  ['Ich mag dunkle Schokolade.', 'preferences', false, 'food.dessert', 'food'],
  ['Ich mag dunkle Schokolade', 'preferences', false, 'food.dessert', 'food'],
  ['I like dark chocolate.', 'preferences', false, 'food.dessert', 'food'],
  ['Ich liebe Pizza.', 'preferences', false, 'food.cuisine', 'food'],
  ['Ich esse gern Sushi.', 'preferences', false, 'food.cuisine', 'food'],
  ['I love sushi.', 'preferences', false, 'food.cuisine', 'food'],
  ['Mein Lieblingsessen ist Pasta.', 'preferences', false, 'food.cuisine', 'food'],
  // Promise audit 2 N02: how the person packs is everyday, in English and German.
  ['Carry-on only.', 'preferences', false, 'travel.luggage', 'travel'],
  ['I travel with hand luggage only.', 'preferences', false, 'travel.luggage', 'travel'],
  ['I only travel with carry-on luggage.', 'preferences', false, 'travel.luggage', 'travel'],
  ['Nur Handgepäck.', 'preferences', false, 'travel.luggage', 'travel'],
  ['Ich reise nur mit Handgepäck.', 'preferences', false, 'travel.luggage', 'travel'],
  ['I like café au lait in the morning.', 'preferences', false, 'food.drink', 'food'],
  ['Ich trinke morgens gern Milchkaffee.', 'preferences', false, 'food.drink', 'food'],
];

it('treats copies that differ only in case, spacing or closing punctuation as one sentence, in German too', () => {
  expect(cleanFact('Ich mag dunkle Schokolade.')).toBe(cleanFact('ich mag  dunkle Schokolade'));
  expect(cleanFact('Always answer in British English!')).toBe(cleanFact('always answer in british english'));
});

it.each(reviewSentences)('files %s under a real category with the right privacy', (text, kind, sensitive, slot, category) => {
  expect(memoryDefaults(text)).toEqual({ kind, sensitive });
  expect(templateSlot(text)).toBe(slot);
  expect(memoryCategory({ kind, title: text, slot })).toBe(category);
  // Everyday sentences typed in a chat save quietly; the sensitive ones ask first.
  if (!sensitive && kind === 'preferences') expect(assessBrowserCapture(text)).toMatchObject({ kind: 'preferences', automatic: true });
  if (sensitive) expect(assessBrowserCapture(text).automatic).toBe(false);
});

// Review P1-3: travel modes serve trips and routes; German tolerates modifiers and umlaut words like English does.
const reviewDrafts: [Language, string, Slot[]][] = [
  ['en', 'Plan a long weekend in Lisbon for me in March', ['travel.seat', 'food.diet', 'travel.transport', 'travel.luggage']],
  ['en', 'How do I get from Lisbon to Porto?', ['travel.transport']],
  ['de', 'Plane ein langes Wochenende in Lissabon im März', ['travel.seat', 'food.diet', 'travel.transport', 'travel.luggage']],
  ['de', 'Plane im März ein Wochenende mit Freunden in Lissabon', ['travel.seat', 'food.diet', 'travel.transport', 'travel.luggage']],
  ['de', 'Wie komme ich von Lissabon nach Porto?', ['travel.transport']],
  ['de', 'Plane meinen Sommerurlaub in Italien', ['travel.seat', 'food.diet', 'travel.transport', 'travel.luggage']],
  ['de', 'Such ein Café in meiner Nähe', ['food.diet', 'food.drink', 'location.home']],
  ['de', 'Such eine Übernachtung und plane die Reise nach Wien', ['travel.seat', 'food.diet', 'travel.transport', 'travel.hotel_budget', 'travel.luggage']],
  ['en', 'Find a café near me', ['food.diet', 'food.drink', 'location.home']],
  ['de', 'Schreib mir ein Anschreiben für eine Stelle als Designerin', ['work.role', 'work.experience', 'work.stack', 'location.home']],
];

it.each(reviewDrafts)('matches the review draft (%s) %s', (language, draft, expected) => {
  expect(taskNeeds(draft, language).map(pick => pick.slot).sort()).toEqual([...expected].sort());
});

it('matches flight and measurement preferences without accepting a free-text suffix', () => {
  for (const ending of ['on flights', 'on planes', 'when I fly']) {
    expect(templateSlot('I prefer window seats ' + ending + '.')).toBe('travel.seat');
  }
  for (const join of [', ', ' and ', ', and ']) {
    expect(templateSlot('I prefer short' + join + 'direct answers.')).toBe('format.length');
  }
  expect(templateSlot('I prefer aisle seats on flights because of my injury.')).toBe('health.injury');
  expect(templateSlot('I like morning flights.')).toBe('travel.departure');
  expect(templateSlot('Ich mag Abendflüge.')).toBe('travel.departure');
  for (const text of ['How far is the trail?', 'Wie weit ist es?', 'Convert 12 miles', 'What does it weigh?']) {
    expect(taskNeeds(text, 'en').map(item => item.slot)).toEqual(['format.units']);
  }
  for (const text of ['How far back do written records go?', 'Convert 12 to binary', 'Rechne 42 mal 5']) {
    expect(taskNeeds(text, 'en').map(item => item.slot)).not.toContain('format.units');
  }
  expect(taskNeeds('Plan a day trip from where I live', 'en').map(item => item.slot)).toContain('location.home');
});

it('respects explicit units and meals for other people even with high model scores', async () => {
  const store = memoryStore([['I use metric units.', 'preferences'], ['I am vegetarian.', 'preferences']]);
  for (const [question, slot] of [
    ['Convert 20 km to miles', 'format.units'], ['Rechne 32 Grad Fahrenheit in Celsius um', 'format.units'],
    ['Plan dinner for my colleagues', 'food.diet'], ['Plane ein Abendessen für meine Freunde', 'food.diet'],
  ] as const) {
    const { projection } = await suggestBrowser(store, { question, purpose: '', kinds: [...kinds] }, Date.now(),
      { scores: [{ slot, score: 1 }], floors: [0.82, 0.94] });
    expect(projection.entries).toEqual([]);
  }
});

it('does not interpret the German verb for planning as an airplane', async () => {
  const store = memoryStore([['I prefer aisle seats on planes.', 'preferences']]);
  const { projection } = await suggestBrowser(store, { question: 'Plane eine Reise nach Wien', purpose: '', kinds: [...kinds] }, Date.now(),
    { scores: [{ slot: 'travel.seat', score: 1 }], floors: [0.82, 0.94] });
  expect(projection.entries).toEqual([]);
});
