import { sensitiveKind, type Entry, type Kind } from './domain.js';
import { personalPlace } from './local-memory.js';
import { sensitiveMemory } from './memory-assistance.js';
import { sensitiveTopic } from './memory-topics.js';
import { everydayTemplateSlot, pickerAbstains, templateSlot } from './picker.js';
import { plainQuotes } from './plain-text.js';
import type { Slot } from './slots.js';

// These original slots already used closed matches in templateSlot and its delegates. Newly approved
// slots must use the dedicated templates because the picker also has broader rules for manual Add.
const originalAutomaticSlots: ReadonlySet<Slot> = new Set([
  'activities.sport', 'food.cuisine', 'food.dessert', 'food.drink', 'format.layout', 'format.tone',
  'format.language', 'format.length', 'format.units', 'travel.seat', 'work.role', 'work.writing_style',
]);
const automaticSafeSlots: ReadonlySet<Slot> = new Set([
  ...originalAutomaticSlots,
  'activities.home_equipment',
  'food.diet',
  'food.equipment',
  'food.cook_time',
  'food.servings',
  'location.home',
  'location.office',
  'people.child',
  'people.sibling',
  'people.parent',
  'people.grandparent',
  'people.in_law',
  'people.partner',
  'travel.transport',
  'travel.room',
  'travel.sights',
  'travel.pace',
  'travel.luggage',
  'travel.hotel_budget',
  'travel.loyalty',
  'work.review',
  'work.stack',
  'work.testing',
  'work.experience',
  'work.rituals',
  'shopping.laptop',
  'shopping.shoe_size',
  'shopping.fabric',
  'shopping.headphones',
  'shopping.host_gift',
  'schedule.availability',
  'education.course',
]);
const automaticSafeKinds: ReadonlySet<Kind> = new Set([
  'activities', // Legacy recreational facts use the same closed sport templates.
  'preferences', // Legacy tastes and format preferences use the same closed templates.
  'work', // Legacy roles and writing styles use the same closed templates.
  'location',
  'education',
  'schedule',
]);

const personalReason = /(?:\b(?:because|due to|owing to|for (?:medical|health|religious|personal) reasons|on account of|as a result of|since (?:i|my|we|our)|so that i)\b|\b(?:wegen|aufgrund|infolge|weil|da ich|aus (?:gesundheitlichen|medizinischen|religiösen|persönlichen) gründen|durch mein|damit ich)\b)/iu;

export function asksEveryTime(kind: Kind, slot?: string, sentence = '') {
  if (kind !== 'location' && !slot?.startsWith('location.') && !personalPlace(sentence)) return false;
  const place = everydayTemplateSlot(sentence);
  return !place?.startsWith('location.') || Boolean(sensitiveTopic(sentence)) || personalReason.test(plainQuotes(sentence));
}

export function automaticSafe(entry: Pick<Entry, 'kind' | 'slot'>, sentence: string) {
  if (!automaticSafeKinds.has(entry.kind) || sensitiveKind(entry.kind) || sentence.length > 240 || pickerAbstains(sentence) ||
      personalReason.test(plainQuotes(sentence).replace(/\s+/gu, ' '))) return false;
  const closed = everydayTemplateSlot(sentence);
  const slot = closed ?? templateSlot(sentence);
  if (!slot || !automaticSafeSlots.has(slot)) return false;
  if (closed ? sensitiveTopic(sentence, slot.startsWith('people.')) :
    !originalAutomaticSlots.has(slot) || sensitiveMemory(sentence)) return false;
  if (entry.slot === 'residence') return slot === 'location.home';
  return !entry.slot || entry.slot === 'unclassified' || entry.slot === slot;
}
