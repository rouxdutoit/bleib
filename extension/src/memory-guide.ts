import { german } from './copy';
import { chatPanel as card } from './ui/layout';
import { button, element, link } from './ui/elements';
import { destination, providers, visible, type Site } from './providers';

const settings = {
  // OpenAI documents the Memory controls under Personalization (or Memory in newer layouts).
  // https://help.openai.com/en/articles/8590148-memory-in-chatgpt
  chatgpt: { path: '/#settings/Personalization', steps: [
    ['Open Memory under Personalization in Settings.', 'Öffne in den Einstellungen unter „Personalisierung“ den Punkt „Memory“.'],
    ['Switch off Memory. If you see separate switches for saved memories and chat history, check that both are off.',
      'Schalte „Memory“ aus. Wenn du getrennte Schalter für gespeicherte Erinnerungen und den Chatverlauf siehst, prüfe, ob beide aus sind.'],
  ] },
  // Anthropic links Your Claude to /settings/personalization in its account-level instructions.
  // https://support.claude.com/en/articles/11817273-use-claude-s-chat-search-and-memory-to-build-on-previous-context
  claude: { path: '/settings/personalization', steps: [
    ['Open Your Claude in Settings.', 'Öffne „Dein Claude“ in den Einstellungen.'],
    ['Switch off memory from chats. If Claude asks, choose Pause memory; your bleib already has what you brought over.',
      'Schalte Erinnerungen aus Chats aus. Wenn Claude nachfragt, wähle „Memory pausieren“. Was du mitgenommen hast, ist schon in deinem bleib.'],
  ] },
  // Google documents Settings > Personal Intelligence > Memory on the web.
  // https://support.google.com/gemini/answer/16598469?co=GENIE.Platform%3DDesktop&hl=en
  gemini: { path: '/personalization-settings', steps: [
    ['Open Personal Intelligence from the Settings menu.', 'Öffne „Personal Intelligence“ über das Einstellungsmenü.'],
    ['Switch off Memory or Past Gemini chats.', 'Schalte „Memory“ oder „Frühere Gemini-Chats“ aus.'],
  ] },
} as const;

type MemoryState = 'on' | 'off' | 'unknown';
const labels: Record<Site, RegExp> = {
  chatgpt: /^(?:memory|enable memory|reference saved memories|reference chat history|erinnerungen|memory aktivieren|gespeicherte erinnerungen (?:berücksichtigen|verwenden)|chatverlauf (?:berücksichtigen|verwenden))$/iu,
  claude: /^(?:memory from chats|generate memory from (?:chat history|chats)|erinnerungen aus (?:chats|dem chatverlauf)(?: erstellen)?)$/iu,
  gemini: /^(?:memory|past gemini chats|frühere gemini-chats)$/iu,
};

export function isMemorySettings(route: ReturnType<typeof destination>) {
  if (!route) return false;
  if (route.site === 'chatgpt') return /^#settings\/(?:personalization|memory)\/?$/i.test(route.hash);
  if (route.site === 'claude') return /^\/settings\/(?:personalization|your-claude|memory|capabilities)\/?$/i.test(route.path);
  return /^\/personalization-settings\/?$/i.test(route.path);
}

function label(control: HTMLElement, root: Document) {
  const ids = control.getAttribute('aria-labelledby');
  if (ids) return ids.trim().split(/\s+/u).map(id => root.getElementById(id)?.textContent ?? '').join(' ').trim();
  return (control.getAttribute('aria-label') ?? (control instanceof HTMLInputElement
    ? [...(control.labels ?? [])].map(item => item.textContent).join(' ') : '')).trim();
}

export function memorySwitches(site: Site, root: Document = document) {
  const scope = site === 'chatgpt' ? '[role="dialog"], dialog[open]' : 'main, [role="main"]';
  return [...root.querySelectorAll<HTMLElement>('[role="switch"], input[type="checkbox"]')]
    .filter(node => visible(node) && node.closest(scope) && labels[site].test(label(node, root)));
}

export function memoryState(site: Site, root: Document = document): MemoryState {
  const controls = memorySwitches(site, root);
  const states = controls.map(node => node instanceof HTMLInputElement ? String(node.checked) : node.getAttribute('aria-checked'));
  if (!states.length || states.some(state => state !== 'true' && state !== 'false')) return 'unknown';
  const names = controls.map(node => label(node, root).toLowerCase());
  if (new Set(names).size !== states.length || states.length > (site === 'chatgpt' ? 2 : 1)) return 'unknown';
  if (states.includes('true')) return 'on';
  if (site === 'chatgpt' && names.every(name => /^(?:reference |gespeicherte erinnerungen |chatverlauf )/iu.test(name))) {
    const saved = names.some(name => /^(?:reference saved|gespeicherte)/iu.test(name));
    const history = names.some(name => /^(?:reference chat|chatverlauf)/iu.test(name));
    if (!saved || !history) return 'unknown';
  }
  return 'off';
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
  const title = here ? (de ? 'Gedächtnis ausschalten' : 'Switch off memory') : de ? `Gedächtnis von ${name} ausschalten?` : `Switch off Memory in ${name}?`;
  const intro = element('p', de ? 'Wenn du die gewünschten Angaben behalten hast, kannst du das Gedächtnis hier ausschalten.'
    : 'Once you’ve kept the details you want, you can switch off Memory here.');
  const steps = element('ol', '', 'memory-steps');
  steps.append(...memorySteps(site, language).slice(here ? 1 : 0).map(step => element('li', step)));
  const outlined = element('p', de ? 'Schalte den markierten Schalter aus.' : 'Switch off the outlined switch.');
  const status = element('p', state === 'unknown'
    ? (de ? `Prüfe in ${name}, ob das Gedächtnis eingeschaltet ist.` : `Check in ${name} to see if Memory is on.`)
    : (de ? `In ${name} ist das Gedächtnis ${state === 'on' ? 'an' : 'aus'}.` : `Memory is ${state} in ${name}.`), 'secondary');
  status.setAttribute('role', 'status');
  const buttonLabel = de ? `In ${name} prüfen` : `Check in ${name}`;
  const href = memorySettingsUrl(site);
  const single = state === 'on' && memorySwitches(site).length === 1;
  if (here) return card(title, ...(single ? [outlined] : [steps]), ...(single ? [] : [status]), ...(extra ? [extra] : []));
  return card(title, ...(afterImport ? [intro] : []), steps, status,
    ...(inSettings ? [] : [openInDesktop ? button(buttonLabel, openInDesktop) : link(buttonLabel, href, true)]),
    ...(extra ? [extra] : []));
}
