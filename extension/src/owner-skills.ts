import type { InstructionVendor } from '../../wallet/src/skill-export';
import { words } from './memory-library-copy';
import { send } from './messages';
import { dialog, doneAction, type OwnerView } from './owner-controls';
import { ownerCall } from './owner-transport';
import { providers, type Site } from './providers';
import { actions, button, element, link, setLines } from './ui/elements';
import { alert, select } from './ui/forms';
import { chevron, formGroup, listRows, ownerIcon, providerIcon, rowContent, rowList, status, textPair } from './ui/layout';
import { fileBase64, saveFile } from './vault-files';

type Language = 'en' | 'de';
type T = (en: string, de: string) => string;

export const isSkillZip = (name: string) => /\.zip$/iu.test(name);

// The wallet's zip and skill readers speak English; the window says the same sentence in German.
const german: Record<string, string> = {
  'Choose a skill zip without unsafe paths, encryption or oversized files.': 'Wähle eine Skill-ZIP ohne unsichere Pfade, Verschlüsselung oder zu große Dateien.',
  'Choose a valid zip file.': 'Wähle eine gültige ZIP-Datei.',
  'Choose a skill zip with fewer files.': 'Wähle eine Skill-ZIP mit weniger Dateien.',
  'Choose a skill zip up to 8 MB.': 'Wähle eine Skill-ZIP bis 8 MB.',
  'Choose a skill zip with fewer skills.': 'Wähle eine Skill-ZIP mit weniger Skills.',
  'Choose a skill saved as UTF-8 text.': 'Wähle einen Skill, der als UTF-8-Text gespeichert ist.',
  'This zip has no SKILL.md.': 'Diese ZIP enthält keine SKILL.md.',
  'This SKILL.md has no frontmatter.': 'Diese SKILL.md hat keinen Kopfbereich.',
  'This SKILL.md has unreadable frontmatter.': 'Der Kopfbereich dieser SKILL.md ist nicht lesbar.',
  'This SKILL.md needs a valid name and description.': 'Diese SKILL.md braucht einen gültigen Namen und eine Beschreibung.',
  'The skill name must match its folder name.': 'Der Name des Skills muss zu seinem Ordnernamen passen.',
  'This skill already comes from your bleib.': 'Dieser Skill kommt schon aus deinem bleib.',
};

const zipLimit = 8 * 1024 * 1024;
const rulesSkillName = 'bleib-rules';
type Trimmed = { text: string; included: number; omitted: number; cap: number };

// A dropped skill zip becomes one SKILL.md for the usual rules review. The worker reads it (skill-service.ts), leaves
// bleib's own skill out and names the skills that don't fit the review.
export async function skillZipRules(file: File, language: Language): Promise<{ text: string; left: string[] } | { error: string }> {
  const t: T = (en, de) => words(language, en, de);
  const unreadable = t('This file could not be read.', 'Diese Datei ließ sich nicht lesen.');
  const say = (message: string) => language === 'de' ? german[message] ?? unreadable : message;
  if (file.size > zipLimit) return { error: say('Choose a skill zip up to 8 MB.') };
  const result = await send({ action: 'skill-zip-preview', zip: await fileBase64(file) });
  if (result.state === 'ready') return result.value as { text: string; left: string[] };
  if (result.value === 'too_large') return { error: t('These skills are too large to review. Choose fewer skills.', 'Diese Skills sind zu groß zum Prüfen. Wähle weniger Skills.') };
  return { error: typeof result.value === 'string' ? say(result.value) : unreadable };
}

export function skillsLeftOut(left: readonly string[], language: Language) {
  const names = new Intl.ListFormat(language).format(left);
  return words(language, `Didn’t fit in this review: ${names}. Import them separately.`,
    `Hat in diese Prüfung nicht mehr gepasst: ${names}. Importiere sie einzeln.`);
}

