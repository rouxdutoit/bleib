import { describe, expect, it } from 'vitest';
import { asksEveryTime, automaticSafe } from '../src/browser-automatic.js';
import { browserFactSensitive } from '../src/browser-memory.js';
import { kindMatches } from '../src/memory-kinds.js';
import { memoryDefaults } from '../src/memory-assistance.js';
import { sensitiveTopic } from '../src/memory-topics.js';
import { cities, placesWithArticle, regions } from '../src/place-names.js';
import { templateSlot } from '../src/picker.js';
import type { Slot } from '../src/slots.js';

// Synthetic place and family examples. Each place is a whole city or region, not a district.
const newCities = [
  'Bremen', 'Magdeburg', 'Bremerhaven', 'Dessau-Roßlau', 'Hildesheim', 'Krefeld', 'Mönchengladbach', 'Neuss',
  'Paderborn', 'Recklinghausen', 'Rheine', 'Salzgitter', 'Stralsund', 'Villingen-Schwenningen', 'Wolfsburg',
  'Dornbirn', 'Wels', 'Klosterneuburg', 'Feldkirch', 'Thun', 'Chur', 'Winterthur', 'Bellinzona', 'Schaffhausen',
  'Bath', 'Bradford', 'Blackpool', 'Bournemouth', 'Burnley', 'Coventry', 'Dundee', 'Exeter', 'Gloucester',
  'Ipswich', 'Leicester', 'Limerick', 'Norwich', 'Plymouth', 'Portsmouth', 'Swansea', 'Waterford', 'York',
  'Brno', 'Brünn', 'Białystok', 'Gothenburg', 'Göteborg', 'Katowice', 'Kaunas', 'Košice', 'Malmö', 'Oulu',
  'Rennes', 'Sofia', 'Timișoara', 'Toulouse', 'Wrocław', 'Breslau', 'Zagreb',
  'Andorra la Vella', 'Astana', 'Bamako', 'Bishkek', 'Brasília', 'Dakar', 'Dhaka', 'Freetown', 'Gaborone',
  'Kathmandu', 'Nairobi', 'Ngerulmud', 'Ouagadougou', 'Port Vila', 'Quito', 'Tashkent', 'Thimphu',
  'Albuquerque', 'Calgary', 'Charlotte', 'Dallas', 'Edmonton', 'Fort Worth', 'Gilbert', 'Indianapolis',
  'Kansas City', 'Las Vegas', 'Montréal', 'Oklahoma City', 'Phoenix', 'Sacramento', 'San Antonio', 'Winnipeg',
  'Adelaide', 'Canberra', 'Christchurch', 'Gold Coast', 'Wellington', 'Bloemfontein', 'Kapstadt',
  'Ahmedabad', 'Bengaluru', 'Chennai', 'Hyderabad', 'Kolkata', 'Pune', 'Busan', 'Fukuoka', 'Kyoto',
  'Osaka', 'Sapporo', 'Buenos Aires', 'Curitiba', 'Guadalajara', 'Monterrey', 'Recife', 'São Paulo',
];

const dropped = [
  'Hope', 'Liberty', 'Asylum', 'Church', 'Temple', 'Mosque', 'Hospital', 'Prison', 'Clinic', 'Mercy',
  'Providence', 'Kirche', 'Moschee', 'Krankenhaus', 'Gefängnis', 'Klinik', 'Asyl',
  'Neustadt an der Weinstraße', 'Plzeň',
];

function sharingTemplate(sentence: string, slot: Slot, automatic = true) {
  const defaults = memoryDefaults(sentence);
  expect(templateSlot(sentence)).toBe(slot);
  expect(defaults.sensitive).toBe(false);
  expect(automaticSafe({ kind: defaults.kind, slot }, sentence)).toBe(automatic);
  expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, sentence)).toBe(automatic);
  expect(asksEveryTime(defaults.kind, slot, sentence)).toBe(false);
  expect(browserFactSensitive({ privateKinds: new Set() }, { ...defaults, slot }, sentence)).toBe(false);
}

