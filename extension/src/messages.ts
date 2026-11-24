import type { Site } from './providers';

export type Binding = { tab: number; href: string; site: Site; target: string; expires: number };
export type Reply = {
  state: string;
  content?: string;
  credential?: string;
  count?: number;
  ticket?: string;
  origin?: string;
  approve_url?: string;
  sites?: Site[];
  site?: Site;
  muted?: boolean;
};
export type Category = 'preferences' | 'activities' | 'schedule' | 'location' | 'education' | 'work' |
  'identity' | 'contact' | 'relationships' | 'health' | 'finances';
export const categories: Category[] = ['preferences', 'activities', 'schedule', 'location', 'education',
  'work', 'identity', 'contact', 'relationships', 'health', 'finances'];

export const reply = (state: string): Reply => ({ state });
export const reportUrl = 'https://github.com/rouxdutoit/bleib/issues/new?title=Browser%20extension%20page%20changed';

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
