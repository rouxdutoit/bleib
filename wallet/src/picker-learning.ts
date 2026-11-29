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
    // Track rule and fallback choices separately from model scores.
    const floor = floors.find(value => score >= value) ?? 0;
    const bins = next[slot] ?? {};
    const counts = { ...(bins[floor] ?? { added: 0, removed: 0, dismissed: 0 }) };
    counts[choice]++;
    next[slot] = { ...bins, [floor]: counts };
  }
  return next;
}

// Fixed before collecting evidence from independently labelled, unseen wallets.
const scoreFloor = 0.9;
const z = 1.6448536269514722; // One-sided 95% Wilson lower confidence bound.
export type NeedEvidence = Partial<Record<Slot, Partial<Record<'en' | 'de', { correct: number; total: number }>>>>;
export const launchEvidence: NeedEvidence = {};
// Q2's lower automatic floor missed on held-out data. Use its higher rank floor for every pick.
export const automaticScoreFloor = 0.98;

export function highConfidence(learning: PickerLearning, pick: SlotScore, language: 'en' | 'de') {
  if (!Number.isFinite(pick.score) || pick.score < 0 || pick.score > 1) return false;
  const counts = learning[pick.slot]?.[automaticScoreFloor];
  if (counts && counts.removed + counts.dismissed >= counts.added && counts.removed + counts.dismissed > 0) return false;
  return pick.score >= automaticScoreFloor || provenNeed(launchEvidence, pick, language);
}

export function provenNeed(evidence: NeedEvidence, { slot, score }: SlotScore, language: 'en' | 'de') {
  const result = evidence[slot]?.[language];
  if (!result || !Number.isFinite(score) || score < scoreFloor) return false;
  const { correct, total } = result;
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(correct) || total <= 0 || correct < 0 || correct > total) return false;
  const rate = correct / total;
  const adjustment = z * z / total;
  const lower = (rate + adjustment / 2 - z * Math.sqrt((rate * (1 - rate) + adjustment / 4) / total)) / (1 + adjustment);
  return lower > 0.9;
}
