import { german } from './copy';
import { possessive, switchOffMemory } from './import-reveal-copy';
import { chatPanel as card } from './ui/layout';
import { actions, button, element, link } from './ui/elements';
import { drawTick } from './ui/icons';
import { destination, providers, visible, type Site } from './providers';

// What to choose when Claude asks before switching memory off; bleib itself only ever presses Pause memory.
export const pauseAdvice = { en: 'Choose Pause memory. Reset deletes what Claude remembers.',
  de: 'Wähle „Pausieren“. „Zurücksetzen“ löscht, was Claude sich gemerkt hat.' } as const;

const settings = {
  // ChatGPT's Personalization is a full page today (spike, 29 Nov 2026): /settings/personalization with the switch
  // "Enable ChatGPT memory"; ?about_you=summary leads to Delete and turn off memory.
  chatgpt: { path: '/settings/personalization', steps: [
    ['Open Personalization in Settings.', 'Öffne in den Einstellungen „Personalisierung“.'],
    ['Switch off Enable ChatGPT memory. To remove what ChatGPT kept, open the About You menu and choose Delete and turn off memory.',
      'Schalte „ChatGPT-Gedächtnis aktivieren“ aus. Um zu entfernen, was ChatGPT gespeichert hat, öffne das Menü „Über dich“ und wähle „Gedächtnis löschen und ausschalten“.'],
  ] },
  // Claude's Personalization is a settings sheet over a chat today: /new#settings/personalization, with "Search and
  // reference chats" and "Generate memory from chats"; the memory itself is at #settings/memory.
  // Switching memory off now asks "Turn off memory" with Pause memory or Reset memory, and Reset permanently deletes
  // what Claude remembers (real-site run, 30 Nov 2026): the guide names the safe choice.
  claude: { path: '/new#settings/personalization', steps: [
    ['Open Personalization in Settings.', 'Öffne in den Einstellungen „Personalisierung“.'],
    ['Switch off Generate memory from chats, and Search and reference chats.',
      'Schalte „Erinnerungen aus Chats erstellen“ und „Chats durchsuchen und darauf verweisen“ aus.'],
    [pauseAdvice.en, pauseAdvice.de],
  ] },
  // Gemini's memory settings are at /saved-info today (/personalization-settings redirects there): the switches for
  // personal Gemini context and Saved info. Gemini Apps Activity lives on myactivity.google.com, where bleib has no
  // access, so the guide only opens it and says what to choose (spike, 29 Nov 2026).
  gemini: { path: '/saved-info', steps: [
    ['Open Saved info in Gemini’s settings.', 'Öffne „Gespeicherte Infos“ in den Einstellungen von Gemini.'],
    ['Switch off personal Gemini context and Saved info.', 'Schalte den persönlichen Gemini-Kontext und „Gespeicherte Infos“ aus.'],
    ['For Gemini Apps Activity, open it and choose Turn off, or Turn off and delete activity.',
      'Öffne für „Gemini-Apps-Aktivitäten“ die Seite und wähle „Deaktivieren“ oder „Deaktivieren und Aktivitäten löschen“.'],
  ] },
} as const;

type MemoryState = 'on' | 'off' | 'unknown';
const labels: Record<Site, RegExp> = {
  chatgpt: /^(?:memory|enable (?:chatgpt )?memory|reference saved memories|reference (?:chat|record) history|erinnerungen|(?:chatgpt-)?(?:memory|gedächtnis) aktivieren|gespeicherte erinnerungen (?:berücksichtigen|verwenden)|chatverlauf (?:berücksichtigen|verwenden))$/iu,
  claude: /^(?:memory from chats|generate memory from (?:chat history|chats)|search and reference chats|erinnerungen aus (?:chats|dem chatverlauf)(?: erstellen)?|chats durchsuchen und (?:darauf )?verweisen)$/iu,
  gemini: /^(?:memory|past gemini chats|frühere gemini-chats|enables or disables the use of personal gemini context|enables or disables the saved info feature|aktiviert oder deaktiviert die (?:nutzung|verwendung) des persönlichen gemini-kontexts|aktiviert oder deaktiviert die funktion „?gespeicherte infos“?)$/iu,
};

