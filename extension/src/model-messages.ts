import { isSlot, type Language } from '../../wallet/src/slots';
import type { SlotScore } from '../../wallet/src/picker';

declare global { const NANO_ENABLED: boolean; const MINILM_ENABLED: boolean; }

export const modelChannel = 'bleib-local-picker';
export type ModelRequest = { task: 'warm' | 'close' } | { task: 'needs'; id: number; draft: string; language: Language };
export type ModelReply = { ready: boolean } | { id: number; scores?: SlotScore[] };

export function modelScores(input: unknown) {
  if (!Array.isArray(input) || input.length > 51) return;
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
