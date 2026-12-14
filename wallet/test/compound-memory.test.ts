import { expect, it } from 'vitest';
import { automaticSafe } from '../src/browser-automatic.js';
import { everydayTemplateSlot, templateSlot } from '../src/picker.js';

// Real-site run, 14 Dec 2026: "I’m vegetarian and I don’t eat mushrooms" was left unfiled, so it matched no dinner
// question at all. Two facts in one line are filed where each would be filed alone, and only then.
it('files a line of two facts where both clauses belong', () => {
  for (const line of ['I’m vegetarian and I don’t eat mushrooms.', "I'm vegetarian and don't eat mushrooms.",
    'I’m vegetarian. I don’t eat mushrooms.', 'Ich bin Vegetarier und ich esse keine Pilze.']) {
    expect(everydayTemplateSlot(line), line).toBe('food.diet');
    expect(templateSlot(line), line).toBe('food.diet');
    expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, line), line).toBe(true);
  }
});

it('leaves mixed, sensitive or explained lines unfiled', () => {
  for (const line of ['I’m vegetarian and I have diabetes.', 'I’m vegetarian and I live in Berlin.',
    'I prefer aisle seats and I drink green tea.', 'I am vegetarian because of my religion and I don’t eat mushrooms.',
    'I like tea and coffee.']) {
    expect(everydayTemplateSlot(line), line).toBeUndefined();
    expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, line), line).toBe(false);
  }
});

it('reads long runs of spaces in linear time', () => {
  const started = performance.now();
  for (const gap of [' ', ' ']) {
    templateSlot('a' + gap.repeat(4000) + 'x');
    templateSlot('I’m vegetarian' + gap.repeat(4000) + 'and I don’t eat mushrooms.');
  }
  expect(performance.now() - started).toBeLessThan(250);
  expect(templateSlot('I’m vegetarian   and  I don’t eat mushrooms.')).toBe('food.diet');
});