export function isMemorySettings(route: ReturnType<typeof destination>) {
  if (!route) return false;
  if (route.site === 'chatgpt') return /^\/settings\/personalization\/?$/i.test(route.path) || /^#settings\/(?:personalization|memory)\/?$/i.test(route.hash);
  if (route.site === 'claude') return /^#settings\/(?:personalization|memory)\/?$/i.test(route.hash) ||
    /^\/settings\/(?:personalization|your-claude|memory|capabilities)\/?$/i.test(route.path);
  return /^\/(?:saved-info|personalization-settings)\/?$/i.test(route.path);
}

function label(control: HTMLElement, root: Document) {
  const ids = control.getAttribute('aria-labelledby');
  if (ids) return ids.trim().split(/\s+/u).map(id => root.getElementById(id)?.textContent ?? '').join(' ').trim();
  return (control.getAttribute('aria-label') ?? (control instanceof HTMLInputElement
    ? [...(control.labels ?? [])].map(item => item.textContent).join(' ') : '')).trim();
}

export function memorySwitches(site: Site, root: Document = document) {
  // ChatGPT's settings are a page, Claude's a sheet over the chat, and each still has an older layout: a switch counts in
  // the page's main area or in an open dialog.
  const scope = '[role="dialog"], dialog[open], main, [role="main"]';
  return [...root.querySelectorAll<HTMLElement>('[role="switch"], input[type="checkbox"]')]
    .filter(node => visible(node) && node.closest(scope) && labels[site].test(label(node, root)));
}

export function memoryState(site: Site, root: Document = document): MemoryState {
  const controls = memorySwitches(site, root);
  const states = controls.map(node => node instanceof HTMLInputElement ? String(node.checked) : node.getAttribute('aria-checked'));
  if (!states.length || states.some(state => state !== 'true' && state !== 'false')) return 'unknown';
  const names = controls.map(node => label(node, root).toLowerCase());
  if (new Set(names).size !== states.length || states.length > 2) return 'unknown';
  if (states.includes('true')) return 'on';
  if (site === 'chatgpt' && names.every(name => /^(?:reference |gespeicherte erinnerungen |chatverlauf )/iu.test(name))) {
    const saved = names.some(name => /^(?:reference saved|gespeicherte)/iu.test(name));
    const history = names.some(name => /^(?:reference (?:chat|record)|chatverlauf)/iu.test(name));
    if (!saved || !history) return 'unknown';
  }
  return 'off';
}

const switchedOn = (control: HTMLElement) => control instanceof HTMLInputElement ? control.checked : control.getAttribute('aria-checked') === 'true';
// The one memory switch still on, for the guided fallback to point at; none when there are several or none.
export function activeSwitch(site: Site, root: Document = document) {
  const active = memorySwitches(site, root).filter(switchedOn);
  return active.length === 1 ? active[0] : undefined;
}
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
// How long a switch shows highlighted before bleib flips it, so the person sees what changes.
const switchPace = 700;
// The one choice bleib may press when an AI asks before its memory goes off: Claude's Pause memory, which keeps what it
// remembers. Reset memory deletes it for good, so bleib never presses anything but this.
const safeChoice = /^(?:pause memory|pause|gedächtnis pausieren|erinnerungen pausieren|pausieren)$/iu;
const askSelector = '[role="alertdialog"], [role="dialog"], dialog[open]';
const controlText = (node: HTMLElement) => (node.getAttribute('aria-label') ?? node.textContent ?? '').trim();

// A question the page asked after bleib's click: a dialog that wasn't there before and holds no memory switch itself
// (Claude's settings are a dialog too). Its safe choice, or 'unsafe' when it offers none bleib recognises.
function pageQuestion(site: Site, root: Document, before: Set<Element>): HTMLElement | 'unsafe' | undefined {
  const asked = [...root.querySelectorAll<HTMLElement>(askSelector)]
    .filter(node => !before.has(node) && visible(node) && !memorySwitches(site, root).some(control => node.contains(control)));
  if (!asked.length) return undefined;
  return asked.flatMap(node => [...node.querySelectorAll<HTMLElement>('button, [role="button"]')])
    .find(node => visible(node) && safeChoice.test(controlText(node))) ?? 'unsafe';
}

