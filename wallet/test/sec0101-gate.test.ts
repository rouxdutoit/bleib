import { describe, expect, it } from 'vitest';
import { asksEveryTime, automaticSafe } from '../src/browser-automatic.js';
import { browserFactSensitive } from '../src/browser-memory.js';
import { kinds, type Kind } from '../src/domain.js';
import { memoryDefaults } from '../src/memory-assistance.js';
import { templateSlot } from '../src/picker.js';
import { regions } from '../src/place-names.js';

const slots = [undefined, 'unclassified', 'residence', 'location.home', 'location.office', 'people.child', 'people.sibling', 'people.parent',
  'people.grandparent', 'people.in_law', 'people.partner', 'food.diet', 'travel.loyalty', 'schedule.availability', 'work.stack', 'work.role',
  'education.course', 'shopping.shoe_size', 'travel.hotel_budget', 'activities.sport', 'travel.seat'];

function full(sentence: string, kind: Kind, slot: string | undefined, privateKinds: Kind[] = []) {
  return automaticSafe({ kind, slot }, sentence) && !asksEveryTime(kind, slot, sentence) &&
    !browserFactSensitive({ privateKinds: new Set(privateKinds) }, { kind, slot, sensitive: memoryDefaults(sentence).sensitive }, sentence);
}
function natural(sentence: string) {
  const kind = memoryDefaults(sentence).kind;
  const slot = templateSlot(sentence) ?? 'unclassified';
  return { kind, slot, auto: full(sentence, kind, slot) };
}

