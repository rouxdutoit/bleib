import { describe, expect, it } from 'vitest';
import { automaticSafe } from '../src/browser-automatic.js';
import { templateSlot } from '../src/picker.js';
import { leaks } from './fixtures/automatic-safe-open-templates.js';

// Final J69d review (NF-1, NF-2): an open "I prefer … tea" template let places, religion, health, records and hardship
// through as food.drink. Every sentence is checked with the slot its own template gives and with legacy unclassified metadata.
const everyday = ['I prefer tea.', 'I prefer green tea.', 'I like my coffee strong.', 'I prefer short answers.', 'I prefer aisle seats.'];

describe('automatic Add only accepts closed everyday templates', () => {
  it.each(leaks)('never adds %s by itself', sentence => {
    const slot = templateSlot(sentence);
    expect(automaticSafe({ kind: 'preferences', slot: slot ?? 'unclassified' }, sentence)).toBe(false);
    expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, sentence)).toBe(false);
    expect(automaticSafe({ kind: 'preferences', slot: 'food.drink' }, sentence)).toBe(false);
  });
  it.each(everyday)('still adds %s by itself', sentence => {
    expect(automaticSafe({ kind: 'preferences', slot: 'unclassified' }, sentence)).toBe(true);
  });
});