// Skills 4: the everyday rules in each chat app's own settings. Steps are the vendors' published upload paths.
const uploadSteps: Record<Site, [string, string]> = {
  claude: ['Customize → Skills → + → Upload a skill. Needs code execution.',
    'Customize → Skills → + → Upload a skill. Dafür muss die Codeausführung an sein.'],
  chatgpt: ['Skills → Create → Upload from your computer. Business, Enterprise and Edu only.',
    'Skills → Create → Upload from your computer. Nur in Business, Enterprise und Edu.'],
  gemini: ['Customize → Skills → upload SKILL.md from the zip. Web and Mac app only.',
    'Customize → Skills → SKILL.md aus der ZIP hochladen. Nur im Web und in der Mac-App.'],
};
const settingsLinks: Record<Site, string> = {
  chatgpt: 'https://chatgpt.com/#settings/Personalization',
  claude: 'https://claude.ai/settings/general',
  gemini: 'https://gemini.google.com/saved-info',
};
const revisionKey = 'bleibSkillRevision';

// Each download carries a higher revision, so an app that keeps the old skill can tell the new one apart.
function nextRevision() {
  let revision = 1;
  try {
    revision = Math.max(1, Number(localStorage.getItem(revisionKey)) + 1 || 1);
    localStorage.setItem(revisionKey, String(revision));
  } catch { /* Without storage every download is revision 1. */ }
  return revision;
}

function skillGroup(view: OwnerView, rules: readonly string[], t: T) {
  const output = alert();
  const download = doneAction(view, t('Download Skill…', 'Skill herunterladen …'), t('Downloaded', 'Heruntergeladen'), async () => {
    const zip = await send({ action: 'skill-zip-export', rules, revision: nextRevision() });
    if (zip.state !== 'ready' || typeof zip.value !== 'string') return zip;
    const bytes = Uint8Array.from(atob(zip.value), character => character.charCodeAt(0));
    return saveFile(rulesSkillName + '.zip', new Blob([bytes], { type: 'application/zip' }));
  }, output);
  // A row's command is a regular control; the sheet's one default is Done in its footer.
  download.classList.remove('primary');
  const steps = listRows();
  steps.classList.add('text-rows');
  for (const site of (['claude', 'chatgpt', 'gemini'] as const)) {
    const item = element('li');
    item.append(rowContent(element('div'), providerIcon(providers[site].name), textPair(providers[site].name,
      uploadSteps[site][view.language === 'de' ? 1 : 0])));
    steps.append(item);
  }
  return [formGroup(t('Skill', 'Skill'), [[textPair(rulesSkillName + '.zip', t('One skill with your everyday rules.',
    'Ein Skill mit deinen Alltagsregeln.')), download]]), output, rowList(t('How to upload it', 'So lädst du ihn hoch'), steps)];
}

function instructionVendor(site: Site, chatgptPlan: string): InstructionVendor {
  return site === 'chatgpt' ? chatgptPlan === 'chatgpt-free' ? 'chatgpt-free' : 'chatgpt' : site;
}

