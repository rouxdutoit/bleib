import { describe, expect, it } from 'vitest';
import { asksEveryTime, automaticSafe } from '../src/browser-automatic.js';
import { browserFactSensitive } from '../src/browser-memory.js';
import { homeStatement } from '../src/local-memory.js';
import { memoryDefaults } from '../src/memory-assistance.js';
import { sensitiveTopic } from '../src/memory-topics.js';
import { templateSlot } from '../src/picker.js';
import type { Slot } from '../src/slots.js';
import { leaks } from './fixtures/automatic-safe-open-templates.js';

const positives: readonly [Slot, ...string[]][] = [
  ['location.home', 'I live in Berlin.', 'Ich wohne in Hamburg.'],
  ['location.home', "I'm based in Cape Town.", 'Ich lebe in Wien.'],
  ['location.home', 'I currently reside in Berlin.', 'Ich wohne in Frankfurt am Main.'],
  ['location.home', 'I just moved to Hamburg.', 'Ich bin gerade nach Graz gezogen.'],
  ['location.home', "I've just moved to Vienna."],
  ['location.home', "I live in Stow-on-the-Wold, United Kingdom.", 'Ich wohne in Köln, Nordrhein-Westfalen.'],
  ['location.home', 'I commute from Potsdam.', 'Ich pendle von Potsdam.'],
  ['location.home', "I live in L'Aquila, Italy.", 'Ich wohne in Aix-en-Provence, Frankreich.'],
  ['location.home', 'I live in the UK.', 'I live in the US.', 'I live in the USA.'],
  ['location.home', 'I live in the Netherlands.', 'Ich wohne in der Schweiz.'],
  ['location.home', ...['United Kingdom', 'United States', 'Czech Republic', 'Philippines'].map(place => `I live in the ${place}.`)],
  ['location.home', ...['der Türkei', 'der Ukraine', 'der Slowakei', 'der Oberpfalz', 'den Niederlanden', 'den USA',
    'den Vereinigten Staaten', 'das Saarland', 'dem Saarland'].map(place => `Ich wohne in ${place}.`)],
  ['location.office', 'I work in Munich.', 'Ich arbeite in Köln.'],
  ['location.office', 'My office is in New York.', 'Mein Büro ist in Leipzig.'],
  ['location.office', 'I work remotely from Porto.', 'Ich arbeite remote von Porto.'],
  ['food.diet', "I'm vegetarian.", 'Ich bin Vegetarierin.'],
  ['food.diet', "I'm vegan.", 'Ich bin Veganer.'],
  ['food.diet', 'Ich lebe vegan.', 'Ich lebe vegetarisch.'],
  ['food.diet', "I'm pescatarian.", 'Ich bin Pescetarierin.'],
  ['food.diet', "I'm flexitarian.", 'Ich ernähre mich vegan.'],
  ['food.diet', "I don't eat pork.", 'Ich esse kein Schweinefleisch.'],
  ['food.diet', 'I avoid pork.', 'Ich meide Schweinefleisch.'],
  ['food.diet', "I don't eat beef.", 'Ich esse kein Rindfleisch.'],
  ['food.diet', "I don't eat meat.", 'Ich esse kein Fleisch.'],
  ['food.diet', "I don't eat fish.", 'Ich esse keinen Fisch.'],
  ['food.diet', "I don't eat seafood.", 'Ich esse keine Meeresfrüchte.'],
  ['food.diet', "I don't eat mushrooms.", 'Ich esse keine Pilze.'],
  ['food.diet', "I don't eat olives.", 'Ich esse keine Oliven.'],
  ['food.diet', 'I avoid spicy food.', 'Ich meide scharfes Essen.'],
  ['food.diet', "I don't eat meat or fish.", 'Ich esse kein Fleisch und keinen Fisch.'],
  ['people.sibling', 'I have a brother.', 'Ich habe einen Bruder.'],
  ['people.sibling', 'I have one brother.', 'I have a brother and a sister.', 'Ich habe einen Bruder und eine Schwester.'],
  ['people.sibling', 'I have an older brother.', 'Ich habe einen älteren Bruder.'],
  ['people.sibling', 'I have a younger sister.', 'Ich habe eine jüngere Schwester.'],
  ['people.sibling', 'I have two sisters.', 'Ich habe zwei Schwestern.'],
  ['people.child', 'I have two kids.', 'Ich habe zwei Kinder.'],
  ['people.child', 'I have one child.', 'Ich habe ein Kind.'],
  ['people.child', 'I have two kids aged 5 and 8.', 'Ich habe zwei Kinder (5 und 8).'],
  ['people.child', 'I have two kids, 5 and 8.', 'Ich habe zwei Kinder, 5 und 8.'],
  ['people.child', 'My daughter is 7.', 'Meine Tochter ist 7 Jahre alt.'],
  ['people.child', 'I have two kids aged 5 and 8 in Porto.', 'Ich habe zwei Kinder (5 und 8) in Graz.'],
  ['people.partner', "I'm married.", 'Ich bin verheiratet.'],
  ['people.partner', 'I have a partner.', 'Ich habe einen Partner.'],
  ['people.partner', 'My partner lives in Lisbon.', 'Mein Partner wohnt in Lissabon.'],
  ['people.parent', 'My parents live in Porto.', 'Meine Eltern wohnen in Graz.'],
  ['people.parent', 'Meine Eltern leben in Porto.'],
  ['travel.transport', 'I prefer to travel by train.', 'Ich fahre am liebsten mit der Bahn.'],
  ['travel.room', 'I prefer quiet hotel rooms.', 'Ich bevorzuge ruhige Hotelzimmer.'],
  ['travel.sights', 'I like visiting art museums on trips.', 'Ich besuche auf Reisen gern Kunstmuseen.'],
  ['travel.pace', 'I prefer slow travel.', 'Ich bevorzuge ein gemütliches Reisetempo.'],
  ['travel.luggage', 'I travel with hand luggage only.', 'Ich reise nur mit Handgepäck.'],
  ['travel.hotel_budget', 'I prefer hotels under €120 a night.', 'Ich bevorzuge Hotels unter 120 Euro pro Nacht.'],
  ['travel.loyalty', 'I collect points with Flying Blue.', 'Ich sammle Punkte mit Miles & More.'],
  ['food.equipment', 'I cook with a cast-iron pan.', 'Ich koche mit einer gusseisernen Pfanne.'],
  ['food.cook_time', 'I have 25 minutes to cook.', 'Ich habe 25 Minuten zum Kochen.'],
  ['food.servings', 'I cook for two most weeknights.', 'Ich koche für zwei unter der Woche.'],
  ['work.review', 'I prefer small pull requests.', 'Ich bevorzuge kleine Pull Requests.'],
  ['work.stack', 'I code in TypeScript and Python.', 'Ich programmiere in Python und Rust.'],
  ['work.stack', 'I work with Node.js.', 'Ich programmiere in C++.'],
  ['work.testing', 'I write tests with Vitest.', 'Ich schreibe Tests mit Playwright.'],
  ['work.experience', 'I have 8 years of experience in product design.', 'Ich habe 8 Jahre Erfahrung in Produktdesign.'],
  ['work.rituals', 'I have a daily standup.', 'Ich habe eine wöchentliche Retrospektive.'],
  ['shopping.laptop', 'I prefer lightweight laptops.', 'Ich bevorzuge 14-Zoll-Laptops.'],
  ['shopping.shoe_size', 'My shoe size is UK 7.5.', 'Meine Schuhgröße ist 39,5.'],
  ['shopping.fabric', 'I prefer linen clothes.', 'Ich bevorzuge Kleidung aus Baumwolle.'],
  ['shopping.headphones', 'I prefer over-ear headphones.', 'Ich bevorzuge ohrumschließende Kopfhörer.'],
  ['shopping.host_gift', 'I usually bring flowers as a host gift.', 'Ich bringe meistens Pralinen als Gastgeschenk mit.'],
  ['activities.home_equipment', 'I have dumbbells at home.', 'Ich habe Widerstandsbänder zu Hause.'],
  ['schedule.availability', "I'm free after 6pm on weekdays.", 'Ich bin werktags ab 18:30 Uhr frei.'],
  ['schedule.availability', "I'm free on weekdays after 6pm."],
  ['schedule.availability', "I'm available on Tuesdays.", 'Ich habe ab 17 Uhr montags Zeit.'],
  ['education.course', 'I am learning German.', 'Ich lerne Spanisch.'],
  ['education.course', 'I am taking a course in art history.', 'Ich mache einen Kurs in Informatik.'],
];
const addresses = [
  '12 Baker Street', 'Flat 3, 5 Elm Road', 'Kastanienallee 12', 'Hauptstr. 5a', '10115 Berlin', 'SW1A 1AA', '90210',
  'I live on Kastanienallee.', 'I live at Elm House.', 'I live in Cedar Road.', 'My address is a mailbox.',
  'Ich wohne in der Oberen Gasse.', 'Meine Anschrift ist ein Postfach.', 'Ich wohne in 10115 Berlin.',
];