describe('the closed, vetted locality list', () => {
  it.each(newCities)('automatically shares the whole city %s in English and German', city => {
    sharingTemplate(`I live in ${city}.`, 'location.home');
    sharingTemplate(`Ich wohne in ${city}.`, 'location.home');
  });

  it.each([
    'Alabama', 'Alaska', 'North Carolina', 'New Hampshire', 'Oregon', 'Rhode Island', 'Wyoming',
    'Alberta', 'Manitoba', 'Newfoundland and Labrador', 'Nova Scotia', 'Nunavut', 'Saskatchewan', 'Yukon',
    'Baden-Württemberg', 'Hessen', 'Sachsen-Anhalt', 'Thüringen', 'Kärnten', 'Niederösterreich',
    'Oberösterreich', 'Steiermark', 'Vorarlberg', 'Aargau', 'Appenzell Innerrhoden', 'Graubünden',
    'Nidwalden', 'Tessin', 'Thurgau', 'Wallis', 'Northern Ireland', 'Scotland', 'Wales',
  ])('asks before sharing the region %s in English and German', region => {
    for (const sentence of [`I live in ${region}.`, `Ich wohne in ${region}.`]) {
      expect(automaticSafe({ kind: 'location', slot: 'location.home' }, sentence)).toBe(false);
      expect(asksEveryTime('location', 'location.home', sentence)).toBe(true);
    }
  });

  it('accepts a city that is also the name of a region', () => {
    sharingTemplate('I live in Bremen.', 'location.home');
  });

  it('uses the same exact membership for qualifiers, work and family', () => {
    sharingTemplate('I live in Bremen, Germany.', 'location.home');
    sharingTemplate('I live in Nairobi, Kenya.', 'location.home');
    sharingTemplate('Ich wohne in Jakarta, Indonesien.', 'location.home');
    sharingTemplate('Ich arbeite in Magdeburg, Sachsen-Anhalt.', 'location.office');
    sharingTemplate('My parents live in Bradford.', 'people.parent', false);
    sharingTemplate('My grandparents live in Porto.', 'people.grandparent', false);
    sharingTemplate('Meine Großeltern wohnen in Graz.', 'people.grandparent', false);
    sharingTemplate('My in-laws live in Porto.', 'people.in_law', false);
    sharingTemplate('Meine Schwiegereltern leben in Bern.', 'people.in_law', false);
  });

  it('rechecks every shipped spelling against all sensitive-topic and health, identity and relationship lexicons', () => {
    for (const name of new Set([...cities, ...regions, ...placesWithArticle])) {
      expect(sensitiveTopic(name), name).toBeUndefined();
      expect(sensitiveTopic(`I live in ${name}.`), name).toBeUndefined();
      expect(sensitiveTopic(`Ich wohne in ${name}.`), name).toBeUndefined();
      expect(kindMatches(name).filter(kind => ['health', 'identity', 'relationships'].includes(kind)), name).toEqual([]);
    }
  });

  it.each(dropped)('keeps the dropped sensitive or institutional name %s out', name => {
    expect(cities.has(name)).toBe(false);
    expect(regions.has(name)).toBe(false);
    for (const sentence of [`I live in ${name}.`, `Ich wohne in ${name}.`]) {
      expect(automaticSafe({ kind: 'location', slot: 'location.home' }, sentence), sentence).toBe(false);
      expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, sentence), sentence).toBe(false);
    }
  });

  it.each([
    'I live in Mitte, Berlin.', 'Ich wohne in Berlin-Kreuzberg.', 'I live in Bremen-Nord.',
    'I live in Leipzig-Plagwitz.', 'Ich wohne in München-Schwabing.', 'I live in Berlin Mitte.',
    'I live on Baker Street.', 'I live in Oxford Street.', 'Ich wohne in der Hauptstraße.',
    'Ich wohne in Berliner Straße 12.', 'I live at 10 Downing Street.', 'I live in 10115 Berlin.',
    'I live near Berlin on Baker Street.', 'My grandparents live in Bremen-Nord.',
    'My in-laws live in a nursing home in Porto.',
  ])('does not automatically share a district, street, address or institution: %s', sentence => {
    for (const kind of ['location', 'preferences', 'work'] as const) {
      expect(automaticSafe({ kind, slot: 'unclassified' }, sentence), sentence).toBe(false);
    }
  });
});

describe('additional closed everyday shapes', () => {
  it.each<readonly [Slot, string]>([
    ['location.home', 'I live near Berlin.'], ['location.home', 'Ich wohne in der Nähe von Bremen.'],
    ['location.home', 'I live in Lisbon now.'], ['people.sibling', 'I have a twin brother.'],
    ['people.sibling', 'I have two brothers and a sister.'], ['people.child', 'I have a son and a daughter.'],
    ['people.child', 'I have two kids (5 and 8).'], ['people.sibling', 'I have no siblings.'],
    ['people.sibling', "I'm an only child."], ['people.child', 'My kids are 5 and 8.'],
    ['people.child', 'We have two kids.'], ['people.child', 'I am married with two kids.'],
    ['people.child', 'Ich habe zwei Kinder im Alter von 5 und 8.'], ['people.sibling', 'Ich bin Einzelkind.'],
    ['people.child', 'Wir haben zwei Kinder.'], ['people.sibling', 'Ich habe einen Zwillingsbruder.'],
  ])('keeps the task slot and sharing policy for %s: %s', (slot, sentence) =>
    sharingTemplate(sentence, slot, slot === 'location.home'));

  it.each([
    "I'm from Lisbon.", 'My parents are from Porto.', 'Ich komme aus Bayern.', "I don't eat pork or beef.",
    'My wife and I have two kids.', 'I have a wife.', 'Meine Partnerin wohnt in Graz.',
    'I have a twin brother called Tom.', 'I have two children (5 and 8) with autism.',
    'I have two brothers and a sister in prison.', 'I am married with two kids from my first marriage.',
    'We have two kids with shared custody.', 'My grandparents live in a hospice.',
  ])('continues to ask for a protected or open form: %s', sentence => {
    expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, sentence)).toBe(false);
  });

  it('respects the People privacy setting for the added family slots', () => {
    for (const sentence of ['My grandparents live in Porto.', 'My in-laws live in Porto.', 'My kids are 5 and 8.']) {
      const slot = templateSlot(sentence);
      const defaults = memoryDefaults(sentence);
      expect(browserFactSensitive({ privateKinds: new Set(['relationships']) }, { ...defaults, slot }, sentence)).toBe(true);
    }
  });
});
