import type { Checklist, MemoryChoices } from './import-checklist';
import { possessive } from './import-reveal-copy';
import { importInterruption, type ImportInterruption } from './import-interruption';
import { autoReadReply, providers, type Site } from './providers';

// The run as the background keeps it in session storage (import-tour-state.ts): which AI bleib is on, at which stage,
// and what each AI answered so far.
type LiveStep = { site: Site; count?: number; empty?: boolean; unread?: boolean; skipped?: boolean };
export type LiveRun = { site: Site; stage: string; steps?: LiveStep[]; since?: number; heard?: boolean; expires?: number; interruption?: ImportInterruption };
export type EmptyState = 'on' | 'off' | 'unknown';
// What a row of Bring your memories says (findings 1, 6): `account` asks for the AI's own account line instead (before
// anything runs), `done` draws the tick, and `stalled` says that this AI's step didn't start.
export type RowState = { text?: string; done?: boolean; account?: boolean; stalled?: boolean };

// A step that hasn't started 10 s after it began has stalled: the sheet says so, with Try Again.
const stallAfter = 10_000;
export const stalled = (run: LiveRun | undefined, now: number) =>
  Boolean(run && !importInterruption(run, now) && run.stage === 'draft' && !run.heard && run.since !== undefined && now - run.since >= stallAfter);
export const running = (run: LiveRun | undefined, now: number) =>
  Boolean(run && (run.expires === undefined || run.expires > now) && !run.interruption && ['draft', 'occupied', 'waiting', 'sent', 'checking'].includes(run.stage));

export function occupiedDraftLine(language: 'en' | 'de', site: Site) {
  const name = providers[site].name;
  return language === 'de' ? `Sende oder lösche deine ungesendete Nachricht in ${name}, damit bleib gleich danach fragen kann.`
    : `Send or clear your unsent message in ${name} so bleib can ask right after.`;
}

export function copyAnswerLine(language: 'en' | 'de', site: Site) {
  const name = providers[site].name;
  return language === 'de' ? `Drück unter der Antwort von ${name} auf Kopieren und komm dann zu bleib zurück.`
    : `Press Copy under ${name}'s answer, then come back to bleib.`;
}

export function importStatus(language: 'en' | 'de', run: LiveRun | undefined, now: number) {
  if (!run) return {};
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const name = providers[run.site].name;
  switch (importInterruption(run, now)) {
    case 'locked': return { notice: t('Your import paused when bleib locked.', 'Dein Import wurde pausiert, als bleib gesperrt wurde.'),
      action: t('Continue Import', 'Import fortsetzen') };
    case 'timeout': return { notice: t(`The import took too long in ${name}.`, `Der Import in ${name} hat zu lange gedauert.`),
      action: t('Ask Again', 'Noch einmal fragen') };
    case 'ask-again': return { notice: t(`bleib couldn’t read a complete answer in ${name}.`, `bleib konnte in ${name} keine vollständige Antwort lesen.`),
      action: t('Ask Again', 'Noch einmal fragen') };
  }
  if (run.stage === 'occupied') return { notice: occupiedDraftLine(language, run.site) };
  if (!autoReadReply[run.site] && ['sent', 'review'].includes(run.stage)) return { notice: copyAnswerLine(language, run.site) };
  return run.stage === 'waiting' ? { notice: t(`Press Send in ${name}, then come back here.`, `Drück in ${name} auf Senden und komm dann hierher zurück.`) } : {};
}

// One row, from the checklist (what is saved), the live run (what is happening) and what bleib saw of the AI's own
// memory. "Reading…" is said only while bleib actually reads that AI's answer.
export function rowState(language: 'en' | 'de', site: Site, checklist: Checklist, run: LiveRun | undefined, now: number,
  choices: MemoryChoices = {}, empty: Partial<Record<Site, EmptyState>> = {}): RowState {
  const t = (en: string, de: string) => language === 'de' ? de : en;
  const name = providers[site].name;
  const live = running(run, now) ? run : undefined;
  const step = run && (run.expires === undefined || run.expires > now) ? run.steps?.find(item => item.site === site) : undefined;
  const count = checklist.done[site];
  const off = choices[site] === 'off' || choices[site] === 'done';
  const memory = off ? t(` · ${possessive(name)} memory is off`, ` · Das Gedächtnis von ${name} ist aus`) : '';
  if (checklist.empty?.includes(site) || step?.empty) return { done: true, text: emptyLine(language, [name], empty[site] ?? 'unknown') };
  // Once the reveal is answered the row says what the person kept, not what the AI held.
  if (count !== undefined) return { done: true, text: (count === 0 ? t('Nothing new', 'Nichts Neues') : t(`${count} kept`, `${count} behalten`)) + memory };
  if (step?.count !== undefined) return { done: true, text: t(`${step.count} found`, `${step.count} gefunden`) };
  if (!autoReadReply[site] && (step?.unread || live?.site === site && live.stage === 'sent')) {
    return { text: t('Waiting for you to copy', 'Wartet darauf, dass du kopierst') };
  }
  if (step?.unread) return { text: live ? t('Paste the answer in bleib', 'Antwort in bleib einfügen') : t('Couldn’t read the answer', 'Antwort nicht lesbar') };
  if (step?.skipped || !checklist.selected.includes(site) || !live && checklist.skipped.includes(site)) return { text: t('Not used', 'Nicht genutzt') };
  if (live?.site === site && live.stage === 'occupied') return {};
  if (live?.site === site && live.stage === 'waiting') return { text: t('Waiting for Send', 'Wartet auf Senden') };
  if (live?.site === site && live.stage !== 'draft') return { text: t('Reading…', 'Wird gelesen …') };
  if (live?.site === site) return stalled(live, now) ? { text: t('Didn’t start', 'Nicht gestartet'), stalled: true } : { text: t('Opening…', 'Wird geöffnet …') };
  if (step && live) return { text: t('Waiting', 'Wartet') };
  return { account: true };
}

// What bleib found for an AI that answered with nothing, in one line (founder): its memory off, still on, or
// only that it remembers nothing when bleib couldn't read the switch. Whose memory it is, always: "memory" alone reads
// as bleib's own.
function emptyLine(language: 'en' | 'de', names: string[], state: EmptyState) {
  const de = language === 'de';
  const many = names.length > 1;
  const list = many ? `${names.slice(0, -1).join(', ')} ${de ? 'und' : 'and'} ${names.at(-1)}` : names[0] ?? '';
  if (de) return state === 'off' ? `${list} ${many ? 'wissen' : 'weiß'} nichts über dich, und ${many ? 'ihr eigenes' : 'sein eigenes'} Gedächtnis ist aus.`
    : state === 'on' ? `${list} ${many ? 'wissen' : 'weiß'} noch nichts über dich, aber ${many ? 'ihr eigenes' : 'sein eigenes'} Gedächtnis ist noch an.`
    : `${list} ${many ? 'wissen' : 'weiß'} nichts über dich.`;
  return state === 'off' ? `${list} ${many ? 'remember' : 'remembers'} nothing about you, and ${many ? 'their' : 'its'} own memory is off.`
    : state === 'on' ? `${list} ${many ? 'remember' : 'remembers'} nothing yet, but ${many ? 'their' : 'its'} own memory is still on.`
    : `${list} ${many ? 'remember' : 'remembers'} nothing about you.`;
}
