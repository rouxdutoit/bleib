import type { Entry, Kind } from './domain.js';
import { personalPlace } from './local-memory.js';
import { sensitiveMemory } from './memory-assistance.js';
import { templateSlot } from './picker.js';
import { plainQuotes } from './plain-text.js';
import type { Slot } from './slots.js';

// Each listed slot also requires its exact sentence to match a closed template. A stored slot might be stale or guessed.
const automaticSafeSlots: ReadonlySet<Slot> = new Set([
  'activities.sport', // Closed recreational sports and training frequencies.
  'food.cuisine', // Favourite dishes, cuisines and spice levels.
  'food.dessert', // Favourite sweets and desserts.
  'food.drink', // Coffee, tea and other ordinary drink tastes.
  'format.layout', // Bullets, numbered lists or plain text in replies.
  'format.tone', // A generic tone for the reply.
  'format.language', // Language or locale for replies.
  'format.length', // How short or detailed replies should be.
  'format.units', // Metric or imperial measurements.
  'travel.seat', // Aisle or window, with no reason attached.
  'work.role', // Generic profession or field, without a named workplace.
  'work.writing_style', // Short agendas or status updates.
]);
const automaticSafeKinds: ReadonlySet<Kind> = new Set([
  'activities', // Legacy recreational facts use the same closed sport templates.
  'preferences', // Legacy tastes and format preferences use the same closed templates.
  'work', // Legacy roles and writing styles use the same closed templates.
]);

const personalReason = /(?:\b(?:because|due to|owing to|for (?:medical|health|religious|personal) reasons|on account of|as a result of|since (?:i|my|we|our)|so that i)\b|\b(?:wegen|aufgrund|infolge|weil|da ich|aus (?:gesundheitlichen|medizinischen|religiösen|persönlichen) gründen|durch mein|damit ich)\b)/iu;

export function asksEveryTime(kind: Kind, slot?: string, sentence = '') {
  return kind === 'location' || Boolean(slot?.startsWith('location.')) || personalPlace(sentence);
}

export function automaticSafe(entry: Pick<Entry, 'kind' | 'slot'>, sentence: string) {
  if (sensitiveMemory(sentence) || personalReason.test(plainQuotes(sentence).normalize('NFKC').replace(/\s+/gu, ' '))) return false;
  const slot = templateSlot(sentence);
  if (!slot || !automaticSafeSlots.has(slot)) return false;
  return !entry.slot || entry.slot === 'unclassified' ? automaticSafeKinds.has(entry.kind) : entry.slot === slot;
}
