import { readFile, readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { bleibImportBlock, importFact, importItemsLimit, importLimit, importPrompt, parseImportFile, parseProviderReply,
  type ImportLanguage } from '../src/provider-import.js';
import { secretLine } from '../src/draft-secrets.js';

const folder = new URL('./fixtures/provider-replies/', import.meta.url);
const read = async (name: string) => readFile(new URL(name, folder), 'utf8');

type Expected = { language: ImportLanguage; facts: [string, string][]; unread: string[] };
type Shape = { name: string; text: string; language: ImportLanguage; facts: string[]; unread: string[] };

describe('real answers from ChatGPT, Claude and Gemini', async () => {
  const expected = JSON.parse(await read('expected.json')) as Record<string, Expected>;
  const answers = (await readdir(folder)).filter(name => name.endsWith('.txt')).sort();
  it('has a fixture for every AI in both languages', () => {
    for (const site of ['chatgpt', 'claude', 'gemini']) for (const language of ['en', 'de']) {
      expect(answers.some(name => name.startsWith(`${site}-${language}-`))).toBe(true);
    }
    expect(Object.keys(expected).sort()).toEqual(answers);
  });
  for (const name of answers) it(name, async () => {
    const want = expected[name]!;
    const reply = parseProviderReply(await read(name), want.language);
    expect(reply.facts.map(fact => [fact.group, fact.content])).toEqual(want.facts);
    expect(reply.unread).toEqual(want.unread);
  });
});

describe('the shapes from the round-2 review and a German set', async () => {
  const shapes = JSON.parse(await read('review-shapes.json')) as Shape[];
  it('covers the 18 parser shapes, the 8 tour shapes and the German set', () => {
    expect(shapes.filter(shape => shape.name.startsWith('parse: '))).toHaveLength(18);
    expect(shapes.filter(shape => shape.name.startsWith('tour: '))).toHaveLength(8);
    expect(shapes.filter(shape => shape.name.startsWith('de: ')).length).toBeGreaterThanOrEqual(6);
  });
  for (const shape of shapes) it(shape.name, () => {
    const reply = parseProviderReply(shape.text, shape.language);
    expect(reply.facts.map(fact => fact.content)).toEqual(shape.facts);
    expect(reply.unread).toEqual(shape.unread);
  });
});

describe('parseProviderReply', () => {
  it('counts every line it reads or hands back, so the 5-line answer is never 2 rows with no word on the rest', () => {
    const text = '- I prefer aisle seats.\n- Sam\n- I read https://news.example.com every morning.\n- Works as a product designer.\n- Berlin';
    const { facts, unread } = parseProviderReply(text);
    expect(facts.length + unread.length).toBe(5);
  });

  it('skips headings, preambles and closing remarks without counting them', () => {
    const reply = parseProviderReply('Sure! Here’s what I know about you:\n\n## About you\n- You work as a nurse.\n\n---\n\nIs there anything else you’d like me to remember?');
    expect(reply).toEqual({ facts: [{ content: 'I work as a nurse.', group: 'about' }], unread: [] });
    expect(parseProviderReply('Hier ist, was ich weiß:\n- Du arbeitest als Pflegerin.\n\nSag Bescheid, wenn etwas fehlt.', 'de'))
      .toEqual({ facts: [{ content: 'Ich arbeite als Pflegerin.', group: 'memories' }], unread: [] });
  });

  it('keeps the group from the bleib JSON, a tag or a heading', () => {
    const tagged = parseProviderReply('Here you go.\n- preference: I prefer short answers.\nI have asthma.\nDone.');
    expect(tagged.facts).toEqual([{ content: 'I prefer short answers.', group: 'preferences' }, { content: 'I have asthma.', group: 'memories' }]);
    expect(tagged.unread).toEqual([]);
    const german = parseProviderReply('- Vorliebe: Ich bevorzuge kurze Antworten.\n- Über mich: Ich heiße Sam.', 'de');
    expect(german.facts.map(fact => fact.group)).toEqual(['preferences', 'about']);
  });

  it('reads every JSON block, skips header keys, shows a too-short note as unread, and reads dictionaries as labelled facts', () => {
    const fence = '\x60\x60\x60';
    const reply = parseProviderReply(`${fence}json\n{}\n${fence}\n\n${fence}json\n{"format":"other","notes":"x","about":{"name":"Sam","job":"Nurse"},"memories":[{"text":"I am vegetarian.","kind":"food.diet"}]}\n${fence}`);
    expect(reply.facts).toEqual([{ content: 'My name is Sam.', group: 'about' }, { content: 'I work as a nurse.', group: 'about' },
      { content: 'I am vegetarian.', group: 'memories' }]);
    expect(reply.unread).toEqual(['x']);
  });

  it('drops only the item that carries markup, a link or too much text, and hands it back', () => {
    const items = ['I am vegetarian.', '<script>alert(1)</script>', 'x'.repeat(501), 'See www.example.com', 'I have asthma.'];
    const reply = parseProviderReply(JSON.stringify({ memories: items }));
    expect(reply.facts.map(fact => fact.content)).toEqual(['I am vegetarian.', 'I have asthma.']);
    expect(reply.unread).toEqual(items.slice(1, 4));
    expect(parseProviderReply('- I am vegetarian.\n- Likes ‮evil‬ text').unread).toEqual(['Likes ‮evil‬ text']);
  });

  it('keeps the size and item limits', () => {
    expect(() => parseProviderReply('x'.repeat(importLimit + 1))).toThrow('Import is too large');
    const many = Array.from({ length: importItemsLimit + 3 }, (_, index) => `I like number ${index}.`);
    const reply = parseProviderReply(JSON.stringify(many));
    expect(reply.facts).toHaveLength(importItemsLimit);
    expect(reply.unread).toEqual(many.slice(importItemsLimit));
  });

  it('removes exact repeats and returns nothing for an empty or ruled answer', () => {
    expect(parseProviderReply('- I am vegetarian.\n- I am vegetarian\n["I am vegetarian."]').facts).toHaveLength(1);
    expect(parseProviderReply('Here you go.\n--\n')).toEqual({ facts: [], unread: [] });
    expect(parseProviderReply('   ')).toEqual({ facts: [], unread: [] });
  });

  it('writes English third person, "You" and adjective-led items in the first person', () => {
    const lines = ['- The user prefers metric units', '- Usually travels by train', '- Studies Japanese', '- Watches films in French',
      '- Based in Lisbon', '- Vegetarian', '- They like their coffee black', '- Your favourite colour is green', '- Favourite colour is green',
      '- Allergies include peanuts'];
    expect(parseProviderReply(lines.join('\n')).facts.map(fact => fact.content)).toEqual(['I prefer metric units.', 'I usually travel by train.',
      'I study Japanese.', 'I watch films in French.', 'I am based in Lisbon.', 'I am vegetarian.', 'I like my coffee black.',
      'My favourite colour is green.', 'Allergies include peanuts.']);
  });
});

describe('parseImportFile', () => {
  const envelope = { format: 'bleib-import', version: 1, source: 'claude', language: 'de', about: [],
    preferences: [{ text: 'Ich bevorzuge kurze Antworten.', kind: 'preferences' }], memories: ['Ich habe Asthma.', 'Lies www.example.com'] };

  it('needs the exact header and hands back the items it cannot keep', () => {
    expect(parseImportFile(JSON.stringify(envelope), 'claude')).toEqual({ site: 'claude', language: 'de',
      facts: [{ content: 'Ich bevorzuge kurze Antworten.', group: 'preferences' }, { content: 'Ich habe Asthma.', group: 'memories' }],
      unread: ['Lies www.example.com'] });
    expect(() => parseImportFile(JSON.stringify(envelope), 'chatgpt')).toThrow();
    expect(parseImportFile(JSON.stringify({ ...envelope, version: 2 })).facts).toHaveLength(2);
    expect(() => parseImportFile(JSON.stringify({ ...envelope, hidden: true }))).toThrow();
    expect(() => parseImportFile(JSON.stringify({ memories: envelope.memories }))).toThrow();
    expect(() => parseImportFile(JSON.stringify({ ...envelope, memories: Array(importItemsLimit + 1).fill('Ich habe Asthma.') }))).toThrow();
  });
});

describe('normalized import facts retain their meaning', () => {
  const cases: { language: ImportLanguage; about: string[]; preferences: string[]; memories: string[] }[] = [
    { language: 'en', about: ['I lived in Berlin until June 2025.', 'I live in Lisbon as of July 2025.'],
      preferences: ['I do not take calls on Fridays.', 'I may prefer window seats on overnight flights.',
        'I usually prefer short answers, except when I ask for a detailed explanation.'],
      memories: ['I am mostly vegetarian; I eat fish once a week.',
        'I have a weekly grocery budget of €80 until 31 December 2026.', 'I am training for a half marathon on 14 May 2027.'] },
    { language: 'de', about: ['Ich habe bis Juni 2025 in Berlin gewohnt.', 'Ich wohne seit Juli 2025 in Lissabon.'],
      preferences: ['Ich nehme freitags keine Anrufe an.', 'Ich bevorzuge auf Nachtflügen vielleicht einen Fensterplatz.',
        'Ich bevorzuge meist kurze Antworten, außer wenn ich um eine ausführliche Erklärung bitte.'],
      memories: ['Ich esse überwiegend vegetarisch; einmal pro Woche esse ich Fisch.',
        'Mein wöchentliches Einkaufsbudget beträgt bis zum 31. Dezember 2026 80 €.', 'Ich trainiere für einen Halbmarathon am 14. Mai 2027.'] },
  ];

  for (const { language, ...groups } of cases) for (const source of ['chatgpt', 'claude', 'gemini'] as const) {
    it(`preserves qualifiers and time scope in the ${source} ${language} version-1 contract`, () => {
      const envelope = { format: 'bleib-import', version: 1, source, language, ...groups };
      const facts = Object.entries(groups).flatMap(([group, entries]) => entries.map(content => ({ content, group })));
      const json = JSON.stringify(envelope);
      expect(parseImportFile(json, source)).toEqual({ site: source, language, facts, unread: [] });
      expect(parseProviderReply(`\x60\x60\x60json\n${json}\n\x60\x60\x60`, language)).toEqual({ facts, unread: [] });
    });
  }

  it.each([
    { language: 'en' as const, facts: ['I prefer aisle seats on daytime flights (stated in March 2025).',
      'I prefer window seats on daytime flights (stated in April 2025).', 'I eat fish once a week.',
      'I eat fish twice a week during Lent.'] },
    { language: 'de' as const, facts: ['Ich bevorzuge auf Tagesflügen einen Gangplatz (Angabe vom März 2025).',
      'Ich bevorzuge auf Tagesflügen einen Fensterplatz (Angabe vom April 2025).', 'Ich esse einmal pro Woche Fisch.',
      'Ich esse während der Fastenzeit zweimal pro Woche Fisch.'] },
  ])('keeps conflicting and differently qualified $language facts while removing exact repeats', ({ language, facts }) => {
    const reply = parseProviderReply(JSON.stringify({ memories: [...facts, facts[2]] }), language);
    expect(reply).toEqual({ facts: facts.map(content => ({ content, group: 'memories' })), unread: [] });
  });

  it.each([
    { language: 'en' as const, fact: 'Mostly vegetarian; fish once a week.' },
    { language: 'de' as const, fact: 'Überwiegend vegetarisch; einmal pro Woche Fisch.' },
  ])('retains both parts when the $language provider returns a concise diet phrase', ({ language, fact }) => {
    expect(parseProviderReply(JSON.stringify({ memories: [fact] }), language))
      .toEqual({ facts: [{ content: fact, group: 'memories' }], unread: [] });
  });
});

it('keeps one fact to the same rules as the parser', () => {
  expect(importFact('  I like   tea. ')).toBe('I like tea.');
  for (const bad of ['x', 'x'.repeat(501), 'Visit https://example.com', '<b>tea</b>']) expect(importFact(bad)).toBeUndefined();
});

it('asks each AI to curate grounded portable memories in the person’s language', () => {
  for (const site of ['chatgpt', 'claude', 'gemini'] as const) for (const language of ['en', 'de'] as const) {
    const prompt = importPrompt(site, language);
    const example = JSON.parse(prompt.slice(prompt.indexOf('{')));
    expect(example).toMatchObject({
      format: 'bleib-import', version: 2, source: site, language, about: [], preferences: [],
      memories: [{ hints: ['food', 'Essen'], source: 'told', since: '2024' }],
    });
    expect(example.memories[0]).not.toHaveProperty('sensitive');
    const de = language === 'de';
    expect(prompt).toMatch(de ? /Erfinde nichts/u : /Invent nothing/u);
    expect(prompt).toMatch(de ? /Deutsch und Englisch/u : /English and German/u);
    expect(prompt).toMatch(de ? /einmalige Fragen.*Zugangsdaten/u : /one-off questions.*credentials/u);
    expect(prompt).toContain('"inferred"');
  }
});

describe('nothing under any key is dropped silently', () => {
  it('reads facts under notes, comments and summary, and skips only bookkeeping keys', () => {
    const reply = JSON.stringify({
      format: 'bleib-v1', version: 2, created_at: '2026-11-28',
      memories: ['Lives in Berlin.'],
      notes: ['Prefers an aisle seat.', 'Is vegetarian.'],
      comments: 'Likes short answers.',
      summary: ['Works as a product designer.'],
      extra: { hobby: 'Climbing' },
    });
    const { facts, unread } = parseProviderReply(reply);
    const text = facts.map(fact => fact.content).join(' | ');
    for (const expected of ['Berlin', 'aisle seat', 'vegetarian', 'short answers', 'product designer', 'Climbing']) {
      expect(text).toContain(expected);
    }
    expect(text).not.toContain('bleib-v1');
    expect(facts.length + unread.length).toBeGreaterThanOrEqual(6);
  });
});

describe('text around a JSON block is read too', () => {
  it('keeps a bullet after the closing fence and counts a broken line as unread', () => {
    const fence = '\x60\x60\x60';
    const reply = [
      "Here's everything I remember about you:",
      `${fence}json`,
      JSON.stringify({ profile: ['You live in Berlin.', 'You work as a product designer.'],
        preferences: ['You prefer short answers.', 'You like British spelling.', 'You are vegetarian.'],
        notes: ['These are all the memories I have stored.'] }),
      fence,
      '- Likes: {broken "line',
      '- Travels to Lisbon every spring.',
    ].join('\n');
    const { facts, unread } = parseProviderReply(reply);
    const text = facts.map(fact => fact.content).join(' | ');
    for (const expected of ['Berlin', 'product designer', 'short answers', 'British spelling', 'vegetarian', 'Lisbon']) {
      expect(text).toContain(expected);
    }
    expect(unread.join(' | ')).toContain('broken');
    expect(unread.join(' | ')).toContain('These are all the memories');
  });
});

describe('what the clipboard and the review may take (promise audit 3 N24)', () => {
  it('reads the clipboard only when it holds the bleib-import block', () => {
    expect(bleibImportBlock(JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en', about: [], preferences: [], memories: [] }))).toBe(true);
    expect(bleibImportBlock('```json\n{ "format": "bleib-import", "memories": ["I am vegetarian."] }\n```')).toBe(true);
    for (const text of ['Password: 5b-X9r_N!qke', 'API key: sk-proj-abcdefghijklmnopqrstuvwxyz0123', '- I am vegetarian.\n- I prefer short answers.']) {
      expect(bleibImportBlock(text), text).toBe(false);
    }
  });

  it('flags secret lines and leaves memories alone', () => {
    for (const line of ['Password: hunter2', 'Passwort: 5b-X9r_N!qke', 'PIN: 4821', 'API key: sk-proj-abcdefghijklmnopqrstuvwxyz0123',
      'Card: 4111 1111 1111 1111', 'WiFi password: correct horse', 'Recovery code: 8F2K-9QZ1', 'Username: roux42',
      'My GitHub token is ghp_abcdefghijklmnopqrstuvwxyz0123456789',
      // Loop 4 security P1-2: bleib's own recovery key, and a wallet's seed phrase, never come in ticked.
      'AGE-SECRET-KEY-1QPZRY9X8GF2TVDW0S3JN54KHCE6MUA7LQPZRY9X8GF2TVDW0S3JN54KHCE',
      'My seed is abandon ability able about above absent absorb abstract absurd abuse access accident',
      'Database: postgres://admin:Xw4Jk8cGpR3hYmLq@db.acme.internal/prod']) expect(secretLine(line), line).toBe(true);
    for (const line of ['I am vegetarian.', 'I prefer short answers.', 'I use a password manager.', 'Hunter2 is not my password.',
      'I read the news every morning.', 'I keep my recovery kit in a drawer.', 'I use age to encrypt my backups.']) expect(secretLine(line), line).toBe(false);
  });
});

describe('parser edges from loop 3 (P2-3)', () => {
  it('splits prose into its facts, each in the first person', () => {
    expect(parseProviderReply('You’ve told me you prefer aisle seats, that you’re vegetarian, and that you live in Berlin where you work as a product designer.').facts
      .map(fact => fact.content)).toEqual(['I prefer aisle seats.', 'I’m vegetarian.', 'I live in Berlin where I work as a product designer.']);
    expect(parseProviderReply('Du hast mir erzählt, dass du gern Tee trinkst und dass du in Berlin wohnst.', 'de').facts
      .map(fact => fact.content)).toEqual(['Ich trinke gern Tee.', 'Ich wohne in Berlin.']);
  });

  it('reads ChatGPT’s dated “User …” memories', () => {
    const reply = parseProviderReply('1. [2025-03-02]. User prefers aisle seats.\n2. [2025-04-11]. User is vegetarian.\n3. [2025-05-20]. User lives in Berlin.');
    expect(reply.facts.map(fact => fact.content)).toEqual(['I prefer aisle seats.', 'I am vegetarian.', 'I live in Berlin.']);
    expect(reply.unread).toEqual([]);
  });
});

describe('an answer’s own framing (journey loop 4 P2-6)', () => {
  it('drops a preamble or sign-off wherever the AI put it, and keeps the facts', () => {
    const listed = parseProviderReply('- Hier ist die Liste, die du wolltest:\n- Ich esse vegetarisch.\n- Sag Bescheid, wenn etwas fehlt.', 'de');
    expect(listed.facts.map(fact => fact.content)).toEqual(['Ich esse vegetarisch.']);
    expect(listed.unread).toEqual([]);
    const json = parseProviderReply(JSON.stringify({ format: 'bleib-import', version: 1, source: 'chatgpt', language: 'en', about: [],
      preferences: ['Here is everything I know about you:', 'I prefer short answers.'], memories: ['I am vegetarian.', 'Let me know if anything is missing.'] }));
    expect(json.facts.map(fact => fact.content)).toEqual(['I prefer short answers.', 'I am vegetarian.']);
  });
});


describe('bleib import v2', () => {
  const v2 = (memories: unknown[]) => ({ format: 'bleib-import', version: 2, source: 'claude', language: 'en',
    about: [], preferences: [], memories });

  it('sanitizes each optional field and leaves v1 and plain strings intact', () => {
    const envelope = v2([{ text: 'I am vegetarian.', hints: [' Dinner ', 'DINNER', 'Meal Plan', 'der', '<b>food</b>', 'https://x.de', 'x\u200dY', 'tea\n'],
      source: 'inferred', since: '2024-02-29', sensitive: 'health' }, 'I have asthma.',
    { text: 'I prefer metric units.', source: 'guess', since: '2023-02-29', sensitive: 'none' }]);
    const file = parseImportFile(JSON.stringify(envelope));
    expect(file.facts.map(item => item.metadata)).toEqual([
      { hints: ['dinner', 'meal'], source: 'inferred', since: '2024-02-29', sensitive: 'health' }, undefined, undefined,
    ]);
    expect(parseProviderReply(JSON.stringify(envelope), 'en', { jsonOnly: true }).facts).toEqual(file.facts);
    expect(parseImportFile(JSON.stringify({ ...envelope, version: 1 })).facts.every(fact => !fact.metadata)).toBe(true);
    for (const since of ['2024', '2024-02', '2024-01-02']) {
      expect(parseImportFile(JSON.stringify(v2([{ text: 'I have asthma.', since }]))).facts[0]?.metadata?.since).toBe(since);
    }
    for (const since of ['9999', '0000', '2024-13', '2024-01-00', '2024-1', '2024-02-30', 2024]) {
      expect(parseImportFile(JSON.stringify(v2([{ text: 'I have asthma.', since }]))).facts[0]?.metadata).toBeUndefined();
    }
  });

  it('keeps the more cautious metadata when two items repeat the same text', () => {
    const text = 'I prefer short answers.';
    const memories = [{ text, source: 'told' }, { text, source: 'inferred', sensitive: 'health' }];
    expect(parseImportFile(JSON.stringify(v2(memories))).facts).toEqual([
      { content: text, group: 'memories', metadata: { source: 'inferred', sensitive: 'health' } },
    ]);
  });

  it('caps the batch and ignores an oversized list without losing the fact', () => {
    const memories = Array.from({ length: 201 }, (_, index) => ({ text: `I have book ${index}.`, hints: ['books'] }));
    expect(() => parseImportFile(JSON.stringify(v2(memories)))).toThrow('Too many import items');
    expect(() => parseProviderReply(JSON.stringify(v2(memories)))).toThrow('Too many import items');
    expect(parseImportFile(JSON.stringify(v2([{ text: 'I am vegetarian.', hints: Array(40).fill('dinner') }]))).facts)
      .toEqual([{ group: 'memories', content: 'I am vegetarian.' }]);
  });

  it('uses the last v2 candidate and recovers broken JSON without reading metadata as facts', () => {
    const fence = '\x60\x60\x60';
    const good = JSON.stringify(v2([{ text: 'I have asthma.', hints: ['I collect cars'], sensitive: 'health' }]));
    const other = JSON.stringify(v2(['I am vegetarian.']));
    const block = (text: string) => `${fence}json
${text}
${fence}`;
    expect(parseProviderReply(block(other) + '\n' + block(good)).facts.map(fact => fact.content)).toEqual(['I have asthma.']);
    const broken = good.replace('}]}', ',}]}');
    expect(parseProviderReply(block(broken)).facts).toEqual([{ group: 'memories', content: 'I have asthma.' }]);
    const nested = broken.replace('"I collect cars"', '{"text":"I collect cars."}');
    expect(parseProviderReply(block(nested)).facts).toEqual([{ group: 'memories', content: 'I have asthma.' }]);
    expect(parseProviderReply('- memory: I am vegetarian.').facts[0]?.metadata).toBeUndefined();
  });
});
