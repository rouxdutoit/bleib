import { UserError } from '../../wallet/src/domain';
import { instructionCaps, rulesSkillZip, trimmedInstructions, type InstructionVendor } from '../../wallet/src/skill-export';
import { combineSkills, parseSkill, rulesSkillName } from '../../wallet/src/skill-file';
import { readSkillZip, skillZipLimits } from '../../wallet/src/skill-zip';
import { reply, type Reply } from './messages';

// Skills 3 and 4, worker side: the owner window hands over a dropped skill zip or its exportable rules, and the YAML
// and zip readers stay in the worker, which already bundles them, instead of growing the owner window.
const ruleList = (value: unknown) => Array.isArray(value) && value.length <= 500 &&
  value.every(rule => typeof rule === 'string' && rule.length <= 2000) ? value as string[] : undefined;

const base64 = (bytes: Uint8Array) => {
  let text = '';
  for (let index = 0; index < bytes.length; index += 8192) text += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(text);
};

async function zipPreview(zip: unknown): Promise<Reply> {
  if (typeof zip !== 'string' || zip.length > Math.ceil(skillZipLimits.archive / 3) * 4) {
    return { state: 'invalid', value: 'Choose a skill zip up to 8 MB.' };
  }
  try {
    const bytes = Uint8Array.from(atob(zip), character => character.charCodeAt(0));
    // bleib's own skill would only loop the same rules back.
    const skills = (await readSkillZip(bytes)).filter(skill => parseSkill(skill.text, skill.folder).name !== rulesSkillName);
    if (!skills.length) return { state: 'invalid', value: 'This skill already comes from your bleib.' };
    const { text, left } = combineSkills(skills);
    return text ? { state: 'ready', value: { text, left } } : { state: 'invalid', value: 'too_large' };
  } catch (error) {
    return { state: 'invalid', value: error instanceof UserError ? error.message : undefined };
  }
}

export async function skillReply(message: Record<string, unknown>): Promise<Reply> {
  if (message.action === 'skill-zip-preview') return zipPreview(message.zip);
  const rules = ruleList(message.rules);
  if (!rules?.length) return reply('invalid');
  if (message.action === 'skill-zip-export') {
    const revision = typeof message.revision === 'number' && Number.isSafeInteger(message.revision) && message.revision > 0 ? message.revision : 1;
    try { return { state: 'ready', value: base64(rulesSkillZip(rules, revision)) }; }
    catch (error) { return { state: 'invalid', value: error instanceof UserError ? error.message : undefined }; }
  }
  if (message.action === 'skill-instructions') {
    const vendors = Object.keys(instructionCaps) as InstructionVendor[];
    return { state: 'ready', value: Object.fromEntries(vendors.map(vendor => [vendor, trimmedInstructions(rules, vendor)])) };
  }
  return reply('denied');
}
