import data from './onboarding-questions.json';
import { answerSlot, equivalentAnswer } from '../../wallet/src/guided-answers';
import { unsafeImportText } from './import-format';

export type QuestionLanguage = 'en' | 'de';
export const questions = data;
export type AnswerGroup = typeof data[number]['groups'][number];
export type Answer = { group: string; id: string; label: string; content: string };

export function choice(group: AnswerGroup, id: string, language: QuestionLanguage): Answer | undefined {
  const option = group.options.find(item => item.id === id);
  return option && { group: group.id, id, label: option.label[language], content: option.memory[language] };
}

export function customChoice(group: AnswerGroup, text: string, id: string = crypto.randomUUID()): Answer | undefined {
  const content = text.trim().replace(/[ \t]+/gu, ' ');
  if (content.length < 2 || content.length > 500 || unsafeImportText.test(content)) return;
  return { group: group.id, id, content, label: content };
}

export function questionPlan(contents: string[], language: QuestionLanguage, deviceLanguage: string) {
  const existing = contents.map(content => ({ content, slot: answerSlot(content) })).filter(item => item.slot);
  const preselected: Answer[] = [];
  const answered = new Set<string>();
  for (const { groups } of questions) for (const group of groups) {
    const matches = existing.filter(item => item.slot === group.id);
    if (!matches.length) continue;
    answered.add(group.id);
    for (const match of matches) {
      const option = group.options.find(item => equivalentAnswer(item.memory.en, match.content) || equivalentAnswer(item.memory.de, match.content));
      if (option) preselected.push(choice(group, option.id, language)!);
    }
  }
  const pages = questions.map(page => ({ ...page, groups: page.groups.filter(group => !answered.has(group.id)) }))
    .filter(page => page.groups.length);
  const device = deviceLanguage.toLowerCase().split(/[-_]/u)[0];
  const languageGroup = pages.find(page => page.id === 'language')?.groups[0];
  let initial = device && languageGroup ? choice(languageGroup, device, language) : undefined;
  if (!initial && languageGroup && device && /^[a-z]{2,3}$/u.test(device)) {
    const label = new Intl.DisplayNames([language], { type: 'language', fallback: 'none' }).of(device);
    if (label) initial = { group: languageGroup.id, id: device, label,
      content: language === 'de' ? `Ich schreibe auf ${label} mit KI.` : `I write to AIs in ${label}.` };
  }
  return { pages, preselected, initial };
}
