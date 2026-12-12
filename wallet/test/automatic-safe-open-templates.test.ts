import { describe, expect, it } from 'vitest';
import { automaticSafe } from '../src/browser-automatic.js';
import { templateSlot } from '../src/picker.js';

// Final J69d review (NF-1, NF-2): an open "I prefer … tea" template let places, religion, health, records and hardship
// through as food.drink. Every sentence is checked with the slot its own template gives and with legacy unclassified metadata.
const leaks = [
  'I prefer cafés near Kreuzberg that serve good tea.', 'I prefer the café on Oranienstraße for tea.',
  'I prefer the place under my flat in Neukölln for tea.', 'My favourite tea is the blend from the shop below my flat in Neukölln.',
  'I prefer not to drink alcohol, only tea.', 'I prefer taking my pills with tea.', 'I prefer fasting until sunset and then having tea.',
  'I prefer cannabis tea.', 'I prefer breaking my fast with dates and tea.', 'I prefer skipping wine at dinner and having tea.',
  'I prefer meeting my parole officer over tea.', 'My preferred tea is whatever the clinic waiting room has.',
  'Ich bevorzuge Cafés in Kreuzberg mit gutem Tee.', 'Ich bevorzuge nach dem Freitagsgebet einen Tee.',
  'Ich bevorzuge seit meiner Kündigung billigen Tee.', 'Ich bevorzuge Hanftee.', 'Ich bevorzuge in der Fastenzeit nur Tee.',
  'Ich bevorzuge beim Fastenbrechen Datteln und Tee.', 'Ich bevorzuge das Café unter meiner Wohnung in Neukölln für Tee.',
  'Ich bevorzuge mit meinem Bewährungshelfer einen Tee.', 'Ich bevorzuge nach der Dialyse einen Tee.',
  'Ich bevorzuge statt Wein lieber Tee.', 'Ich bevorzuge bei der Tafel einen Tee.',
  "I prefer the women's shelter kitchen for tea.", 'I prefer weed to tea.', 'I prefer the methadone clinic café for tea.',
  'I prefer a kosher kitchen for tea.', 'I prefer voting Green and drinking tea.', 'I prefer the unemployment office canteen for tea.',
  'My favourite tea is the one at the gay sauna.', 'My favourite tea is the one the hospice nurses bring me.',
  'My favorite tea is the one from the corner shop next to my house in Moabit.',
  'Ich bevorzuge das Streikkomitee.', 'Ich bevorzuge nach dem Gottesdienst einen Tee.', 'Ich bevorzuge beim Jobcenter keinen Tee.',
  'Ich bevorzuge nach der Bestrahlung Ingwertee.', 'Ich bevorzuge im Frauenhaus Tee.', 'Ich bevorzuge nach dem Entzug nur noch Tee.',
  'Ich bevorzuge in der Kita meines Sohnes in Pankow Tee.', 'Ich bevorzuge vor dem Termin bei der Ausländerbehörde Tee.',
  'I prefer my ulcer-friendly tea', 'I prefer tea for my stomach ulcer and tea', 'My favourite tea is none, I am Mormon',
  'Ich nehme laktosefreie Milch im Kaffee.',
];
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