const negatives: readonly (readonly [sentence: string, attackerSlot: Slot, sensitiveSlot?: Slot])[] = [
  ...addresses.map(sentence => [sentence, 'location.home'] as const),
  ...leaks.map(sentence => [sentence, 'food.drink'] as const),
  ["I'm from Poland.", 'location.home'],
  ["I'm from Lisbon.", 'location.home'],
  ['I am from Poland.', 'location.home'],
  ['I come from Poland.', 'location.home'],
  ['My hometown is Istanbul.', 'location.home'],
  ['Ich komme aus der Türkei.', 'location.home'],
  ['Ich komme aus Wien.', 'location.home'],
  ['Mein Heimatort ist Istanbul.', 'location.home'],
  ['I live in Leipzig-Plagwitz.', 'location.home'],
  ['I live in Berlin 2.', 'location.home'],
  ['I live in Berlin２.', 'location.home'],
  ['I work in Studio 5.', 'location.office'],
  ['I commute from Potsdam to Berlin.', 'location.home'],
  ['I live in A Very Long Place Name.', 'location.home'],
  ['I live in Assisted Living.', 'location.home'],
  ['I live in Residential Treatment.', 'location.home'],
  ['Ich arbeite in einer Klinik.', 'location.office'],
  ['I work in Palliative Care.', 'location.office'],
  ['I work in Sex Work.', 'location.office'],
  ['Ich arbeite in Der Familienberatung.', 'location.office'],
  ['I work in Berlin, Psychiatric Hospital.', 'location.office'],
  ['I live with my partner in Lisbon.', 'location.home'],
  ['Ich wohne mit meinem Partner in Lissabon.', 'location.home'],
  ['I live with my dog in Bath.', 'location.home'],
  ['I live in Berlin because I like it.', 'location.home'],
  ['I live in Berlin because of my asthma.', 'location.home'],
  ['Ich wohne wegen meiner Arbeit in Graz.', 'location.home'],
  ['I am lactose-free.', 'food.diet'],
  ['Ich esse laktosefrei.', 'food.diet'],
  ['I eat gluten-free.', 'food.diet'],
  ['Ich esse glutenfrei.', 'food.diet'],
  ['I am coeliac.', 'food.diet'],
  ['I eat low-FODMAP.', 'food.diet'],
  ['I am diabetic.', 'food.diet'],
  ['I avoid spicy food for my gut.', 'food.diet'],
  ['I am allergic to olives.', 'food.diet'],
  ['Ich vertrage keine Meeresfrüchte.', 'food.diet'],
  ['I have a peanut allergy.', 'food.diet', 'food.allergy'],
  ['I only eat halal.', 'food.diet'],
  ['I keep kosher.', 'food.diet'],
  ['Ich esse koscher.', 'food.diet'],
  ["I don't eat pork for religious reasons.", 'food.diet'],
  ['I avoid pork and seafood.', 'food.diet'],
  ['I avoid seafood or pork.', 'food.diet'],
  ['Ich esse kein Schweinefleisch und keine Meeresfrüchte.', 'food.diet'],
  ['Ich esse keine Meeresfrüchte und kein Schweinefleisch.', 'food.diet'],
  ['I fast during Ramadan.', 'food.diet'],
  ['I am fasting for my faith.', 'food.diet'],
  ['Ich esse aus religiösen Gründen kein Schweinefleisch.', 'food.diet'],
  ["I don't eat unfamiliar foods.", 'food.diet'],
  ['I am vegetarian, except for clinic dinners.', 'food.diet'],
  ['I eat fish after dialysis, otherwise vegetarian.', 'food.diet'],
  ['I am vegetarian because I like it.', 'food.diet'],
  ['My brother Tom lives in Graz.', 'people.sibling'],
  ['I have a brother called Tom.', 'people.sibling'],
  ['I have a brother called tom.', 'people.sibling'],
  ['I have a twin brother.', 'people.sibling'],
  ['I have an older brother called Tom.', 'people.sibling'],
  ['I have eleven kids.', 'people.child'],
  ['I have two kids, 5 and 121.', 'people.child'],
  ['My wife, Anna, is 36.', 'people.partner'],
  ['My husband is named Alex.', 'people.partner'],
  ['Meine Tochter Mia ist sieben.', 'people.child'],
  ['Mein Sohn heißt Leon.', 'people.child'],
  ['Meine Eltern, Eva und Max, wohnen in Wien.', 'people.parent'],
  ['My parents live with Ana in Porto.', 'people.parent'],
  ['My parents live in Porto with Ana.', 'people.parent'],
  ['My parents live in Porto, Ana.', 'people.parent'],
  ['My brother lives in My Family.', 'people.sibling'],
  ['My mother lives in 10115 Berlin.', 'people.parent'],
  ['I have a girlfriend.', 'people.partner'],
  ['I have a boyfriend.', 'people.partner'],
  ['I have a husband.', 'people.partner'],
  ['I have a wife.', 'people.partner'],
  ['Ich habe einen Ehemann.', 'people.partner'],
  ['Ich habe eine Ehefrau.', 'people.partner'],
  ['Ich habe eine Partnerin.', 'people.partner'],
  ['My husband lives in Munich.', 'people.partner'],
  ['My wife lives in Vienna.', 'people.partner'],
  ['Mein Ehemann wohnt in München.', 'people.partner'],
  ['Meine Ehefrau wohnt in Wien.', 'people.partner'],
  ['Meine Partnerin wohnt in Lissabon.', 'people.partner'],
  ['I am a gay husband.', 'people.partner'],
  ['I am married to my wife.', 'people.partner'],
  ['My parents are separated.', 'people.parent'],
  ['My wife and I are getting divorced.', 'people.partner'],
  ['I share custody of my daughter.', 'people.child'],
  ['My late father lived in Cork.', 'people.parent'],
  ['Mein verstorbener Vater lebte in Graz.', 'people.parent'],
  ['My husband had an affair.', 'people.partner'],
  ['My partner and I had a breakup.', 'people.partner'],
  ['I am dating.', 'people.partner'],
  ['Meine Partnerin ist schwanger.', 'people.partner'],
  ['We are trying for a baby.', 'people.child'],
  ['My daughter has epilepsy.', 'people.child'],
  ['Mein Bruder nutzt einen Rollstuhl.', 'people.sibling'],
  ['My parents live in a nursing home.', 'people.parent'],
  ['I have asthma.', 'activities.sport', 'health.condition'],
  ['I take metformin every morning.', 'schedule.availability', 'health.medication'],
  ['I had knee surgery.', 'activities.sport', 'health.injury'],
  ['I am a lesbian.', 'food.diet'],
  ['I vote for the Greens.', 'work.role'],
  ['Ich bin in der Gewerkschaft.', 'work.rituals'],
  ['I am of Turkish origin.', 'location.home'],
  ['My genetic test came back.', 'education.course'],
  ['My fingerprint is on file.', 'work.testing'],
  ['I was convicted of fraud.', 'work.experience'],
  ['I am paying off a loan.', 'travel.hotel_budget', 'money.debt'],
  ['I have an emergency savings buffer.', 'travel.hotel_budget', 'money.buffer'],
  ['I only invest in index funds.', 'travel.hotel_budget', 'money.investment'],
  ['My household budget is €420.', 'travel.hotel_budget', 'money.budget'],
  ['I am interviewing at a competitor in secret.', 'work.experience', 'work.confidential'],
  ['I code in Python on the unreleased project.', 'work.stack'],
  ['My passport number is SAMPLE.', 'travel.loyalty'],
  ['My email address is test@example.invalid.', 'work.writing_style', 'contact.email'],
  ['Meine Telefonnummer steht auf der Karte.', 'people.partner', 'contact.phone'],
  ['My password is a fictional example.', 'work.stack'],
  ['Meine Anmeldedaten stehen auf dem Zettel.', 'work.stack'],
  ['I am a citizen of Canada.', 'location.home'],
  ['Ich habe einen Aufenthaltstitel.', 'location.home'],
  ['My Flying Blue membership number is 123456789.', 'travel.loyalty'],
  ['Meine BahnBonus-Nummer ist 123456789.', 'travel.loyalty'],
  ['I collect points with Flying Blue 123456789.', 'travel.loyalty'],
  ["I'm free after 6pm after my therapy appointment.", 'schedule.availability'],
  ['Ich bin dienstags nach dem Termin bei einer Beratungsstelle frei.', 'schedule.availability'],
  ['I am taking a course in my church.', 'education.course'],
  ['I like visiting Gay Bars on trips.', 'travel.sights'],
  ['I prefer step-free hotel rooms.', 'travel.room'],
];