// One switch, by its label, so a switch the page draws again after the click is still the same one. It is shown first,
// at a person's pace, and clicked only while the page is in front: bleib never changes a setting out of sight.
async function flip(site: Site, name: string, root: Document, settle: number, show: (control?: HTMLElement) => void) {
  const find = () => memorySwitches(site, root).find(node => label(node, root) === name);
  show(find());
  await pause(switchPace);
  const control = find();
  if (!control || root.visibilityState !== 'visible') return 'stuck';
  const before = new Set(root.querySelectorAll(askSelector));
  control.click();
  let question: ReturnType<typeof pageQuestion>;
  for (const until = performance.now() + settle; performance.now() < until;) {
    await pause(150);
    const control = find();
    if (control && !switchedOn(control)) return 'off';
    question = pageQuestion(site, root, before);
    if (question instanceof HTMLElement && root.visibilityState === 'visible') question.click();
  }
  return question === 'unsafe' ? 'unsafe' : 'stuck';
}

// Switch Off, after the person's one tap in bleib (founder, 30 Nov: visible, one tap): on the AI's own settings page, in
// front, bleib highlights each memory switch that is on and flips it at a person's pace, answers the page's own question
// with its safe choice, and reads them all again. Only a page that then reads off counts as 'off'; 'unsafe' means the
// page asked something bleib won't answer (the guide names the safe choice), and 'stuck' that the switch didn't move or
// the page went out of view. Either way the guide takes over, pointing at the switch for the person's own tap.
export type SwitchOutcome = 'off' | 'stuck' | 'unsafe';
export async function switchMemoryOff(site: Site, root: Document = document, show: (control?: HTMLElement) => void = () => {},
  settle = 3000): Promise<SwitchOutcome> {
  if (root.visibilityState !== 'visible') return 'stuck';
  const names = memorySwitches(site, root).filter(switchedOn).map(control => label(control, root));
  if (!names.length) return memoryState(site, root) === 'off' ? 'off' : 'stuck';
  try {
    for (const name of names) {
      const outcome = await flip(site, name, root, settle, show);
      if (outcome !== 'off') return outcome;
    }
  } finally { show(); }
  // Every switch, read together once the page has settled: both of Claude's, both of Gemini's.
  for (const until = performance.now() + 1000; memoryState(site, root) !== 'off'; await pause(150)) if (performance.now() >= until) return 'stuck';
  return 'off';
}

