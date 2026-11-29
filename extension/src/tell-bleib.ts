import { memoryStatements } from './detect';
import { deutsch, english } from './owner-copy';

// Telling bleib is saving (journey loop 4 P1-6), the same in Tell bleib and in the popup's search: each sentence is saved
// at once with Undo, as a memory (Private when its kind is) or, when it is an instruction, as a working rule (P2-15).
export type Told = { state: 'saved'; id: string; kind?: string; private?: true; rule?: true; replaced?: { id: string; text: string } };
export type TellOutcome = Told | { state: 'duplicate' } | { state: 'secret' };
export type ToldGroup = 'everyday' | 'private' | 'rule';

export const toldGroups: readonly ToldGroup[] = ['everyday', 'private', 'rule'];
export const toldGroup = (told: Told): ToldGroup => told.rule ? 'rule' : told.private ? 'private' : 'everyday';

export function toldTitle(group: ToldGroup, language: 'en' | 'de') {
  const copy = language === 'de' ? deutsch : english;
  return group === 'rule' ? copy.savedRule : group === 'private' ? copy.savedPrivate : copy.savedYours;
}

// Up to ten short sentences, one per line or sentence; undefined when the text can't be told as it is.
export function tellNotes(text: string, language: 'en' | 'de') {
  const notes = memoryStatements(text, language);
  return !notes.length || notes.length > 10 || notes.some(note => note.length < 2 || note.length > 240 || /[\p{Cc}\p{Cf}]/u.test(note))
    ? undefined : notes;
}