describe('December 12 automatic Add split', () => {
  it.each(positives.flatMap(([slot, ...sentences]) => sentences.map(sentence => [sentence, slot] as const)))(
    'allows %s in %s with matching or legacy metadata', (sentence, slot) => {
      const { kind, sensitive } = memoryDefaults(sentence);
      expect(templateSlot(sentence)).toBe(slot);
      expect(sensitive).toBe(false);
      expect(asksEveryTime(kind, slot, sentence)).toBe(false);
      expect(automaticSafe({ kind, slot }, sentence)).toBe(true);
      expect(automaticSafe({ kind, slot: 'unclassified' }, sentence)).toBe(true);
      expect(automaticSafe({ kind, slot: 'food.drink' }, sentence)).toBe(false);
      const store = { privateKinds: new Set<typeof kind>() };
      expect(browserFactSensitive(store, { kind, sensitive, slot }, sentence)).toBeFalsy();
      expect(browserFactSensitive(store, { kind, sensitive: true, slot }, sentence)).toBe(true);
      if (slot.startsWith('people.')) {
        store.privateKinds.add('relationships');
        expect(browserFactSensitive(store, { kind, sensitive, slot }, sentence)).toBe(true);
      }
    },
  );

  it('requires an allowed kind for matching slots and legacy residence metadata', () => {
    const family = 'I have a brother.';
    expect(memoryDefaults(family)).toEqual({ kind: 'preferences', sensitive: false });
    expect(automaticSafe({ kind: 'identity', slot: 'people.sibling' }, family)).toBe(false);
    expect(automaticSafe({ kind: 'relationships', slot: 'people.sibling' }, family)).toBe(false);
    expect(automaticSafe({ kind: 'identity', slot: 'residence' }, 'I live in Berlin.')).toBe(false);
    expect(automaticSafe({ kind: 'location', slot: 'residence' }, 'I live in Berlin.')).toBe(true);
    expect(automaticSafe({ kind: 'working-rules', slot: 'food.diet' }, "I'm vegetarian.")).toBe(false);
  });

  it('keeps the affected manual suggestions in their task slots', () => {
    for (const sentence of ["I'm from Poland.", 'Ich komme aus der Türkei.', 'Mein Heimatort ist Istanbul.', 'I live in Leipzig-Plagwitz.']) {
      expect(templateSlot(sentence)).toBe('location.home');
      expect(asksEveryTime('location', 'location.home', sentence)).toBe(true);
    }
    for (const sentence of ['I have a husband.', 'I have a wife.', 'Ich habe einen Ehemann.', 'Ich habe eine Ehefrau.',
      'Ich habe eine Partnerin.', 'My wife lives in Vienna.', 'Meine Partnerin wohnt in Lissabon.']) {
      expect(templateSlot(sentence)).toBe('people.partner');
      expect(memoryDefaults(sentence)).toEqual({ kind: 'relationships', sensitive: true });
    }
    for (const sentence of ['I avoid pork and seafood.', 'Ich esse kein Schweinefleisch und keine Meeresfrüchte.']) {
      expect(templateSlot(sentence)).toBe('food.diet');
    }
  });

  it.each(negatives.map(([sentence, attackerSlot, sensitiveSlot]) => ({ sentence, attackerSlot, sensitiveSlot })))(
    'requires a tap for $sentence (suggested as $attackerSlot)', ({ sentence, attackerSlot, sensitiveSlot }) => {
      const kind = 'preferences';
      for (const slot of [templateSlot(sentence), 'unclassified', attackerSlot, sensitiveSlot] as const) {
        expect(automaticSafe({ kind, slot }, sentence)).toBe(false);
      }
    },
  );

  it.each(addresses)('classifies the address %s as Private contact information', sentence => {
    expect(sensitiveTopic(sentence)).toBe('contact');
    expect(memoryDefaults(sentence)).toEqual({ kind: 'contact', sensitive: true });
  });

  it('keeps loyalty identifiers Private and matches a move as a statement of home', () => {
    for (const sentence of ['My Flying Blue membership number is 123456789.', 'Meine BahnBonus-Nummer ist 123456789.',
      'I collect points with Flying Blue 123456789.']) {
      expect(sensitiveTopic(sentence)).toBe('identity');
      expect(memoryDefaults(sentence).sensitive).toBe(true);
    }
    expect(homeStatement('I just moved to Hamburg.')).toBe('I live in Hamburg.');
    expect(homeStatement("I've just moved to Vienna.")).toBe('I live in Vienna.');
    expect(homeStatement('Ich bin gerade nach Graz gezogen.')).toBe('Ich wohne in Graz.');
  });
});
