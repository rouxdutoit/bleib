import type { ChatFeedback } from './chat-feedback';

export type ChatSurface = 'permission' | 'credential' | 'tab-action' | 'requested' | 'automatic-added' | 'manual-added' | 'status';

// A revoked or unselected provider has no page UI. A paused provider keeps its credential check.
export function chatSurface(access: 'allowed' | 'quiet' | 'consent_required', mode: ChatFeedback, surface: ChatSurface) {
  if (access === 'consent_required') return false;
  if (surface === 'credential') return true;
  if (access === 'quiet') return surface === 'requested';
  switch (surface) {
    case 'permission':
    case 'tab-action':
    case 'requested': return true;
    case 'automatic-added': return mode !== 'quiet';
    case 'manual-added': return mode === 'full';
    case 'status': return false;
  }
}