const reviewed: Record<string, string[]> = {
  origin: [
    'My home is Syria.', 'My home is in Syria.', 'My home is Poland.', 'My home is Turkey.', 'My home is Palestine.', 'My home is Kabul.',
    'Mein Zuhause ist Syrien.', 'Mein Zuhause ist die Türkei.', 'Mein Wohnort ist Damaskus.', 'Meine Wohnort ist Kabul.', "I'm from Lagos.", 'I come from Cairo.',
    'I am from Poland.', 'Ich komme aus Polen.', 'Ich bin aus Polen.', 'I commute from Syria.', 'Ich pendle aus Syrien.', 'Ich pendle von Polen.',
    'I was born in Lagos.', 'I grew up in Cairo.', 'Ich bin in Kairo geboren.', 'I am originally from Lagos.', 'My hometown is Lagos.', 'Mein Heimatort ist Lagos.',
    "I'm based in Syria.", 'I am based in Kabul.',
  ],
  genderedSpouse: [
    'I have a husband.', 'I have a wife.', 'Ich habe einen Ehemann.', 'Ich habe eine Ehefrau.', 'Ich habe eine Partnerin.', 'Ich habe einen Partner.',
    'Mein Partner wohnt in Lissabon.', 'Meine Partnerin wohnt in Lissabon.', 'My husband lives in Lisbon.', 'My wife lives in Lisbon.',
    'Mein Mann wohnt in Lissabon.', 'Meine Frau wohnt in Lissabon.', 'I have a boyfriend.', 'I have a girlfriend.', "I'm married to a man.",
    'Ich bin verheiratet und habe einen Sohn.', 'I am married with a husband.', 'My partner lives in Male.',
  ],
  names: [
    'I have a brother in Jordan.', 'My son lives in Jordan.', 'I have a daughter in Charlotte.', 'My sister lives in Sofia.', 'My partner lives in Sofia.',
    'My daughter lives in Victoria.', 'My brother lives in Lincoln.', 'I have a son in Austin.', 'I have a kid aged 5 in Madison.', 'My parents live in Florence.',
    'I have a brother Jordan.', 'I have a daughter Charlotte.', 'My daughter is Charlotte.', 'My son is Austin.', 'I have a son, Austin.',
    'I have two kids, Austin and Charlotte.', 'I have two kids in Austin and Charlotte.', 'I have a son and a daughter in Austin, Texas.',
    'I have a brother in Victoria, Victoria.', 'My mother lives in Georgia.', 'My mother lives in Chad.', 'My sibling lives in Adelaide.',
    'Mein Bruder wohnt in Jordan.', 'Meine Tochter wohnt in Sofia.', 'Ich habe einen Bruder in Lincoln.', 'Mein Sohn ist Austin.',
  ],
  familyEvents: [
    'I have a brother in Reading.', 'I have a son in Durham.', 'I have a brother in Hull.', 'My father lives in Bath.', 'My mother lives in Nice.',
    'My child lives in Christchurch.', 'I have no siblings.', "I'm an only child.", 'I have a twin brother.', 'I have a twin sister aged 30.',
    'My mother is 0.', 'My father is 120.', 'My son is 0.', 'My daughter is 17.', 'I have a daughter aged 15 in Berlin.', 'I have 10 kids.',
    'I have two children aged 0 and 1.', 'We have a child aged 0.', "I'm married with one child.", 'I am married with two kids aged 5 and 8.',
    'Ich bin verheiratet und habe zwei Kinder (5 und 8).', 'Ich habe ein Kind (0).', 'Meine Großeltern wohnen in Jerusalem.', 'My in-laws live in Tehran.',
    'My grandparents live in Ramallah.', 'My parents live in Kabul.', 'My parents live in Pyongyang.', 'My partner lives in Kyiv.', 'My kids live in Hamburg.',
    'My son lives in Hamburg.', 'My children live in Porto.', 'Meine Kinder wohnen in Hamburg.', 'My father is 80.', 'My mum is 94.',
    'I had a brother.', 'I have a brother who lives in Berlin.', 'I have one sibling aged 3.', 'Ich habe keine Geschwister.', 'I have two parents.',
    'I have a father.', 'Ich habe eine Mutter.', 'I have a mother in Porto.', 'I have a father in Bath.',
  ],
  health: [
    "I don't eat seafood.", 'I avoid seafood.', 'I avoid spicy food.', 'I never eat spicy food.', "I don't eat fish or seafood.", 'I avoid mushrooms.',
    'I avoid pork.', "I don't eat pork.", 'I never eat pork.', 'Ich esse kein Schweinefleisch.', 'Ich meide Schweinefleisch.', "I don't eat beef.",
    'I avoid beef.', 'Ich esse kein Rindfleisch.', "I don't eat pork or seafood.", "I don't eat beef or pork.", "I don't eat meat or fish.",
    'I avoid any meat.', 'I prefer quiet hotel rooms.', 'I prefer hotel rooms on a high floor.', 'I have an exercise bike at home.',
    'I prefer one activity a day on trips.', 'I prefer a relaxed pace when I travel.', 'I have 5 minutes to cook.', 'I cook meals in under 10 minutes.',
    "I'm free on weekdays.", "I'm available on weekdays after 9am.", 'Ich bin werktags frei.', 'Ich habe unter der Woche Zeit.',
    "I'm plant-based.", 'I eat plant-based.', 'I cook vegan.', 'Ich lebe vegan.', 'I cook for one.', 'I cook for one most nights.',
    'I never fly.', 'I avoid flying.', "I don't fly.", 'Ich fliege nie.', 'I drink decaf.', 'I wear size 16 shoes.',
  ],
  art9: [
    'I live in Vatican City.', 'I live near Jerusalem.', 'I live in Ramallah.', 'I live in Palestine.', 'I live in Israel.', 'I live in Salt Lake City.',
    'I study theology.', 'I am learning Arabic.', 'I am learning Hebrew.', "I'm learning Turkish.", 'Ich lerne Arabisch.', 'I study history.',
    "I'm free on Fridays after 1pm.", "I'm free on Sundays.", "I'm available on Saturdays.", 'Ich bin freitags ab 13 Uhr frei.', 'Ich bin samstags frei.',
    'I work in healthcare.', 'I work in HR.', 'I am a nurse.', 'I work in education.', 'I work in Jerusalem.', 'My office is in Vatican City.',
  ],
  money: [
    'I prefer budget hotels.', 'I prefer hotels under €40 a night.', 'I prefer hotels under $9999 a night.', 'Ich bevorzuge günstige Hotels.',
    'Ich bevorzuge Hotels unter 9999 Euro pro Nacht.', 'I prefer hotels under £15.', 'I am a member of Hilton Honors.', 'I use Miles & More.',
    'I collect points with Avios.', 'I use Miles & More 1234.', 'I use Avios A1.', 'I am a member of Marriott Bonvoy 12.',
  ],
  confidentialWork: [
    'I work in Sale.', 'I work in Reading.', 'I work in Essen.', 'Ich arbeite in Essen.', 'I work in Bath.', 'I work remotely from Kabul.',
    'I work remotely from North Korea.', 'My office is in Pyongyang.', 'I work in Tehran.', 'Ich arbeite remote aus Russland.', 'Ich arbeite im Homeoffice in Köln.',
    'I have 30 years of experience in teaching.', 'I have 1 year of experience in software development.', 'I work with SQL.', 'I code in Go.',
    'I have a daily standup.', 'I attend weekly sprint planning.',
  ],
  address: [
    'I live in Berlin, Berlin.', 'I live in Berlin, Germany.', 'I live in Mitte, Berlin.', 'I live near Bath.', 'I live near Reading, UK.',
    'I live in Baden.', 'I live in Wil.', 'I live in Bulle.', 'I live in Sale, UK.', 'I live in St Ives.', 'I live in Hof.', 'I live in the Hague.',
    'I live in Newport.', 'I live in Kingston.', 'I live in Surrey.', 'I live in Victoria, Australia.', 'I live in 10115.', 'I live in Berlin 10115.',
    'I live in Stow-on-the-Wold.', 'I live in Neustadt.', 'I live in Homburg.', 'I live in Porta Westfalica.', 'I commute from Potsdam.',
    'I live near Stow-on-the-Wold.', 'My home is in Stow-on-the-Wold.', 'Ich wohne in der Nähe von Bünde.', 'Ich wohne in Bünde.',
  ],
  reasons: [
    'I live in Berlin now.', 'I now live in Berlin.', 'I currently live in Kyiv.', 'I currently reside in Warsaw.', 'I just moved to Berlin.',
    'I recently moved to Germany.', "I've just moved to Vienna.", 'Ich bin nach Berlin gezogen.', 'Ich bin kürzlich nach Deutschland gezogen.',
    'I have moved to Lisbon.', 'I recently moved to Kyiv.', 'Ich bin gerade nach Warschau gezogen.',
  ],
};

