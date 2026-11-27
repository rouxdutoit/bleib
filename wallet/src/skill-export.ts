import { UserError } from './domain.js';
import { renderRulesSkill, rulesSkillName } from './skill-file.js';
import { writeSkillZip } from './skill-zip.js';

// Characters each vendor's personal-instructions field accepts. OpenAI publishes its caps; Anthropic and Google
// state none, so bleib uses the paid ChatGPT cap there to keep the copy short enough to read and edit.
export const instructionCaps = { 'chatgpt-free': 1500, chatgpt: 5000, claude: 5000, gemini: 5000 } as const;
export type InstructionVendor = keyof typeof instructionCaps;
const instructionIntro = 'Follow these standing working rules on every task:';

const characters = (text: string) => [...text].length;

function ruleLines(rules: readonly string[]) {
  return rules.map(rule => rule.replace(/\s+/gu, ' ').trim()).filter(Boolean).map(rule => '- ' + rule);
}

// Whole rules only, in priority order. A rule that would cross the cap is left out and a shorter later one may still fit.
export function trimmedInstructions(rules: readonly string[], vendor: InstructionVendor) {
  const cap = instructionCaps[vendor];
  const lines: string[] = [];
  let size = characters(instructionIntro);
  let omitted = 0;
  for (const line of ruleLines(rules)) {
    const added = characters(line) + 1;
    if (size + added > cap) { omitted++; continue; }
    size += added;
    lines.push(line);
  }
  return { text: lines.length ? [instructionIntro, ...lines].join('\n') : '', included: lines.length, omitted, cap };
}

// One zip with the single top-level `bleib-rules/` folder, as Claude, ChatGPT and Gemini expect for upload.
export function rulesSkillZip(rules: readonly string[], revision = 1) {
  const lines = ruleLines(rules);
  if (!lines.length) throw new UserError('Add a working rule before you export the skill.');
  return writeSkillZip([{ path: rulesSkillName + '/SKILL.md', text: renderRulesSkill(lines.join('\n'), revision) }]);
}
