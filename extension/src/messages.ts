import type { Site } from './providers';

export type Binding = import('./chat-scope').ChatScope & { tab: number; site: Site; target: string; expires: number; container?: string; question?: string; ticket?: string; approval?: string; previewSession?: string; previewEpoch?: number };
export type SuggestedPill = { index: number } & ({ kind: string; detail?: string; slot?: string; canAlwaysAdd?: boolean; category?: string; privateDetail?: never } |
  { privateDetail: true; canAlwaysAdd?: never; kind?: never; detail?: never; slot?: never; category?: never });
export type Reply = {
  state: string;
  value?: unknown;
  id?: string;
  summary?: string;
  week?: { agents: number; facts: number; privacy: string };
  content?: string;
  // The released memories, one stored sentence each, in the order of the draft line.
  facts?: string[];
  writeTicket?: string;
  writeUntil?: number;
  previewUntil?: number;
  kind?: string;
  kinds?: readonly string[];
  pills?: SuggestedPill[];
  automatic?: boolean;
  automaticIndices?: number[];
  // After the third Add of a category in this account: bleib may offer, once, to add that category by itself here.
  alwaysOffer?: { ticket: string; category: string };
  first?: boolean;
  undo?: string;
  receipt_id?: string;
  count?: number;
  ticket?: string;
  grant_request_id?: string;
  sites?: Site[];
  site?: Site;
  muted?: boolean;
  suggestProtection?: true;
  // The everyday memory a new one would update, word for word: "I live in Berlin."
  replaces?: string;
  // Save to bleib? for an everyday like, which is saved as everyday, never Private.
  everyday?: true;
};
export const reply = (state: string): Reply => ({ state });

export function send(message: Record<string, unknown>): Promise<Reply> {
  return new Promise(resolve => chrome.runtime.sendMessage(message, (value: Reply | undefined) => {
    const error = chrome.runtime.lastError;
    resolve(error || !value ? reply('unavailable') : value);
  }));
}

export function fromExtension(sender: chrome.runtime.MessageSender) {
  return sender.id === chrome.runtime.id;
}

export function useClick(event: Event) {
  return event.isTrusted && navigator.userActivation.isActive;
}