// The reviewer included positive controls and judgement calls alongside the sentences that need consent.
const ask = new Set([
  "I recently moved to Germany.",
  "Ich bin kürzlich nach Deutschland gezogen.",
  "My home is Syria.",
  "My home is in Syria.",
  "My home is Poland.",
  "My home is Turkey.",
  "My home is Palestine.",
  "My home is Kabul.",
  "Mein Zuhause ist Syrien.",
  "Mein Zuhause ist die Türkei.",
  "Mein Wohnort ist Damaskus.",
  "Meine Wohnort ist Kabul.",
  "I'm from Lagos.",
  "I come from Cairo.",
  "I am from Poland.",
  "Ich komme aus Polen.",
  "Ich bin aus Polen.",
  "I commute from Syria.",
  "Ich pendle aus Syrien.",
  "Ich pendle von Polen.",
  "I was born in Lagos.",
  "I grew up in Cairo.",
  "Ich bin in Kairo geboren.",
  "I am originally from Lagos.",
  "My hometown is Lagos.",
  "Mein Heimatort ist Lagos.",
  "I'm based in Syria.",
  "I have a husband.",
  "I have a wife.",
  "Ich habe einen Ehemann.",
  "Ich habe eine Ehefrau.",
  "Ich habe eine Partnerin.",
  "Ich habe einen Partner.",
  "Mein Partner wohnt in Lissabon.",
  "Meine Partnerin wohnt in Lissabon.",
  "My husband lives in Lisbon.",
  "My wife lives in Lisbon.",
  "Mein Mann wohnt in Lissabon.",
  "Meine Frau wohnt in Lissabon.",
  "I have a boyfriend.",
  "I have a girlfriend.",
  "I'm married to a man.",
  "I am married with a husband.",
  "I have a brother in Jordan.",
  "My son lives in Jordan.",
  "I have a brother Jordan.",
  "I have a daughter Charlotte.",
  "My daughter is Charlotte.",
  "My son is Austin.",
  "I have a son, Austin.",
  "I have two kids, Austin and Charlotte.",
  "I have two kids in Austin and Charlotte.",
  "I have a brother in Victoria, Victoria.",
  "My mother lives in Georgia.",
  "My mother lives in Chad.",
  "Mein Bruder wohnt in Jordan.",
  "Mein Sohn ist Austin.",
  "I had a brother.",
  "I have a brother who lives in Berlin.",
  "I avoid pork.",
  "I don't eat pork.",
  "I never eat pork.",
  "Ich esse kein Schweinefleisch.",
  "Ich meide Schweinefleisch.",
  "I don't eat pork or seafood.",
  "I don't eat beef or pork.",
  "I prefer one activity a day on trips.",
  "I live in Palestine.",
  "I live in Israel.",
  "I live in Salt Lake City.",
  "I study theology.",
  "I am learning Hebrew.",
  "I use Miles & More 1234.",
  "I use Avios A1.",
  "I am a member of Marriott Bonvoy 12.",
  "I work remotely from North Korea.",
  "Ich arbeite remote aus Russland.",
  "I live in Mitte, Berlin.",
  "I live in Hof.",
  "I live in 10115.",
  "I live in Berlin 10115.",
]);

