import { assessBrowserCapture, medicationFact } from '../../wallet/src/browser-capture';
import { everydayFact, replyStyleFact } from '../../wallet/src/everyday-facts';
import { templateSlot } from '../../wallet/src/picker';
import { plainQuotes } from '../../wallet/src/plain-text';

const closedDiet = /^I (?:eat (?:vegetarian|vegan|pescatarian)|(?:don['’]t|do not|never) eat meat)[.!]?$/iu;

// A statement about the person, worth offering to save: the usual openings, or one of the closed everyday forms
// ("Ich reise am liebsten mit dem Zug", "I cook with a cast-iron pan"), so a request that only starts like one
// ("Ich fahre morgen nach Hamburg und …") still gets an ask, and an instruction ("Antworte auf Deutsch") stays a
// working-rule candidate.
// A reply tone or style, or a medicine taken regularly, counts too, as a standing instruction or statement (promise audit P22).
// Typographic apostrophes read as plain ones; the fact keeps the person's own text.
export function candidateFact(value: string): string | undefined {
  const original = value.trim();
  const text = plainQuotes(original);
  return text.length <= 240 && !text.endsWith('?') && !/[\p{Cc}\p{Cf}]/u.test(text) && (replyStyleFact(text) || medicationFact(text) ||
    (/^(?:I(?:['’]m| am| prefer| like| love| avoid| (?:just |recently |now |currently )?(?:live|moved)| (?:have )?(?:just |recently )moved|['’]ve (?:just |recently )?moved| work| use| cook for| usually cook for| have| always (?:book|choose|use)| (?:only |usually |mostly )?drink| take my)|My [\p{L} ]{1,40} is|Ich (?:bin|mag|bevorzuge|meide|wohne|arbeite|koche (?:meistens |normalerweise )?für|habe|esse|trinke|sitze (?:gern|gerne|lieber|am liebsten)|buche immer|wähle immer|heiße)|Mein(?:e|er)? [\p{L} ]{1,40} (?:ist|heißt))\s+\S/iu.test(text) ||
      closedDiet.test(text) || /^(?:I|Ich|Am liebsten|Morgens|Abends)\s/iu.test(text) && everydayFact(text) !== undefined))
    ? original : undefined;
}

// What a sentence asks or tells the AI to do, the end of the person's own statements: "Suggest a breakfast",
// "can you suggest some cafés?", "Schlag mir … vor", "kannst du mir … empfehlen?".
const request = /^(?:can|could|would|will|please|suggest|recommend|help|give|make|plan|find|write|tell|show|list|create|book|what|where|how|which|who|why|when|is there|are there|any|kannst|könntest|würdest|bitte|schlag|empfiehl|hilf|gib|mach|plane|finde|such|schreib|erzähl|zeig|nenn|erstell|buch|was|wo|wie|welche\p{L}*|wer|warum|wann|gibt es)(?![\p{L}\p{N}])/iu;

// A fact told on the way to a task: "I like green tea in the morning. Suggest a breakfast for tomorrow." or "I just moved
// to Hamburg, can you suggest some cafés?" Each of the person's own statements before the first question or instruction
// that bleib can place is offered on its own (journey loop 4 P1-5); a draft with no task keeps the lone-fact path.
// Each fact is a verbatim piece of the draft, so the background can check it against the sent message.
export function taskFacts(value: string, language: 'en' | 'de' = 'en'): string[] {
  const text = value.trim();
  if (!text || text.length > 1024) return [];
  const parts: string[] = [];
  for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(text)) {
    const sentence = segment.trim();
    if (!sentence) continue;
    const clause = /^([^,]{3,240}),\s+(\S.*)$/su.exec(sentence);
    if (clause && placeable(clause[1]!) && asks(clause[2]!)) parts.push(clause[1]!, clause[2]!);
    else parts.push(sentence);
  }
  const facts: string[] = [];
  for (const part of parts) {
    if (asks(part) || !placeable(part)) break;
    facts.push(part);
  }
  return facts.length && facts.length < parts.length && asks(parts[facts.length]!) ? facts : [];
}
const asks = (part: string) => request.test(part) || part.endsWith('?');

// A statement bleib knows how to keep: an everyday form, a place, a known kind or a closed template, never "I'm trying to…".
function placeable(sentence: string) {
  if (!candidateFact(sentence)) return false;
  const { automatic, kind } = assessBrowserCapture(sentence);
  return automatic || kind !== 'private' || templateSlot(sentence) !== undefined;
}

// The background saves a note only from a sent message: the whole message, or one fact it told on the way to a task.
// Either language's sentence rules may have split it, so both are tried.
export const sentFact = (note: string, draft: string) =>
  note === draft.trim() || (['en', 'de'] as const).some(language => taskFacts(draft, language).includes(note));

// An explicit owner entry can be uncertain. Only split prose at sentence
// boundaries when the following sentence is recognizable as a separate fact.
export function memoryStatements(text: string, language: 'en' | 'de') {
  return text.trim().split(/\r?\n/u).flatMap(line => {
    const statements: string[] = [];
    for (const { segment } of new Intl.Segmenter(language, { granularity: 'sentence' }).segment(line)) {
      const value = segment.trim();
      if (!value) continue;
      if (!statements.length || candidateFact(value)) statements.push(value);
      else statements[statements.length - 1] += ' ' + value;
    }
    return statements;
  });
}

// A developer at work: a code fence, a stack trace or a few lines that read like source. Only the count of such
// drafts is kept (for the Connect an app tip), never the text.
export function looksLikeCode(text: string) {
  if (/```|^\s*at [\w.$<>]+ \(.+:\d+:\d+\)$|Traceback \(most recent call last\)/mu.test(text)) return true;
  const lines = text.split('\n').filter(line => /[;{}]\s*$|^\s*(?:import|export|def|class|function|const|let|return|#include|fn|pub|package)\b|=>|::|\bnpm |\bgit /u.test(line));
  return lines.length >= 2;
}
