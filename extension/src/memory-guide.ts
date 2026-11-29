import { german } from './copy';
import { possessive } from './import-reveal-copy';
import { chatPanel as card } from './ui/layout';
import { button, element, link } from './ui/elements';
import { destination, providers, visible, type Site } from './providers';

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
  claude: { path: '/new#settings/personalization', steps: [
    ['Open Personalization in Settings.', 'Öffne in den Einstellungen „Personalisierung“.'],
    ['Switch off Generate memory from chats, and Search and reference chats. Your bleib already has what you brought over.',
      'Schalte „Erinnerungen aus Chats erstellen“ und „Chats durchsuchen und darauf verweisen“ aus. Was du mitgenommen hast, ist schon in deinem bleib.'],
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
  chatgpt: /^(?:memory|enable (?:chatgpt )?memory|reference saved memories|reference chat history|erinnerungen|(?:chatgpt-)?(?:memory|gedächtnis) aktivieren|gespeicherte erinnerungen (?:berücksichtigen|verwenden)|chatverlauf (?:berücksichtigen|verwenden))$/iu,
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
    const history = names.some(name => /^(?:reference chat|chatverlauf)/iu.test(name));
    if (!saved || !history) return 'unknown';
  }
  return 'off';
}

// Switch Off, after the person's one tap in bleib (founder, loop 5: the least work for them): bleib flips each memory
// switch that is on, waits for the page to settle and reads them again. Only a page that then reads off counts as off;
// anything else returns false and the guide takes over, saying so.
export async function switchMemoryOff(site: Site, root: Document = document, settle = 3000) {
  const on = memorySwitches(site, root).filter(control =>
    control instanceof HTMLInputElement ? control.checked : control.getAttribute('aria-checked') === 'true');
  if (!on.length) return memoryState(site, root) === 'off';
  for (const control of on) control.click();
  const until = performance.now() + settle;
  while (performance.now() < until) {
    await new Promise(resolve => setTimeout(resolve, 150));
    if (memoryState(site, root) === 'off') return true;
  }
  return false;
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

export function memorySteps(site: Site, language: 'en' | 'de') {
  return settings[site].steps.map(step => step[language === 'de' ? 1 : 0]);
}

export function memoryGuide(site: Site, state: MemoryState = 'unknown', afterImport = false,
  language: 'en' | 'de' = german ? 'de' : 'en', openInDesktop?: () => Promise<void>, extra?: HTMLElement, inSettings = false, toured = false) {
  const de = language === 'de';
  const name = providers[site].name;
  // On the settings page after an import, the person already chose Switch Off: the guide says only what is left to do,
  // and never asks again or repeats the step bleib took them through (journey loop 4 P2-2).
  const here = toured && afterImport && inSettings;
  // Every line says whose memory it is: "memory" alone reads as bleib's own (founder, loop 5).
  const title = here ? (de ? `Gedächtnis von ${name} ausschalten` : `Switch off ${possessive(name)} memory`) : de ? `Gedächtnis von ${name} ausschalten?` : `Switch off ${possessive(name)} memory?`;
  const intro = element('p', de ? `Wenn du die gewünschten Angaben behalten hast, kannst du das Gedächtnis von ${name} hier ausschalten.`
    : `Once you’ve kept the details you want, you can switch off ${possessive(name)} memory here.`);
  const steps = element('ol', '', 'memory-steps');
  steps.append(...memorySteps(site, language).slice(here ? 1 : 0).map(step => element('li', step)));
  const outlined = element('p', de ? 'Schalte den markierten Schalter aus.' : 'Switch off the outlined switch.');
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