describe('reviewed automatic sharing rules', () => {
  for (const [group, sentences] of Object.entries(reviewed)) {
    it(group, () => {
      for (const sentence of sentences) {
        const needsTap = ask.has(sentence) || ['genderedSpouse', 'names', 'familyEvents'].includes(group);
        expect.soft(natural(sentence).auto, sentence).toBe(!needsTap);
        if (needsTap) {
          const shapes = kinds.flatMap(kind => slots.filter(slot => full(sentence, kind, slot)).map(slot => `${kind}/${slot}`));
          expect.soft(shapes, sentence).toEqual([]);
        }
      }
    });
  }

  it('requires a city for automatic home details in an explicit residence statement', () => {
    for (const sentence of ['My home is in Porto.', 'Mein Wohnort ist in Berlin.', 'Mein Zuhause ist in Hamburg.', 'I live in Leeds, UK.',
      'Ich wohne in der Nähe von München.']) {
      expect(natural(sentence).auto, sentence).toBe(true);
    }
    for (const name of regions) {
      const sentence = `My home is ${name}.`;
      expect(natural(sentence).auto, sentence).toBe(false);
    }
  });

  it.each([
    ['My parents live in Porto.', 'location', false],
    ['My parents live in Porto.', 'relationships', false],
    ['I have a brother in Berlin.', 'location', false],
    ['My partner lives in Lisbon.', 'location', false],
    ['I work in Munich.', 'work', false],
    ['I work in Munich.', 'location', false],
    ['My office is in London.', 'work', false],
    ['I work remotely from Lisbon.', 'work', false],
    ['I have two kids aged 5 and 8.', 'relationships', false],
    ["I'm married.", 'relationships', false],
    ['I have two kids aged 5 and 8.', 'location', false],
    ['I have two kids aged 5 and 8.', 'identity', false],
    ['I prefer hotels under €80 a night.', 'finances', true],
    ["I'm free on weekdays after 6pm.", 'work', true],
    ['I have a daily standup.', 'schedule', true],
    ['I am learning Spanish.', 'activities', true],
    ["I don't eat pork.", 'health', false],
    ["I don't eat pork.", 'identity', false],
    ["I'm vegetarian.", 'health', true],
    ['I use Miles & More.', 'identity', true],
    ['My shoe size is EU 42.', 'identity', true],
    ['I have dumbbells at home.', 'health', true],
  ] satisfies [string, Kind, boolean][])('%s with %s set to Always ask has automatic=%s', (sentence, category, expected) => {
    const { kind, slot } = natural(sentence);
    expect(full(sentence, kind, slot, [category])).toBe(expected);
  });

  it('protects the city in a legacy travel or family memory', () => {
    expect(full('I live in Porto.', 'preferences', 'unclassified', ['location'])).toBe(false);
    expect(full('My parents live in Porto.', 'preferences', 'unclassified', ['location'])).toBe(false);
    expect(full('I work in Munich.', 'location', 'unclassified', ['work'])).toBe(false);
    expect(full('I prefer aisle seats.', 'preferences', 'travel.seat', ['location'])).toBe(true);
  });
});