function instructionsGroup(view: OwnerView, trimmed: Record<InstructionVendor, Trimmed>, t: T) {
  const plan = select([['chatgpt', t('Plus, Pro or Business', 'Plus, Pro oder Business')], ['chatgpt-free', t('Free or Go', 'Free oder Go')]], 'chatgpt');
  const result = status();
  const rows = listRows();
  const fits = new Map<Site, HTMLElement>();
  const counts = (site: Site) => {
    const { included, omitted } = trimmed[instructionVendor(site, plan.value)];
    return omitted ? t(`${included} of ${included + omitted} rules fit`, `${included} von ${included + omitted} Regeln passen`)
      : t('All rules fit', 'Alle Regeln passen');
  };
  for (const site of (['claude', 'chatgpt', 'gemini'] as const)) {
    const name = providers[site].name;
    const pair = textPair(name, counts(site));
    fits.set(site, pair.querySelector('.secondary')!);
    const copy = button(t('Copy Instructions', 'Anweisungen kopieren'), async () => {
      const vendor = instructionVendor(site, plan.value);
      const { text, omitted, cap: limit } = trimmed[vendor];
      try { await navigator.clipboard.writeText(text); }
      catch { setLines(result, t('Couldn’t copy the instructions.', 'Die Anweisungen ließen sich nicht kopieren.')); return; }
      const cap = new Intl.NumberFormat(view.language).format(limit);
      // The line names the app's settings, so it ends in the link that opens them (no dead ends).
      const open = link(t(`Open ${name} Settings`, `Einstellungen von ${name} öffnen`), settingsLinks[site], true);
      result.replaceChildren(omitted
        ? t(`Copied. ${omitted} ${omitted === 1 ? 'rule didn’t' : 'rules didn’t'} fit in ${name}’s ${cap} characters. Paste it into its settings.`,
          `Kopiert. ${omitted} ${omitted === 1 ? 'Regel hat' : 'Regeln haben'} nicht in die ${cap} Zeichen von ${name} gepasst. Füge es in die Einstellungen ein.`)
        : t(`Copied. Paste it into ${name}’s settings.`, `Kopiert. Füge es in die Einstellungen von ${name} ein.`), ' ', open);
    });
    copy.setAttribute('aria-label', t(`Copy Instructions for ${name}`, `Anweisungen für ${name} kopieren`));
    const item = element('li');
    item.append(rowContent(element('div'), providerIcon(name), pair, copy));
    rows.append(item);
  }
  plan.addEventListener('change', () => { for (const [site, line] of fits) line.textContent = counts(site); });
  const group = rowList(t('Instructions', 'Anweisungen'), rows);
  plan.setAttribute('aria-label', t('Your ChatGPT plan', 'Dein ChatGPT-Abo'));
  // ChatGPT's field holds 1,500 characters on Free and Go and 5,000 on paid plans, so the plan decides what fits.
  return [group, formGroup('', [[textPair(t('Your ChatGPT plan', 'Dein ChatGPT-Abo'),
    t('Free and Go take 1,500 characters, paid plans 5,000.', 'Free und Go nehmen 1.500 Zeichen, bezahlte Abos 5.000.')), plan]]), result];
}

async function appRulesSheet(view: OwnerView, rules: readonly string[]) {
  const t: T = (en, de) => words(view.language, en, de);
  const trimmed = await send({ action: 'skill-instructions', rules });
  if (trimmed.state !== 'ready') { view.report(trimmed); return; }
  dialog(view, t('Use in Claude, ChatGPT, Gemini Apps', 'In Claude, ChatGPT und Gemini nutzen'), shell => ({
    // Required note: chat AIs already get the rules from the ask at the message box; this only adds them to the app.
    subtitle: t('Your chat AIs already get your rules when bleib suggests them at the message box. This adds them to each app’s own settings too.',
      'Deine Chat-KIs bekommen deine Regeln schon, wenn bleib sie am Eingabefeld vorschlägt. So stehen sie zusätzlich in den Einstellungen jeder App.'),
    body: [...skillGroup(view, rules, t), ...instructionsGroup(view, trimmed.value as Record<InstructionVendor, Trimmed>, t)],
    // Nothing here needs saving, so the sheet has one way out: Done (HIG Sheets).
    footer: actions(button(t('Done', 'Fertig'), () => shell.close(), true)),
  }), t('Done', 'Fertig'));
}

// The row in Settings → AIs and Tools. Hidden while there is no everyday rule to export.
export async function appRulesGroup(view: OwnerView) {
  const t: T = (en, de) => words(view.language, en, de);
  const reply = await ownerCall({ action: 'working-rules-export' });
  const rules = reply.state === 'owner_ok' && Array.isArray(reply.value) ? reply.value as string[] : [];
  if (!rules.length) return [];
  const count = rules.length === 1 ? t('1 everyday rule', '1 Alltagsregel') : t(`${rules.length} everyday rules`, `${rules.length} Alltagsregeln`);
  const row = rowContent(button('', () => appRulesSheet(view, rules)), ownerIcon('checklist'),
    textPair(t('Use in Claude, ChatGPT, Gemini Apps', 'In Claude, ChatGPT und Gemini nutzen'), count), chevron());
  row.setAttribute('aria-haspopup', 'dialog');
  row.dataset.appRules = '';
  const rows = element('div', '', 'group-rows');
  rows.append(row);
  return [rowList(t('Working rules in AI apps', 'Arbeitsregeln in KI-Apps'), rows)];
}
