import type { Slot } from './slots.js';
import type { SlotScore } from './picker.js';

const floors = [0.98, 0.9, 0.8, 0.64, 0.44];
type Choice = 'added' | 'removed' | 'dismissed';
export type Observation = { slot: Slot | 'unclassified'; score: number };
type Tally = Record<Choice, number>;
export type PickerLearning = Partial<Record<Observation['slot'], Record<number, Tally>>>;

export function learnChoices(current: PickerLearning, choices: (Observation & { choice: Choice })[]): PickerLearning {
  const next = { ...current };
  for (const { slot, score, choice } of choices) {
    // Keep rule and fallback choices in their own bin so they cannot qualify model scores.
    const floor = floors.find(value => score >= value) ?? 0;
    const bins = next[slot] ?? {};
    const counts = { ...(bins[floor] ?? { added: 0, removed: 0, dismissed: 0 }) };
    counts[choice]++;
    next[slot] = { ...bins, [floor]: counts };
  }
  return next;
}

export function provenNeed(learning: PickerLearning, { slot, score }: SlotScore) {
  const bins = learning[slot];
  if (!bins) return false;
  let accepted = 0;
  let declined = 0;
  let threshold: number | undefined;
  for (const floor of floors) {
    const counts = bins[floor];
    if (!counts) continue;
    accepted += counts.added;
    declined += counts.removed + counts.dismissed;
    // A Beta(1, 2) prior starts at one third and needs 17 perfect choices to reach 90%.
    if ((accepted + 1) / (accepted + declined + 3) >= 0.9) threshold = floor;
  }
  return threshold !== undefined && score >= threshold;
}
