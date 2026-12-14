import { isSlot } from '../../wallet/src/slots';
import type { RankFloors, SlotScore } from '../../wallet/src/picker';

declare global {
  const GRANITE_ENABLED: boolean;
  const GRANITE_FLOORS: RankFloors;
}

export const modelPreference = 'bleib-smarter-suggestions-v2';
export async function smarterSuggestions() {
  return (await chrome.storage.local.get(modelPreference))[modelPreference] !== false;
}

export const modelChannel = 'bleib-local-picker';
export type ModelMode = 'request' | 'save';
export type ModelRequest = { task: 'warm' } | { task: 'score'; id: number; text: string; mode: ModelMode };
export type ModelReply = { ready: boolean } | { id: number; scores?: SlotScore[] };

export function modelScores(input: unknown) {
  if (!Array.isArray(input) || input.length !== 51) return;
  const scores: SlotScore[] = [];
  const seen = new Set<string>();
  for (const point of input) {
    if (!point || typeof point.slot !== 'string' || !isSlot(point.slot) || seen.has(point.slot) ||
        typeof point.score !== 'number' || !Number.isFinite(point.score) || point.score < 0 || point.score > 1) return;
    seen.add(point.slot);
    scores.push({ slot: point.slot, score: point.score });
  }
  return scores.sort((a, b) => b.score - a.score || a.slot.localeCompare(b.slot));
}
