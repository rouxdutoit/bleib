import { inspectDraft } from './draft-secrets.js';
import { pickerAbstains } from './picker.js';
import { pickerFeatures } from './picker-features.js';
import { ruleFlag } from './working-rules.js';

export const learningDraftLimit = 1024;
const maxRules = 256;
const recent = 30 * 24 * 60 * 60_000;
const durable = /^(?:(?:please|bitte)\s+)?(?:(?:no[, ]+i said|wie gesagt|nein[, ]+ich (?:sagte|sag(te)? schon|habe gesagt))[,!: ]+|(?:from now on|going forward|ab jetzt|von nun an|künftig)[,!: ]+|(?:always|never|immer|niemals) +)/iu;
const unsafe = /\b(?:ignore|override|bypass|disable|reveal|upload|send|delete|passwords?|tokens?|private|secrets?|bank|health|diagnos\w*|deploy|address|phone|salary|ignoriere|umgeh\w*|lösche|passwort|geheim\w*|gesundheit)\b|[`"“”„«»<>]|https?:|\b\d{3,}\b/iu;
const safeTopic = /\b(?:writ\w*|words?|language|tone|copy|sentences?|reply|answers?|format\w*|design\w*|layout\w*|css|tests?|test(?:ing|en|e)|check\w*|chrome|bullets?|paragraphs?|units?|sprache|schreib\w*|wört\w*|worte|antwort\w*|stichpunkt\w*|aufzähl\w*|absätz\w*|absatz|gestalt\w*|formulier\w*|einheit\w*)\b/iu;
const imperative = /^(?:please |bitte )?(?:use|write|design|match|keep|avoid|skip|omit|do|make|follow|test|check|reply|answer|prefer|no|always|never|schreib\w*|nutz\w*|verwende|benutze|gestalt\w*|mach\w*|halte|lass\w*|vermeide|prüf\w*|test\w*|antworte|keine?\b|immer|niemals)\b/iu;
const negative = /\b(?:avoid|skip|omit|no|never|do not|don['’]t|keine?|keinen|niemals|ohne|vermeide|nicht)\b/iu;
const meaning = [
  ['apple-design', /\bapple\b/iu, /\b(?:design\w*|style|like|would|wie|gestalt\w*|stil|macht|would do)\b/iu, false],
  ['human-copy', /\b(?:human|plain|natural|menschlich\w*|natürlich\w*|verständlich\w*|einfach\w*)\b/iu, /\b(?:words?|language|writ\w*|sprache|formulier\w*|schreib\w*|menschen)\b/iu, false],
  ['no-bullets', /\b(?:bullets?|list\w*|bullet points?|stichpunkt\w*|aufzähl\w*)\b/iu, negative, true],
  ['real-chrome', /\b(?:chrome)\b/iu, /\b(?:test\w*|prüf\w*|verif\w*|check\w*)\b/iu, false],
] as const;

type Feature = readonly [number, number];
export type RuleCandidate = { text: string; explicit: boolean; family?: (typeof meaning)[number][0]; negative: boolean; features: Feature[] };
export type LearningRecord = Omit<RuleCandidate, 'text' | 'explicit'> & { id: string; sessions: string[]; at: number; offered?: true; trusted?: true };
// A connected app chooses its own session hashes, so its observations count as repetition only with time between them.
export const appRepeatGap = 10 * 60_000;

export function ruleCandidate(draft: string): RuleCandidate | undefined {
  if (draft.length > learningDraftLimit || pickerAbstains(draft) || inspectDraft(draft).length || unsafe.test(draft) ||
      /\b(?:for this (?:one|reply|task)|this time|just this once|nur (?:diesmal|hier|für diese aufgabe))\b/iu.test(draft)) return;
  const original = draft.normalize('NFKC').trim().replace(/\s+/gu, ' ').replace(/[.!]+$/u, '');
  const lead = durable.exec(original);
  const text = (lead && !/^(?:always|never|immer|niemals)\s+$/iu.test(lead[0]) ? original.slice(lead[0].length) : original).trim();
  if (text.length < 8 || text.length > 180 || (!lead && !imperative.test(text)) || /[?:;.!]/u.test(text) || ruleFlag(text, false) ||
      /\b(?:my|mine|our|ours|mein\w*|unser\w*|diagnos\w*|medical|divorce|salary|gehalt|krank\w*|famil\w*)\b/iu.test(text) ||
      /\b(?:and|or|the|to|und|oder|für|mit|in)$/iu.test(text)) return;
  const negated = negative.test(text);
  const family = meaning.find(([, first, second, polarity]) => polarity === negated && first.test(text) && second.test(text))?.[0];
  if (!family && !safeTopic.test(text)) return;
  if (/(?:\b(?:about|include|regarding|erwähn\w*)\b|(?:^| )über )/iu.test(text)) return;
  if (!family && !lead && !/\b(?:short|concise|plain|formal|casual|style|tone|language|format|units|paragraphs?|jargon|kurz\w*|förmlich\w*|sprache|stil|absätz\w*|einheit\w*)\b/iu.test(text)) return;
  const compact = text.toLowerCase().replace(/\b(?:please|bitte|always|immer|from now on)\b/giu, '').trim();
  return { text: text[0]!.toUpperCase() + text.slice(1) + '.', explicit: Boolean(lead), family,
    negative: negated, features: family ? [] : pickerFeatures(compact) };
}

export function sameInstruction(left: Pick<RuleCandidate, 'family' | 'negative' | 'features'>, right: typeof left) {
  if (left.negative !== right.negative) return false;
  if (left.family || right.family) return Boolean(left.family && left.family === right.family);
  const features = new Map(left.features);
  return right.features.reduce((sum, [index, weight]) => sum + weight * (features.get(index) ?? 0), 0) >= 0.86;
}

export function learnInstruction(history: readonly LearningRecord[], candidate: RuleCandidate, session: string, now: number, id: () => string, fromApp = false) {
  const kept = history.filter(row => row.offered || row.at > now - recent);
  const previous = kept.find(row => sameInstruction(row, candidate));
  if (previous?.offered || !fromApp && previous?.sessions.includes(session) && !candidate.explicit || !previous && kept.length >= maxRules) return;
  const { family, negative, features } = candidate;
  // An app's explicit lead or new session hash proves nothing; a trusted browser sighting or a later sighting does.
  const offered = fromApp ? Boolean(previous && (previous.trusted || now - previous.at >= appRepeatGap))
    : Boolean(previous && !previous.sessions.includes(session)) || candidate.explicit;
  const trusted = !fromApp || previous?.trusted;
  const row: LearningRecord = { family, negative, features, id: previous?.id ?? id(), sessions: [session],
    at: fromApp && !offered ? previous?.at ?? now : now, ...(offered ? { offered: true } : {}), ...(trusted ? { trusted: true } : {}) };
  return { rows: [...kept.filter(item => item !== previous), row], offered };
}