// Reads the memory switch once the settings page has drawn it: on, off, or unknown after a while.
export async function settledMemoryState(site: Site, root: Document = document, wait = 8000) {
  const until = performance.now() + wait;
  for (;;) {
    const state = memoryState(site, root);
    if (state !== 'unknown' || performance.now() >= until) return state;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
}

export function memorySettingsUrl(site: Site) {
  return (FIXTURE_ORIGIN ? `${FIXTURE_ORIGIN}/${site}` : providers[site].origin) + settings[site].path;
}

// Said after the switch-off step only where something was brought over from that AI; it would be untrue otherwise.
const broughtLine = ['Your bleib already has what you brought over.', 'Was du mitgenommen hast, ist schon in deinem bleib.'] as const;

export function memorySteps(site: Site, language: 'en' | 'de', brought = site === 'claude') {
  const de = language === 'de' ? 1 : 0;
  return settings[site].steps.map((step, index) => index === 1 && brought ? `${step[de]} ${broughtLine[de]}` : step[de]);
}

export function memoryGuide(site: Site, state: MemoryState = 'unknown', afterImport = false,
  language: 'en' | 'de' = german ? 'de' : 'en', openInDesktop?: () => Promise<void>, extra?: HTMLElement, inSettings = false, toured = false) {
  const de = language === 'de';
  const name = providers[site].name;
  // On the settings page after an import, the person already chose Switch Off: the guide says only what is left to do,
  // and never asks again or repeats the step bleib took them through.
  const here = toured && afterImport && inSettings;
  // Every line says whose memory it is: "memory" alone reads as bleib's own (founder).
  const title = here ? (de ? `Gedächtnis von ${name} ausschalten` : `Switch off ${possessive(name)} memory`) : de ? `Gedächtnis von ${name} ausschalten?` : `Switch off ${possessive(name)} memory?`;
  const intro = element('p', de ? `Wenn du die gewünschten Angaben behalten hast, kannst du das Gedächtnis von ${name} hier ausschalten.`
    : `Once you’ve kept the details you want, you can switch off ${possessive(name)} memory here.`);
  const steps = element('ol', '', 'memory-steps');
  steps.append(...memorySteps(site, language).slice(here ? 1 : 0).map(step => element('li', step)));
  const outlined = element('p', tapSwitchLine(site, language));
  const status = element('p', state === 'unknown'
    ? (de ? `Prüfe, ob das eigene Gedächtnis von ${name} an ist.` : `Check whether ${possessive(name)} own memory is on.`)
    : (de ? (state === 'on' ? `Das eigene Gedächtnis von ${name} ist noch an.` : `Das Gedächtnis von ${name} ist aus.`)
      : state === 'on' ? `${possessive(name)} own memory is still on.` : `${possessive(name)} memory is off.`), 'secondary');
  status.setAttribute('role', 'status');
  const buttonLabel = de ? `In ${name} prüfen` : `Check in ${name}`;
  const href = memorySettingsUrl(site);
  // Gemini Apps Activity is Google's own page; bleib opens it and never claims to check it.
  const activity = site === 'gemini' && !FIXTURE_ORIGIN ? [link(de ? 'Gemini-Apps-Aktivitäten öffnen' : 'Open Gemini Apps Activity', 'https://myactivity.google.com/product/gemini', true)] : [];
  const single = state === 'on' && memorySwitches(site).length === 1;
  if (here) return card(title, ...(single ? [outlined] : [steps]), ...(single ? [] : [status]), ...activity, ...(extra ? [extra] : []));
  return card(title, ...(afterImport ? [intro] : []), steps, status,
    ...(inSettings ? [] : [openInDesktop ? button(buttonLabel, openInDesktop) : link(buttonLabel, href, true)]), ...activity,
    ...(extra ? [extra] : []));
}

// The guided fallback's one line, beside the outlined switch: the person's own tap switches it off.
export const tapSwitchLine = (site: Site, language: 'en' | 'de') => language === 'de'
  ? `Tippe auf diesen Schalter, um das Gedächtnis von ${providers[site].name} auszuschalten.`
  : `Tap this switch to turn ${possessive(providers[site].name)} memory off.`;

// "ChatGPT's memory is off" with a drawn tick, the one line that says bleib saw the switch off (findings 10, 21, 24).
export function memoryOffLine(site: Site, language: 'en' | 'de') {
  const name = providers[site].name;
  const line = element('p', '', 'setup-success done');
  line.setAttribute('role', 'status');
  line.append(drawTick(), element('span', language === 'de' ? `Das Gedächtnis von ${name} ist aus.` : `${possessive(name)} memory is off.`));
  return line;
}

// The guide on the AI's own memory settings: the person is already there, so it never sends them there
// again. Off is one line and Done; on is one Switch Off, which bleib does itself with the same switchMemoryOff the import
// uses; where bleib can't read the switch, only the steps left to do on this page.
export function settingsGuide(site: Site, state: MemoryState, language: 'en' | 'de', switchOff: () => Promise<void>, done: () => void) {
  const de = language === 'de';
  const name = providers[site].name;
  // As a notification names its app, the card names the AI and the line says the rest, once.
  if (state === 'off') return card(name, memoryOffLine(site, language),
    actions(button(de ? 'Fertig' : 'Done', done, true)));
  const title = de ? `Gedächtnis von ${name} ausschalten?` : `Switch off ${possessive(name)} memory?`;
  if (state === 'on') return card(title, actions(button(switchOffMemory(language, name), switchOff, true)));
  const steps = element('ol', '', 'memory-steps');
  steps.append(...memorySteps(site, language).slice(1).map(step => element('li', step)));
  const status = element('p', de ? `Prüfe, ob das eigene Gedächtnis von ${name} an ist.` : `Check whether ${possessive(name)} own memory is on.`, 'secondary');
  status.setAttribute('role', 'status');
  return card(title, steps, status);
}
