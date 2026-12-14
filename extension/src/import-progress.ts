import type { Site } from './providers';
import type { ImportInterruption } from './import-interruption';
import { formatDate } from './memory-library-copy';

// The AI whose message box held the person's own unsent message when bleib last asked it (session only).
export const occupiedKey = 'importOccupiedV1';

export type LiveRun = { site: Site; stage: string; expires?: number; interruption?: ImportInterruption };
export type Arrival = { at: number; saved: number; review: number; empty: boolean; known: number; last?: { at: number; count: number } };

export function lastAddition(items: { id: string }[], dates: Map<string, number | undefined>) {
  const saved = items.map(item => dates.get(item.id) ?? 0);
  const at = saved.reduce((latest, time) => Math.max(latest, time), 0);
  if (!at) return;
  const day = new Date(at).toDateString();
  return { at, count: saved.filter(time => new Date(time).toDateString() === day).length };
}

export function summary(language: 'en' | 'de', result: Arrival | undefined, waiting: number,
  old: { last?: Arrival['last']; count?: number; added: boolean; empty?: boolean }, today = new Date()) {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const last = old.last ?? result?.last;
  const saved = last?.count ?? old.count ?? 0;
  const added = saved > 0 || old.added;
  const empty = result?.empty ?? old.empty;
  const parts: string[] = [];
  if (saved) {
    parts.push(t(`Added ${saved}`, `${saved} hinzugefügt`));
    const at = last?.at;
    if (at) parts.push(new Date(at).toDateString() === today.toDateString() ? t('Today', 'Heute') : formatDate(at, language));
  } else if (added) parts.push(t('Previously added', 'Schon hinzugefügt'));
  if (empty) parts.push(t('Remembers nothing about you', 'Weiß nichts über dich'));
  else if (!waiting && result?.known && !result.saved && !result.review) parts.push(t('Already in your bleib', 'Schon in deinem bleib'));
  if (waiting) parts.push(t(`${waiting} to review`, `${waiting} zum Überprüfen`));
  return { text: parts.join(' · '), added, asked: Boolean(added || empty || result || waiting) };
}
