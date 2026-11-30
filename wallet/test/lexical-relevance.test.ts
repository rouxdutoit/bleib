import { expect, it } from 'vitest';
import { lexicalAbstains, lexicalRelevance, stem, terms } from '../src/lexical-relevance.js';

// Real-site finding 13's own shapes, with invented lines: an open sentence with no slot meets the task that needs it.
const docs = [
  { id: 'maker', text: 'I want a manufacturer for a small run of 20 chairs.' },
  { id: 'home', text: 'I live in Germany.' },
  { id: 'tea', text: 'I drink green tea in the afternoon.' },
  { id: 'cat', text: 'I have a cat called Miso.' },
  { id: 'calls', text: 'I don’t take calls on Fridays.' },
  // A vault holds hundreds of lines; BM25's weights assume as much.
  ...Array.from({ length: 60 }, (_, index) => ({ id: `filler${index}`, text: `I have asked about museum number ${index}.` })),
];
const found = (draft: string) => lexicalRelevance(draft, docs).relevant.map(hit => hit.id);

it('finds slotless memories by their words, in English and German (finding 13)', () => {
  expect(found('Find a manufacturer for a small production run of 20 pieces')).toEqual(['maker']);
  expect(found('Finde einen Hersteller für eine Kleinserie')).toEqual(['maker']);
  expect(found('Suggest a weekend trip near where I live')).toEqual(['home']);
  expect(found('Plane einen Ausflug in meiner Nähe')).toEqual(['home']);
  expect(found('Help me schedule my calls')).toEqual(['calls']);
  expect(found('Welchen Tee soll ich kaufen?')).toEqual(['tea']);
});

it('stays out of plain questions, code and long pastes', () => {
  for (const draft of ['What’s the capital of Peru?', 'Write a Python function that reverses a string', 'Was ist die Hauptstadt von Peru?',
    'x'.repeat(201), 'First line\nSecond line']) expect(lexicalAbstains(draft), draft).toBe(true);
  expect(lexicalAbstains('What should I feed my cat?')).toBe(false);
  expect(found('Explain how tea is made')).toEqual([]);
});

it('stems both languages alike and never matches on a name word or a weekday', () => {
  expect(stem('running')).toBe('run');
  expect(stem('lampen')).toBe(stem('lamp'));
  expect(stem('designer')).toBe(stem('design'));
  expect(terms('I have a cat called Miso.')).not.toContain('call');
  expect(found('Plan dinner for Friday')).toEqual([]);
});
